import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import {
  findNearbyPois,
  loadProjectsLive,
  normalizeText,
  type ProjectWithCoords,
} from "@/lib/projects";
import {
  getProjectUnitsSummary,
  type AvailableUnitSummary,
} from "@/lib/iproppi-units";
import {
  DEFAULT_FINANCIAL_PARAMS,
  evaluateProjectForClient,
  type ProjectFinancialEvaluation,
} from "@/lib/financial-evaluator";
import {
  computeCapacitiesForProfile,
  DEBT_TYPE_LABELS,
  toFinancialProfile,
  type AdvisorPickDetail,
  type AdvisorRecommendedUnit,
  type ClientAdvisorResponse,
  type ClientProfile,
} from "@/lib/client-profile";
import { getServerSecret } from "@/lib/cf-env";
import { recordUsage } from "@/lib/usage-tracker";

function isValidGeminiKey(key?: string): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  if (!trimmed) return false;
  const placeholders = [
    "tu_api_key_aqui",
    "your_api_key_here",
    "changeme",
    "placeholder",
  ];
  return !placeholders.includes(trimmed.toLowerCase()) && trimmed.length >= 20;
}

function estimateMonthsToDelivery(
  deliveryType: string,
  expectedDate?: string | null
): number {
  if (deliveryType === "immediate") return 0;
  if (!expectedDate) return 18;
  const parsed = new Date(expectedDate);
  if (Number.isNaN(parsed.getTime())) return 18;
  const now = new Date();
  const months =
    (parsed.getFullYear() - now.getFullYear()) * 12 +
    (parsed.getMonth() - now.getMonth());
  return Math.max(1, Math.min(60, months));
}

function extractDeliveryYear(
  deliveryType: string,
  expectedDate?: string | null
): number | null {
  if (deliveryType === "immediate") return new Date().getFullYear();
  if (!expectedDate) return null;
  const parsed = new Date(expectedDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.getFullYear();
}

function formatTypology(bedrooms: number, bathrooms: number): string {
  if (bedrooms === 0) return `Studio / ${bathrooms}B`;
  return `${bedrooms}D / ${bathrooms}B`;
}

function matchesTypologySelection(
  bedrooms: number,
  selected: string[]
): boolean {
  if (!selected.length) return true;
  for (const s of selected) {
    if (s === "0" && bedrooms === 0) return true;
    if (s === "1" && bedrooms === 1) return true;
    if (s === "2" && bedrooms === 2) return true;
    if (s === "3+" && bedrooms >= 3) return true;
  }
  return false;
}

function scoreUnitForClient(
  unit: AvailableUnitSummary,
  evalRes: ProjectFinancialEvaluation,
  profile: ClientProfile
): number {
  let score = evalRes.score; // 0..100 base financiera

  // 1. Tipología preferida
  if (profile.preferredTypologies.length > 0) {
    if (matchesTypologySelection(unit.bedrooms, profile.preferredTypologies)) {
      score += 24;
    } else {
      score -= 18;
    }
  } else {
    // Heurística familiar si no marcó tipología específica
    const householdSize = (profile.adultsCount || 1) + (profile.childrenCount || 0);
    if (profile.purchasePurpose === "vivir" && householdSize >= 3) {
      if (unit.bedrooms >= 2) score += 14;
      else score -= 12;
    }
  }

  // 2. Presupuesto objetivo del cliente
  const explicitCap =
    profile.targetMaxUf && profile.targetMaxUf > 0
      ? profile.targetMaxUf
      : profile.preApprovalMaxUf && profile.preApprovalMaxUf > 0
      ? profile.preApprovalMaxUf
      : null;

  if (explicitCap) {
    if (unit.price_uf <= explicitCap) score += 12;
    else if (unit.price_uf <= explicitCap * 1.07) score += 2;
    else score -= 20;
  }

  // 3. Superficie mínima
  const totalArea = unit.usable_area_m2 + unit.terrace_area_m2;
  if (profile.minAreaM2 && profile.minAreaM2 > 0) {
    if (unit.usable_area_m2 >= profile.minAreaM2) score += 12;
    else if (totalArea >= profile.minAreaM2) score += 5;
    else score -= 12;
  }

  // 4. Mascotas => valora terraza amplia
  if (profile.hasPets && unit.terrace_area_m2 >= 5) {
    score += 5;
  }

  // 5. Orientación preferida
  if (
    profile.orientationPreference &&
    profile.orientationPreference !== "indiferente" &&
    unit.orientation
  ) {
    const unitOri = normalizeText(unit.orientation);
    const prefOri = normalizeText(profile.orientationPreference);
    if (unitOri.includes(prefOri)) score += 9;
    else if (prefOri.includes("norte") && unitOri.includes("nor")) score += 6;
  }

  // 6. Piso preferido
  if (
    profile.floorPreference &&
    profile.floorPreference !== "indiferente" &&
    typeof unit.floor === "number"
  ) {
    if (profile.floorPreference === "bajos" && unit.floor <= 5) score += 6;
    else if (
      profile.floorPreference === "medios" &&
      unit.floor >= 6 &&
      unit.floor <= 14
    )
      score += 6;
    else if (profile.floorPreference === "altos" && unit.floor >= 15) score += 6;
  }

  // 7. Estacionamiento / Bodega
  if (profile.parkingRequirement === "obligatorio") {
    if (unit.parking_requirement === "not_available") score -= 18;
    else if (unit.parking_requirement === "required") score += 4;
  }
  if (profile.storageRequirement === "obligatorio") {
    if (unit.storage_requirement === "not_available") score -= 12;
  }

  // 8. Promoción activa
  if (unit.has_promotion) score += 4;

  return score;
}

interface CandidateBundle {
  project: ProjectWithCoords;
  projectEval: ProjectFinancialEvaluation;
  monthsToDelivery: number;
  prefScore: number;
  communeMatched: boolean;
  topUnits: Array<{
    unit: AvailableUnitSummary;
    mapped: AdvisorRecommendedUnit;
    unitScore: number;
  }>;
}

function toAdvisorUnit(
  unit: AvailableUnitSummary,
  evalRes: ProjectFinancialEvaluation
): AdvisorRecommendedUnit {
  return {
    code: unit.code,
    floor: unit.floor,
    typology: formatTypology(unit.bedrooms, unit.bathrooms),
    bedrooms: unit.bedrooms,
    bathrooms: unit.bathrooms,
    usable_area_m2: unit.usable_area_m2,
    terrace_area_m2: unit.terrace_area_m2,
    orientation: unit.orientation || null,
    price_uf: unit.price_uf,
    parking_requirement: unit.parking_requirement,
    storage_requirement: unit.storage_requirement,
    estimated_dividend_uf: Number(evalRes.estimatedDividendUf.toFixed(2)),
    estimated_dividend_clp: evalRes.estimatedDividendClp,
    client_pie_uf: Number(evalRes.clientPieUf.toFixed(1)),
    client_pie_clp: evalRes.clientPieClp,
    monthly_pie_installment_clp: evalRes.monthlyPieInstallmentClp,
    months_to_delivery: evalRes.monthsToDelivery,
    total_load_ratio_pct: evalRes.totalLoadRatioPct,
    fit_status: evalRes.status,
    fit_score: evalRes.score,
  };
}

function buildLocalFallback(
  profile: ClientProfile,
  bundles: CandidateBundle[],
  ufValueClp: number
): {
  diagnostico: ClientAdvisorResponse["diagnostico"];
  picks: Array<{
    project_id: string;
    recommended_unit_code: string | null;
    role_label: string;
    razon_principal: string;
    como_calza_con_ficha: string[];
    alertas_y_objeciones: string[];
    estrategia_cierre: string;
  }>;
  plan_de_accion: string[];
  mensaje_whatsapp: string;
} {
  const { now, at24Months, debtSummary } = computeCapacitiesForProfile(
    profile,
    ufValueClp
  );
  const name = profile.fullName.trim() || "el cliente";

  const fortalezas: string[] = [];
  if (debtSummary.combinedIncomeClp >= 2_000_000) {
    fortalezas.push(
      `Renta combinada sólida de $${debtSummary.combinedIncomeClp.toLocaleString("es-CL")}/mes.`
    );
  }
  if (profile.initialSavingsClp >= 3_000_000) {
    fortalezas.push(
      `Cuenta con $${profile.initialSavingsClp.toLocaleString("es-CL")} de ahorro inicial disponible para pie/reserva.`
    );
  }
  if (profile.monthlySavingsClp >= 250_000) {
    fortalezas.push(
      `Capacidad de ahorro mensual de $${profile.monthlySavingsClp.toLocaleString("es-CL")} que facilita proyectos en verde con cuotas de pie.`
    );
  }
  if (profile.creditHistory === "limpio") {
    fortalezas.push("Sin morosidades ni observaciones comerciales declaradas.");
  }
  if (fortalezas.length === 0) {
    fortalezas.push(
      `Capacidad referencial de propiedad hasta ${now.maxPropertyUfBase.toLocaleString("es-CL")} UF.`
    );
  }

  const riesgos: string[] = [];
  if (debtSummary.debtToIncomePct >= 15) {
    riesgos.push(
      `Carga actual de deudas de $${debtSummary.totalMonthlyDebtClp.toLocaleString("es-CL")}/mes (${debtSummary.debtToIncomePct}% de la renta).`
    );
  }
  if (debtSummary.shortTermMonthlyDebt24mClp > 0 && at24Months) {
    riesgos.push(
      `Tiene $${debtSummary.shortTermMonthlyDebt24mClp.toLocaleString("es-CL")}/mes en deudas que vencen en ≤24 meses: en entrega futura su techo sube a ${at24Months.maxPropertyUfBase.toLocaleString("es-CL")} UF.`
    );
  }
  if (profile.creditHistory !== "limpio") {
    riesgos.push(
      `Historial comercial en estado "${profile.creditHistory}": validar factibilidad bancaria antes de reservar.`
    );
  }
  if (
    profile.jobSeniorityMonths !== null &&
    profile.jobSeniorityMonths < 12 &&
    profile.employmentType !== "rentista_jubilado"
  ) {
    riesgos.push(
      `Antigüedad laboral de ${profile.jobSeniorityMonths} meses: varios bancos piden al menos 12 meses de continuidad.`
    );
  }
  if (riesgos.length === 0) {
    riesgos.push("Validar preaprobación formal y gastos operacionales (~1,5% a 2%).");
  }

  const top3 = bundles.slice(0, 3);
  const picks = top3.map((b, idx) => {
    const bestUnit = b.topUnits[0]?.mapped || null;
    const roleLabel =
      idx === 0
        ? "Mejor Opción #1"
        : idx === 1
        ? "Alternativa #2"
        : "Alternativa #3";

    const priceUf = bestUnit ? bestUnit.price_uf : b.project.effective_price_uf;
    const divClp = bestUnit
      ? bestUnit.estimated_dividend_clp
      : b.projectEval.estimatedDividendClp;
    const pieClp = bestUnit ? bestUnit.client_pie_clp : b.projectEval.clientPieClp;

    const razones: string[] = [
      `Ubicado en ${b.project.location} (${b.project.delivery_type === "immediate" ? "entrega inmediata" : `entrega futura${b.project.expected_delivery_date ? ` ${b.project.expected_delivery_date}` : ""}`}).`,
      `Dividendo estimado de $${divClp.toLocaleString("es-CL")}/mes (${bestUnit ? bestUnit.total_load_ratio_pct : b.projectEval.totalLoadRatioPct}% carga total sobre renta).`,
      `Pie estimado del cliente: $${pieClp.toLocaleString("es-CL")}${b.project.bono_pie_pct ? ` (aprovecha Bono Pie ${b.project.bono_pie_pct}%)` : ""}.`,
    ];
    if (bestUnit) {
      razones.unshift(
        `Unidad sugerida Depto ${bestUnit.code} (${bestUnit.typology}, ${bestUnit.usable_area_m2} m² útil${bestUnit.terrace_area_m2 ? ` + ${bestUnit.terrace_area_m2} m² terraza` : ""}${bestUnit.orientation ? `, ${bestUnit.orientation}` : ""}) en ${bestUnit.price_uf.toLocaleString("es-CL")} UF.`
      );
    }

    const alertas: string[] = [];
    if (b.projectEval.pieGapClp > 0) {
      alertas.push(
        `Diferencia de pie estimada de $${b.projectEval.pieGapClp.toLocaleString("es-CL")}: revisar financiamiento en cuotas o bono pie.`
      );
    }
    if (b.projectEval.status === "tight") {
      alertas.push("Calce financiero ajustado: confirmar tasa y plazo real con banco.");
    }
    if (alertas.length === 0) {
      alertas.push("Confirmar disponibilidad vigente de la unidad antes de emitir reserva.");
    }

    return {
      project_id: b.project.id,
      recommended_unit_code: bestUnit?.code || null,
      role_label: roleLabel,
      razon_principal: bestUnit
        ? `${b.project.name} (Depto ${bestUnit.code} en ${priceUf.toLocaleString("es-CL")} UF) ofrece la mejor combinación entre calce financiero (${bestUnit.fit_score}/100) y las preferencias declaradas por ${name}.`
        : `${b.project.name} en ${b.project.location} (${priceUf.toLocaleString("es-CL")} UF) presenta el mejor equilibrio entre capacidad financiera y preferencias del cliente.`,
      como_calza_con_ficha: razones,
      alertas_y_objeciones: alertas,
      estrategia_cierre:
        b.project.delivery_type === "immediate"
          ? "Gestionar preaprobación bancaria rápida y bloquear la unidad con la reserva para congelar condiciones."
          : "Presentar cronograma de cuotas del pie hasta la entrega y simular escrituración considerando el término de deudas cortas.",
    };
  });

  const best = top3[0];
  const bestUnit = best?.topUnits[0]?.mapped;
  const whatsappLines = [
    `Hola${profile.fullName ? ` ${profile.fullName.split(" ")[0]}` : ""}! Estuve analizando en detalle tu ficha, capacidad financiera y preferencias para encontrar la opción que mejor te calza hoy.`,
    "",
  ];
  if (best) {
    whatsappLines.push(
      `🏆 *Mi recomendación #1 para ti: ${best.project.name} (${best.project.location})*`,
      bestUnit
        ? `• Unidad sugerida: Depto ${bestUnit.code} (${bestUnit.typology}, ${bestUnit.usable_area_m2} m² útil${bestUnit.orientation ? `, orientación ${bestUnit.orientation}` : ""}) — ${bestUnit.price_uf.toLocaleString("es-CL")} UF`
        : `• Precio desde: ${best.project.effective_price_uf.toLocaleString("es-CL")} UF`,
      `• Dividendo estimado: ~$${(bestUnit?.estimated_dividend_clp ?? best.projectEval.estimatedDividendClp).toLocaleString("es-CL")}/mes`,
      best.project.bono_pie_pct
        ? `• Beneficio comercial: Bono Pie ${best.project.bono_pie_pct}%`
        : `• Entrega: ${best.project.delivery_type === "immediate" ? "Inmediata" : best.project.expected_delivery_date || "Futura"}`,
      ""
    );
  }
  if (top3[1]) {
    const u2 = top3[1].topUnits[0]?.mapped;
    whatsappLines.push(
      `🔹 *Alternativa recomendada: ${top3[1].project.name} (${top3[1].project.location})*`,
      u2
        ? `• Depto ${u2.code} (${u2.typology}) — ${u2.price_uf.toLocaleString("es-CL")} UF`
        : `• Desde ${top3[1].project.effective_price_uf.toLocaleString("es-CL")} UF`,
      ""
    );
  }
  whatsappLines.push(
    "¿Te parece si revisamos juntos el detalle de dividendo, pie y ubicación en una llamada breve hoy o mañana?"
  );

  return {
    diagnostico: {
      resumen_perfil: `${name} busca comprar con foco en "${profile.purchasePurpose}" con renta combinada de $${debtSummary.combinedIncomeClp.toLocaleString("es-CL")}/mes, deudas vigentes de $${debtSummary.totalMonthlyDebtClp.toLocaleString("es-CL")}/mes y ahorro inicial de $${profile.initialSavingsClp.toLocaleString("es-CL")}.`,
      fortalezas,
      riesgos_y_alertas: riesgos,
      estrategia_financiera:
        debtSummary.shortTermMonthlyDebt24mClp > 0
          ? "Priorizar entrega futura si busca mayor ticket UF (liberando deudas cortas antes de escriturar) o entrega inmediata con Bono Pie para minimizar desembolso inicial."
          : "Maximizar plazo hipotecario y aprovechar proyectos con Bono Pie o cuotas sin interés para proteger la liquidez del cliente.",
    },
    picks,
    plan_de_accion: [
      "Solicitar liquidaciones/carpetas tributarias y cartola de deudas CMF para validar carga financiera real.",
      "Confirmar disponibilidad y reserva vigente de la unidad #1 en el portal iProppi.",
      "Presentar simulación comparativa de dividendo, pie mensual y plusvalía/arriendo estimado del sector.",
      "Evaluar preaprobación en 2 a 3 bancos para comparar tasa y porcentaje de financiamiento.",
    ],
    mensaje_whatsapp: whatsappLines.join("\n"),
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      profile?: ClientProfile;
      ufValueClp?: number;
    };

    const profile = body?.profile;
    if (!profile || typeof profile !== "object") {
      return NextResponse.json(
        { error: "Envía una ficha de cliente válida." },
        { status: 400 }
      );
    }

    const ufValueClp =
      typeof body.ufValueClp === "number" && body.ufValueClp > 10_000
        ? body.ufValueClp
        : DEFAULT_FINANCIAL_PARAMS.ufValueClp;

    const { now: capacityNow, at24Months: capacityAt24Months, debtSummary } =
      computeCapacitiesForProfile(profile, ufValueClp);

    if (debtSummary.combinedIncomeClp <= 0) {
      return NextResponse.json(
        {
          error:
            "Ingresa la renta líquida mensual del cliente para poder evaluar capacidad financiera y recomendar el mejor departamento.",
        },
        { status: 400 }
      );
    }

    const { projects: allProjects } = await loadProjectsLive();

    const normalizedPreferredCommunes = (profile.preferredCommunes || [])
      .map((c) => normalizeText(c))
      .filter(Boolean);

    const otherLocNorm = normalizeText(profile.otherLocations || "");

    // 1. Evaluar todos los proyectos del catálogo
    const scoredProjects = allProjects.map((proj) => {
      const monthsToDelivery = estimateMonthsToDelivery(
        proj.delivery_type,
        proj.expected_delivery_date
      );
      const finProfileAtDelivery = toFinancialProfile(
        profile,
        ufValueClp,
        monthsToDelivery
      );
      const projectEval = evaluateProjectForClient(proj, finProfileAtDelivery);

      const projLocNorm = normalizeText(proj.location || "");
      const communeMatched =
        normalizedPreferredCommunes.length === 0
          ? false
          : normalizedPreferredCommunes.some(
              (c) => projLocNorm.includes(c) || c.includes(projLocNorm)
            );
      const otherLocMatched =
        otherLocNorm.length >= 3 &&
        (projLocNorm.includes(otherLocNorm) ||
          normalizeText(proj.name).includes(otherLocNorm));

      let prefScore = projectEval.score; // 0..100 financiero

      // Comunas de interés (peso alto)
      if (normalizedPreferredCommunes.length > 0) {
        if (communeMatched) prefScore += 38;
        else if (otherLocMatched) prefScore += 28;
        else prefScore -= 18;
      } else if (otherLocMatched) {
        prefScore += 25;
      }

      // Tipo de entrega
      if (profile.deliveryPreference === "immediate") {
        if (proj.delivery_type === "immediate") prefScore += 18;
        else prefScore -= 15;
      } else if (profile.deliveryPreference === "long_term") {
        if (proj.delivery_type !== "immediate") prefScore += 16;
        else prefScore -= 12;
      }

      // Año máximo de entrega
      if (profile.maxDeliveryYear && profile.maxDeliveryYear > 2024) {
        const yr = extractDeliveryYear(
          proj.delivery_type,
          proj.expected_delivery_date
        );
        if (yr !== null && yr > profile.maxDeliveryYear) {
          prefScore -= 20;
        }
      }

      // Beneficios comerciales
      if (
        profile.commercialBenefitPref === "bono_pie" &&
        (proj.bono_pie_pct ?? 0) > 0
      ) {
        prefScore += 14;
      } else if (
        profile.commercialBenefitPref === "aagg" &&
        (proj.aagg_years ?? 0) > 0
      ) {
        prefScore += 14;
      } else if (profile.commercialBenefitPref === "ambos") {
        if ((proj.bono_pie_pct ?? 0) > 0) prefScore += 10;
        if ((proj.aagg_years ?? 0) > 0) prefScore += 10;
      }

      // Presupuesto objetivo UF
      const explicitCap =
        profile.targetMaxUf && profile.targetMaxUf > 0
          ? profile.targetMaxUf
          : profile.preApprovalMaxUf && profile.preApprovalMaxUf > 0
          ? profile.preApprovalMaxUf
          : null;
      if (explicitCap) {
        if (proj.effective_price_uf <= explicitCap) prefScore += 14;
        else if (proj.effective_price_uf <= explicitCap * 1.1) prefScore += 3;
        else prefScore -= 18;
      }

      // Entorno / POIs locales
      const pois =
        proj.nearby_pois && proj.nearby_pois.length > 0
          ? proj.nearby_pois
          : proj.lat !== null && proj.lng !== null
          ? findNearbyPois(proj.lat, proj.lng)
          : [];
      const projWithPois: ProjectWithCoords = { ...proj, nearby_pois: pois };

      for (const prio of profile.environmentPriorities || []) {
        const closest = pois.find((p) => p.category === prio);
        if (closest) {
          if (closest.distance_m <= 700) prefScore += 6;
          else if (closest.distance_m <= 1300) prefScore += 3;
        }
      }

      return {
        project: projWithPois,
        projectEval,
        monthsToDelivery,
        prefScore,
        communeMatched,
      };
    });

    // Ordenar y elegir los mejores 8 proyectos para consultar su stock real de departamentos en vivo
    scoredProjects.sort((a, b) => b.prefScore - a.prefScore);

    // Asegurar diversidad: si hay comunas elegidas y al menos 4 coinciden, priorizar las que coinciden + 2 mejores fuera de comuna como respaldo
    let topToInspect = scoredProjects.slice(0, 8);
    if (normalizedPreferredCommunes.length > 0) {
      const inCommune = scoredProjects.filter((x) => x.communeMatched);
      const outCommune = scoredProjects.filter((x) => !x.communeMatched);
      if (inCommune.length > 0) {
        topToInspect = [...inCommune.slice(0, 6), ...outCommune.slice(0, 2)];
      }
    }

    // 2. Consultar stock REAL de departamentos disponibles para cada candidato en paralelo
    const bundles: CandidateBundle[] = await Promise.all(
      topToInspect.map(async (item) => {
        const unitsSummary = await getProjectUnitsSummary(item.project.id);
        const finProfileAtDelivery = toFinancialProfile(
          profile,
          ufValueClp,
          item.monthsToDelivery
        );

        const evaluatedUnits = (unitsSummary?.matching_units || [])
          .map((unit) => {
            const uEval = evaluateProjectForClient(
              {
                ...item.project,
                effective_price_uf: unit.price_uf,
              },
              finProfileAtDelivery
            );
            const uScore = scoreUnitForClient(unit, uEval, profile);
            return {
              unit,
              mapped: toAdvisorUnit(unit, uEval),
              unitScore: uScore,
            };
          })
          .sort((a, b) => b.unitScore - a.unitScore);

        // Si el proyecto tiene unidades reales disponibles, re-ajustar su prefScore usando su mejor unidad real
        let adjustedPrefScore = item.prefScore;
        let effectiveEval = item.projectEval;
        if (evaluatedUnits.length > 0) {
          const bestU = evaluatedUnits[0];
          adjustedPrefScore =
            item.prefScore - item.projectEval.score + bestU.unitScore;
          effectiveEval = evaluateProjectForClient(
            {
              ...item.project,
              effective_price_uf: bestU.unit.price_uf,
            },
            finProfileAtDelivery
          );
        } else if (unitsSummary?.fetched_live && unitsSummary.available_count === 0) {
          // Sin stock real disponible => penalizar fuertemente
          adjustedPrefScore -= 60;
        }

        return {
          ...item,
          project: {
            ...item.project,
            units_summary: unitsSummary,
          },
          projectEval: effectiveEval,
          prefScore: adjustedPrefScore,
          topUnits: evaluatedUnits.slice(0, 4),
        };
      })
    );

    bundles.sort((a, b) => b.prefScore - a.prefScore);

    // 3. Llamar a Gemini con la ficha COMPLETA del cliente + notas + candidatos con unidades reales
    let analysisMode: "gemini" | "smart_local" = "smart_local";
    let modelUsed: string | undefined;
    let aiNotice: string | undefined;

    let aiResult: ReturnType<typeof buildLocalFallback> | null = null;
    const apiKey = getServerSecret("GEMINI_API_KEY");

    if (isValidGeminiKey(apiKey) && bundles.length > 0) {
      try {
        const ai = new GoogleGenAI({ apiKey });

        const clientContextForAi = {
          datos_personales: {
            nombre: profile.fullName || "Cliente",
            edad: profile.age,
            estado_civil: profile.maritalStatus,
          },
          familia_y_estilo_de_vida: {
            objetivo_compra: profile.purchasePurpose,
            adultos: profile.adultsCount,
            hijos: profile.childrenCount,
            edades_hijos: profile.childrenAges || null,
            tiene_mascotas: profile.hasPets,
            detalle_mascotas: profile.petsDetail || null,
            movilidad: profile.commuteMode,
            zona_trabajo_o_estudio: profile.workOrStudyZone || null,
          },
          perfil_laboral_y_financiero: {
            situacion_laboral: profile.employmentType,
            antiguedad_meses: profile.jobSeniorityMonths,
            renta_liquida_clp: profile.monthlyIncomeClp,
            complementa_renta: profile.coBorrowerEnabled,
            relacion_codeudor: profile.coBorrowerEnabled
              ? profile.coBorrowerRelation || "Codeudor"
              : null,
            renta_codeudor_clp: profile.coBorrowerEnabled
              ? profile.coBorrowerIncomeClp
              : 0,
            renta_combinada_clp: debtSummary.combinedIncomeClp,
            ahorro_inicial_pie_clp: profile.initialSavingsClp,
            ahorro_mensual_cuotas_pie_clp: profile.monthlySavingsClp,
            historial_comercial_dicom: profile.creditHistory,
            notas_historial_comercial: profile.creditHistoryNotes || null,
            preaprobacion_bancaria: profile.preApprovalStatus,
            banco_preaprobacion: profile.preApprovalBank || null,
            monto_preaprobado_uf: profile.preApprovalMaxUf,
            propiedades_actuales: profile.existingPropertiesCount,
            parametros_credito: {
              uf_hoy_clp: ufValueClp,
              tasa_anual_pct: profile.annualRatePct,
              plazo_anos: profile.termYears,
              financiamiento_banco_pct: profile.bankFinancingPct,
              carga_maxima_renta_pct: profile.maxDividendRatioPct,
            },
            capacidad_calculada_hoy: capacityNow,
            capacidad_calculada_en_24_meses_si_vencen_deudas_cortas:
              capacityAt24Months,
          },
          deudas_vigentes_detalladas: (profile.debts || []).map((d) => ({
            tipo: DEBT_TYPE_LABELS[d.type] || d.type,
            institucion: d.institution || "Sin especificar",
            cuota_mensual_clp: d.monthlyPaymentClp,
            saldo_pendiente_clp: d.remainingBalanceClp ?? null,
            meses_restantes: d.remainingMonths ?? null,
            puede_prepagar_antes_de_escriturar: Boolean(d.canPrepay),
            observacion: d.notes || null,
          })),
          resumen_deudas: debtSummary,
          preferencias_propiedad: {
            comunas_interes: profile.preferredCommunes,
            otras_zonas_o_metro: profile.otherLocations || null,
            tipologias_interes: profile.preferredTypologies,
            tipo_entrega: profile.deliveryPreference,
            ano_maximo_entrega: profile.maxDeliveryYear,
            presupuesto_objetivo_uf: profile.targetMaxUf,
            superficie_minima_m2: profile.minAreaM2,
            estacionamiento: profile.parkingRequirement,
            bodega: profile.storageRequirement,
            orientacion: profile.orientationPreference,
            piso: profile.floorPreference,
            beneficio_comercial_deseado: profile.commercialBenefitPref,
            prioridades_entorno: profile.environmentPriorities,
          },
          notas_libres_del_corredor: profile.freeNotes || "(Sin notas libres)",
          bitacora_de_reuniones: (profile.meetingLogs || []).map((n) => ({
            fecha: n.createdAt.slice(0, 10),
            nota: n.text,
          })),
        };

        const candidatesForAi = bundles.slice(0, 8).map((b) => ({
          project_id: b.project.id,
          nombre: b.project.name,
          inmobiliaria: b.project.developer_name,
          comuna: b.project.location,
          coincide_comuna_preferida: b.communeMatched,
          entrega: b.project.delivery_type,
          fecha_entrega: b.project.expected_delivery_date,
          meses_hasta_entrega: b.monthsToDelivery,
          etapa_y_condiciones: b.project.stage_label,
          bono_pie_pct: b.project.bono_pie_pct ?? 0,
          aagg_anos: b.project.aagg_years ?? 0,
          reserva_clp: b.project.reservation_clp,
          acepta_abono: Boolean(b.project.accepts_abono),
          precio_desde_uf: b.project.effective_price_uf,
          stock_disponible_total:
            b.project.units_summary?.available_count ?? null,
          unidades_reales_preseleccionadas: b.topUnits.map((u) => ({
            codigo_depto: u.mapped.code,
            piso: u.mapped.floor,
            tipologia: u.mapped.typology,
            m2_util: u.mapped.usable_area_m2,
            m2_terraza: u.mapped.terrace_area_m2,
            orientacion: u.mapped.orientation,
            precio_uf: u.mapped.price_uf,
            estacionamiento: u.mapped.parking_requirement,
            bodega: u.mapped.storage_requirement,
            dividendo_mensual_clp: u.mapped.estimated_dividend_clp,
            dividendo_mensual_uf: u.mapped.estimated_dividend_uf,
            carga_total_sobre_renta_pct: u.mapped.total_load_ratio_pct,
            pie_cliente_clp: u.mapped.client_pie_clp,
            cuota_mensual_pie_hasta_entrega_clp:
              u.mapped.monthly_pie_installment_clp,
            calce_financiero: u.mapped.fit_status,
            puntaje_financiero: u.mapped.fit_score,
          })),
          entorno_cercano: (b.project.nearby_pois || [])
            .slice(0, 6)
            .map((poi) => ({
              nombre: poi.name,
              categoria: poi.category,
              distancia_m: poi.distance_m,
              caminando_min: poi.walk_min,
            })),
        }));

        const prompt = `
Eres un Director de Asesoría Inmobiliaria Senior en Chile (experto en crédito hipotecario, evaluación bancaria CMF, DFL-2, Bono Pie, Arriendo Garantizado y compra para vivir o invertir).

Tu misión: analizar TODA la ficha del cliente —incluyendo sus datos personales, grupo familiar, mascotas, deudas detalladas con meses restantes, antigüedad laboral, ahorro inicial, ahorro mensual, preferencias y MUY ESPECIALMENTE sus notas libres y bitácora de reuniones— y cruzarla con los proyectos y UNIDADES REALES DISPONIBLES del catálogo de iProppi para recomendar:
1. Un diagnóstico honesto y estratégico del cliente.
2. El MEJOR DEPARTAMENTO EXACTO (#1) para ofrecerle hoy (indicando project_id y el codigo_depto exacto de las unidades disponibles si existen).
3. Hasta 2 ALTERNATIVAS complementarias (por ejemplo: una con menor desembolso de pie / cuota mensual, otra en entrega futura aprovechando término de deudas cortas, o una segunda comuna de interés), cada una con project_id y codigo_depto exacto.
4. Un plan de acción práctico para el corredor y un mensaje personalizado para WhatsApp.

REGLAS ESTRICTAS:
- NO inventes proyectos, unidades, precios, metros cuadrados ni dividendos: usa exclusivamente los IDs, códigos de depto y cifras del JSON de candidatos.
- Presta máxima atención a las notas libres del corredor y a las deudas con meses restantes (si una deuda termina antes de la entrega futura, explícalo como estrategia real).
- Si el cliente tiene hijos o mascotas o usa auto o Metro, refléjalo en la elección de tipología, terraza, estacionamiento, piso, orientación y entorno cercano.
- Si ninguna unidad calza holgadamente, sé transparente en las alertas y explica exactamente qué ajuste permitiría cerrar (ej. prepagar una deuda, complementar renta, elegir entrega futura o Bono Pie).

FICHA COMPLETA DEL CLIENTE (JSON):
${JSON.stringify(clientContextForAi, null, 2)}

PROYECTOS CANDIDATOS Y UNIDADES REALES DISPONIBLES (JSON):
${JSON.stringify(candidatesForAi, null, 2)}

Responde EXCLUSIVAMENTE con un JSON válido con esta estructura exacta:
{
  "diagnostico": {
    "resumen_perfil": "2-3 frases sintetizando el perfil real del cliente y su objetivo",
    "fortalezas": ["fortaleza concreta 1", "fortaleza 2", "fortaleza 3"],
    "riesgos_y_alertas": ["riesgo o detalle bancario/financiero clave 1", "riesgo 2"],
    "estrategia_financiera": "Recomendación concreta sobre financiamiento, pie, deudas y timing de compra"
  },
  "picks": [
    {
      "project_id": "id exacto del proyecto del JSON",
      "recommended_unit_code": "codigo_depto exacto de unidades_reales_preseleccionadas o null si no tiene stock listado",
      "role_label": "Mejor Opción #1 (o etiqueta corta del rol para alternativas, ej: Alternativa menor pie / Alternativa entrega futura)",
      "razon_principal": "Explicación clara en 2-3 frases de por qué ESTE departamento específico es el mejor para este cliente cruzando ficha + notas",
      "como_calza_con_ficha": ["punto concreto 1", "punto concreto 2", "punto concreto 3", "punto concreto 4"],
      "alertas_y_objeciones": ["posible objeción del cliente o riesgo a cuidar 1", "alerta 2"],
      "estrategia_cierre": "Cómo presentar esta unidad al cliente y qué argumento usar en la reunión"
    }
  ],
  "plan_de_accion": [
    "Paso concreto 1 para el corredor",
    "Paso concreto 2",
    "Paso concreto 3",
    "Paso concreto 4"
  ],
  "mensaje_whatsapp": "Mensaje natural, cálido y profesional personalizado con el nombre del cliente, presentando la opción #1 (con unidad, comuna, precio UF y dividendo estimado) y mencionando que hay alternativas según prefiera, listo para enviar por WhatsApp."
}
`;

        const modelCandidates = [
          "gemini-3.5-flash",
          "gemini-3.5-flash-lite",
          "gemini-flash-latest",
        ];

        let lastErr: unknown = null;
        for (const candidateModel of modelCandidates) {
          try {
            const response = await ai.models.generateContent({
              model: candidateModel,
              contents: prompt,
              config: {
                responseMimeType: "application/json",
              },
            });

            await recordUsage("gemini", 1, {
              promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
              outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
            });

            const parsed = JSON.parse(response.text || "{}") as ReturnType<
              typeof buildLocalFallback
            >;
            if (
              parsed &&
              Array.isArray(parsed.picks) &&
              parsed.picks.length > 0 &&
              parsed.diagnostico
            ) {
              aiResult = parsed;
              analysisMode = "gemini";
              modelUsed = candidateModel;
              break;
            }
          } catch (mErr) {
            lastErr = mErr;
          }
        }

        if (!aiResult && lastErr) {
          throw lastErr;
        }
      } catch (err) {
        console.warn("Gemini client-advisor fallback:", err);
        aiNotice =
          "No se pudo completar el análisis con Gemini (revisa cuota o clave); se generó el diagnóstico con el motor financiero local.";
      }
    } else if (!isValidGeminiKey(apiKey)) {
      aiNotice =
        "GEMINI_API_KEY no configurada; se utilizó el motor de evaluación financiera local.";
    }

    if (!aiResult) {
      aiResult = buildLocalFallback(profile, bundles, ufValueClp);
    }

    // 4. Hidratar cada pick con datos verificados del proyecto y unidad real exacta
    const hydratePick = (
      rawPick: (typeof aiResult.picks)[number],
      idx: number
    ): AdvisorPickDetail | null => {
      const bundle =
        bundles.find((b) => b.project.id === rawPick.project_id) ||
        bundles[idx];
      if (!bundle) return null;

      const chosenUnit =
        (rawPick.recommended_unit_code
          ? bundle.topUnits.find(
              (u) =>
                normalizeText(u.mapped.code) ===
                normalizeText(rawPick.recommended_unit_code || "")
            )?.mapped
          : null) ||
        bundle.topUnits[0]?.mapped ||
        null;

      const altUnits = bundle.topUnits
        .map((u) => u.mapped)
        .filter((u) => !chosenUnit || u.code !== chosenUnit.code)
        .slice(0, 3);

      return {
        project_id: bundle.project.id,
        project_name: bundle.project.name,
        developer_name: bundle.project.developer_name,
        location: bundle.project.location,
        delivery_type: bundle.project.delivery_type,
        expected_delivery_date: bundle.project.expected_delivery_date || null,
        stage_label: bundle.project.stage_label || null,
        bono_pie_pct: bundle.project.bono_pie_pct ?? null,
        aagg_years: bundle.project.aagg_years ?? null,
        reservation_clp: bundle.project.reservation_clp,
        effective_price_uf: bundle.project.effective_price_uf,
        lat: bundle.project.lat,
        lng: bundle.project.lng,
        google_maps_url: bundle.project.google_maps_url || null,
        presentation_url:
          bundle.project.presentation?.view_url ||
          bundle.project.presentation?.download_url ||
          null,
        recommended_unit_code: chosenUnit?.code || null,
        recommended_unit: chosenUnit,
        alternative_units: altUnits,
        fit_status: chosenUnit?.fit_status ?? bundle.projectEval.status,
        fit_score: chosenUnit?.fit_score ?? bundle.projectEval.score,
        role_label:
          rawPick.role_label ||
          (idx === 0 ? "Mejor Opción #1" : `Alternativa #${idx + 1}`),
        razon_principal: rawPick.razon_principal || "",
        como_calza_con_ficha: Array.isArray(rawPick.como_calza_con_ficha)
          ? rawPick.como_calza_con_ficha
          : [],
        alertas_y_objeciones: Array.isArray(rawPick.alertas_y_objeciones)
          ? rawPick.alertas_y_objeciones
          : [],
        estrategia_cierre: rawPick.estrategia_cierre || "",
        nearby_highlights: (bundle.project.nearby_pois || [])
          .slice(0, 5)
          .map((poi) => ({
            name: poi.name,
            category: poi.category,
            distance_m: poi.distance_m,
            walk_min: poi.walk_min,
          })),
      };
    };

    const hydratedPicks: AdvisorPickDetail[] = [];
    const seenProjectIds = new Set<string>();
    for (let i = 0; i < aiResult.picks.length; i++) {
      const h = hydratePick(aiResult.picks[i], i);
      if (h && !seenProjectIds.has(h.project_id)) {
        seenProjectIds.add(h.project_id);
        hydratedPicks.push(h);
      }
    }

    const responsePayload: ClientAdvisorResponse = {
      analysisMode,
      modelUsed,
      aiNotice,
      ufValueClp,
      evaluatedProjectsCount: allProjects.length,
      inspectedUnitsProjectsCount: bundles.length,
      capacityNow,
      capacityAt24Months,
      debtSummary,
      diagnostico: aiResult.diagnostico,
      mejor_opcion: hydratedPicks[0] || null,
      alternativas: hydratedPicks.slice(1, 3),
      plan_de_accion: Array.isArray(aiResult.plan_de_accion)
        ? aiResult.plan_de_accion
        : [],
      mensaje_whatsapp: aiResult.mensaje_whatsapp || "",
    };

    return NextResponse.json(responsePayload);
  } catch (error) {
    console.error("Error en /api/client-advisor:", error);
    return NextResponse.json(
      { error: "Error procesando el análisis de la ficha del cliente." },
      { status: 500 }
    );
  }
}
