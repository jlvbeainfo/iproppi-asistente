import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import {
  findNearbyPois,
  geocodeLocationChile,
  haversineKm,
  loadProjectsLive,
  normalizeText,
  ProjectWithCoords,
} from "@/lib/projects";
import { fetchGoogleNearbyPois } from "@/lib/google-maps";
import { enrichPoisWithWalkingDistances } from "@/lib/walking-routes";
import { getProjectUnitsSummary } from "@/lib/iproppi-units";
import { recordUsage } from "@/lib/usage-tracker";
import { getServerSecret } from "@/lib/cf-env";
import { NearbyPoi } from "@/lib/chile-pois";

interface RecommendationPick {
  id: string;
  rank: number;
  motivo_principal: string;
  puntos_fuertes: string[];
  alerta: string | null;
}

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

function formatDistanceM(meters: number): string {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function getClosestPoi(
  pois: NearbyPoi[] | undefined,
  category: NearbyPoi["category"]
): NearbyPoi | undefined {
  return pois?.find((p) => p.category === category);
}

function buildLocalRecommendations(
  candidates: ProjectWithCoords[],
  locationQuery: string,
  clientNotes: string,
  maxUf: number | null,
  preferredCommunes: string[] = []
): { top_picks: RecommendationPick[]; whatsapp_message: string } {
  const notes = normalizeText(clientNotes || "");
  const wantsImmediate =
    notes.includes("inmediata") ||
    notes.includes("ahora") ||
    notes.includes("ya") ||
    notes.includes("renta inmediata");
  const wantsFuture =
    notes.includes("futura") ||
    notes.includes("blanco") ||
    notes.includes("verde") ||
    notes.includes("cuotas") ||
    notes.includes("2027") ||
    notes.includes("2028") ||
    notes.includes("2029") ||
    notes.includes("2030");
  const wantsBonoPie =
    notes.includes("bono pie") || notes.includes("bp") || notes.includes("sin pie");
  const wantsAagg =
    notes.includes("arriendo garantizado") ||
    notes.includes("aagg") ||
    notes.includes("garantizado");
  const wantsMetro = notes.includes("metro") || notes.includes("conectividad");
  const wantsHealth =
    notes.includes("hospital") || notes.includes("clinica") || notes.includes("salud");
  const wantsBudget =
    notes.includes("barat") ||
    notes.includes("economic") ||
    notes.includes("menor precio") ||
    notes.includes("bajo");

  const prices = candidates.map((c) => c.effective_price_uf);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const priceRange = Math.max(1, maxPrice - minPrice);

  const normLocationQuery = normalizeText(locationQuery);
  const normPreferred = new Set(preferredCommunes.map((c) => normalizeText(c)));
  const scored = candidates.map((p) => {
    let score = 50;

    // 0. Prioridad fuerte si pertenece exactamente a la(s) comuna(s) buscada(s)
    const projLocNorm = normalizeText(p.location || "");
    if (
      projLocNorm === normLocationQuery ||
      (normPreferred.size > 0 && normPreferred.has(projLocNorm))
    ) {
      score += 35;
    }

    // 1. Cercanía a la ubicación objetivo (0 a 25 pts)
    if (p.distance_km !== undefined) {
      score += Math.max(0, 25 - p.distance_km * 4);
    }

    // 2. Relación precio UF dentro de los candidatos (0 a 18 pts)
    const priceScore = ((maxPrice - p.effective_price_uf) / priceRange) * (wantsBudget ? 24 : 16);
    score += priceScore;

    // 3. Condiciones comerciales de inversión
    if (p.bono_pie_pct) {
      score += Math.min(18, p.bono_pie_pct * (wantsBonoPie ? 1.4 : 0.8));
    }
    if (p.aagg_years) {
      score += Math.min(18, p.aagg_years * (wantsAagg ? 5 : 3));
    }
    if (wantsImmediate && p.delivery_type === "immediate") score += 15;
    if (wantsFuture && p.delivery_type !== "immediate") score += 12;
    if (p.accepts_abono) score += 4;

    // 4. Entorno y plusvalía (POIs cercanos)
    const closestMetro = getClosestPoi(p.nearby_pois, "metro");
    if (closestMetro) {
      const metroPts =
        closestMetro.distance_m <= 500
          ? 14
          : closestMetro.distance_m <= 900
          ? 9
          : 4;
      score += wantsMetro ? metroPts * 1.5 : metroPts;
    }

    const closestHealth = getClosestPoi(p.nearby_pois, "salud");
    if (closestHealth && closestHealth.distance_m <= 1500) {
      score += wantsHealth ? 10 : 4;
    }

    const closestSuper = getClosestPoi(p.nearby_pois, "supermercado");
    if (closestSuper && closestSuper.distance_m <= 800) {
      score += 5;
    }

    const totalPois = p.nearby_pois?.length ?? 0;
    score += Math.min(8, totalPois * 0.7);

    // 5. Stock real disponible
    if (p.units_summary) {
      if (p.units_summary.matching_count > 0) {
        score += Math.min(10, 4 + p.units_summary.matching_count * 0.4);
      } else if (p.units_summary.available_count === 0) {
        score -= 40;
      }
    }

    return { project: p, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top2 = scored.slice(0, 2);

  const top_picks: RecommendationPick[] = top2.map(({ project: p }, idx) => {
    const closestMetro = getClosestPoi(p.nearby_pois, "metro");
    const closestSuper = getClosestPoi(p.nearby_pois, "supermercado");
    const closestHealth = getClosestPoi(p.nearby_pois, "salud");
    const closestEdu = getClosestPoi(p.nearby_pois, "educacion");

    const fuertes: string[] = [];
    if (p.bono_pie_pct) {
      fuertes.push(`Bono pie de ${p.bono_pie_pct}% (${p.stage_label || "ver condiciones"})`);
    } else if (p.stage_label) {
      fuertes.push(`Condiciones comerciales: ${p.stage_label}`);
    }
    if (p.aagg_years) {
      fuertes.push(`Arriendo garantizado por ${p.aagg_years} años para dar estabilidad al flujo`);
    }
    if (closestMetro) {
      fuertes.push(
        `A ${formatDistanceM(closestMetro.distance_m)} (~${closestMetro.walk_min} min) de ${closestMetro.name}`
      );
    }
    if (closestSuper) {
      fuertes.push(
        `Supermercado cercano: ${closestSuper.name} (${formatDistanceM(closestSuper.distance_m)})`
      );
    }
    if (closestHealth && fuertes.length < 4) {
      fuertes.push(
        `Centro de salud cercano: ${closestHealth.name} (${formatDistanceM(closestHealth.distance_m)})`
      );
    }
    if (closestEdu && fuertes.length < 4) {
      fuertes.push(
        `Alta demanda de arriendo cerca de ${closestEdu.name} (${formatDistanceM(closestEdu.distance_m)})`
      );
    }

    if (p.units_summary && p.units_summary.matching_count > 0) {
      const sample = p.units_summary.matching_units[0];
      const sampleTxt = sample
        ? ` (ej. Depto ${sample.code}${sample.floor ? `, piso ${sample.floor}` : ""}, ${sample.orientation}, ${sample.price_uf.toLocaleString("es-CL")} UF)`
        : "";
      fuertes.unshift(
        `Stock real: ${p.units_summary.matching_count} unidad(es) disponible(s)${sampleTxt}`
      );
    }

    const entregaTexto =
      p.delivery_type === "immediate"
        ? "entrega inmediata"
        : p.expected_delivery_date
        ? `entrega estimada ${p.expected_delivery_date.slice(0, 7)}`
        : "entrega futura";

    const motivoParts = [
      `${p.name} (${p.location}) destaca desde ${p.effective_price_uf.toLocaleString("es-CL")} UF con ${entregaTexto}`,
    ];
    if (p.bono_pie_pct && p.aagg_years) {
      motivoParts.push(`combinando bono pie ${p.bono_pie_pct}% y arriendo garantizado ${p.aagg_years} años`);
    } else if (p.bono_pie_pct) {
      motivoParts.push(`apoyando la compra con bono pie del ${p.bono_pie_pct}%`);
    } else if (p.aagg_years) {
      motivoParts.push(`con arriendo garantizado de ${p.aagg_years} años`);
    }
    if (closestMetro) {
      motivoParts.push(`y excelente conectividad junto a ${closestMetro.name}`);
    }

    let alerta: string | null = null;
    if (p.bedrooms === 0) {
      alerta = "Tipología Studio (0 dormitorios / 1 baño): ideal para renta joven, validar si el cliente prefiere 1D separado.";
    } else if (p.delivery_type !== "immediate" && wantsImmediate) {
      alerta = `El cliente mencionó entrega inmediata, pero este proyecto es de ${entregaTexto}.`;
    } else if (maxUf && p.effective_price_uf > maxUf * 0.95) {
      alerta = "Precio cercano al tope de presupuesto UF; confirmar dividendo y gastos operacionales.";
    } else if (p.lat === null) {
      alerta = "Sin coordenadas exactas en el catálogo original; verificar ubicación exacta antes de visitar.";
    }

    return {
      id: p.id,
      rank: idx + 1,
      motivo_principal: `${motivoParts.join(", ")}.`,
      puntos_fuertes: fuertes.slice(0, 4),
      alerta,
    };
  });

  const lines = [
    `Hola! Revisé nuestro catálogo en el sector de ${locationQuery} y seleccioné las ${top2.length} mejores alternativas de inversión para tu perfil:`,
    "",
  ];

  top2.forEach(({ project: p }, idx) => {
    const closestMetro = getClosestPoi(p.nearby_pois, "metro");
    const tipologia =
      p.bedrooms === 0 ? "Studio" : `${p.bedrooms}D / ${p.bathrooms}B`;
    lines.push(
      `*${idx + 1}. ${p.name}* (${p.developer_name} · ${p.location})`
    );
    lines.push(
      `• Desde *${p.effective_price_uf.toLocaleString("es-CL")} UF* · ${tipologia} · ${p.usable_area_m2} m²`
    );
    if (p.units_summary && p.units_summary.matching_count > 0) {
      const u = p.units_summary.matching_units[0];
      lines.push(
        `• Stock real: ${p.units_summary.matching_count} unidad(es) disponible(s)${
          u
            ? ` — ej. Depto ${u.code}${u.floor ? ` (piso ${u.floor})` : ""}, ${u.orientation}, ${u.price_uf.toLocaleString("es-CL")} UF`
            : ""
        }`
      );
    }
    if (p.stage_label) lines.push(`• Condiciones: ${p.stage_label}`);
    if (closestMetro) {
      lines.push(
        `• Entorno: ${closestMetro.name} a ${formatDistanceM(closestMetro.distance_m)} (~${closestMetro.walk_min} min caminando)`
      );
    }
    if (p.google_maps_url) lines.push(`• Ubicación: ${p.google_maps_url}`);
    lines.push("");
  });

  lines.push(
    "¿Cuál de estas opciones te gustaría que revisemos en detalle con simulación de dividendo y rentabilidad?"
  );

  return {
    top_picks,
    whatsapp_message: lines.join("\n"),
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      locationQuery?: string;
      maxUf?: number | null;
      radiusKm?: number;
      clientNotes?: string;
      deliveryType?: string;
      bedrooms?: string;
    };
    const {
      locationQuery,
      maxUf,
      radiusKm = 5,
      clientNotes = "",
      deliveryType = "all",
      bedrooms = "all",
    } = body;

    if (!locationQuery?.trim()) {
      return NextResponse.json(
        { error: "Ingresa una ubicación, comuna o estación de metro." },
        { status: 400 }
      );
    }

    const { projects: allProjects } = await loadProjectsLive();
    const normalizedQuery = normalizeText(locationQuery);

    // Detectar si el usuario buscó una o varias comunas del catálogo (ej: "Ñuñoa, Santiago, La Florida")
    const catalogCommunes = Array.from(
      new Set(allProjects.map((p) => p.location).filter(Boolean))
    );

    const looksLikeStreetOrMetro =
      /\d/.test(normalizedQuery) ||
      /\b(metro|estacion|av|avenida|calle|pasaje|alameda|parque|mall|hospital|clinica)\b/.test(
        normalizedQuery
      );

    const IGNORE_SUFFIXES = new Set([
      "chile",
      "region metropolitana",
      "rm",
      "region de la araucania",
      "araucania",
    ]);

    const matchedCatalogCommunes: string[] = [];
    const unmatchedCommuneTokens: string[] = [];

    if (!looksLikeStreetOrMetro) {
      const rawTokens = String(locationQuery)
        .split(/[,;/]+|\s+\by\b\s+|\s+\bo\b\s+/i)
        .map((t: string) => t.replace(/^comuna\s+de\s+/i, "").trim())
        .filter(Boolean);

      for (const rawToken of rawTokens) {
        const normToken = normalizeText(rawToken);
        if (!normToken || IGNORE_SUFFIXES.has(normToken)) continue;
        const found = catalogCommunes.find(
          (c) => normalizeText(c) === normToken
        );
        if (found) {
          if (!matchedCatalogCommunes.includes(found)) {
            matchedCatalogCommunes.push(found);
          }
        } else {
          unmatchedCommuneTokens.push(rawToken);
        }
      }
    }

    const isMultiCommuneSearch = matchedCatalogCommunes.length > 1;
    // En búsqueda multi-comuna (ej. "Ñuñoa, Santiago, La Florida") no fijamos un solo pin de radio
    const targetCoords = isMultiCommuneSearch
      ? null
      : await geocodeLocationChile(
          matchedCatalogCommunes.length === 1
            ? matchedCatalogCommunes[0]
            : locationQuery
        );

    const matchesStructuredFilters = (p: ProjectWithCoords) => {
      if (maxUf && Number(maxUf) > 0 && p.effective_price_uf > Number(maxUf)) {
        return false;
      }
      if (deliveryType === "immediate" && p.delivery_type !== "immediate") {
        return false;
      }
      if (deliveryType === "long_term" && p.delivery_type === "immediate") {
        return false;
      }
      // Nota: el filtro de dormitorios se valida con stock real de unidades (un proyecto "desde 1D"
      // puede tener unidades 2D disponibles). Solo prefiltramos si piden Studio (0D) o si falla la API.
      return true;
    };

    const attachDistance = (p: ProjectWithCoords): ProjectWithCoords => {
      const dist =
        targetCoords && p.lat !== null && p.lng !== null
          ? Number(
              haversineKm(targetCoords.lat, targetCoords.lng, p.lat, p.lng).toFixed(2)
            )
          : undefined;
      return { ...p, distance_km: dist };
    };

    const withDistances = allProjects.map(attachDistance);

    // Proyectos dentro del radio geográfico + filtro estructurado
    let inRadius = targetCoords
      ? withDistances.filter((p) => {
          if (!matchesStructuredFilters(p)) return false;
          if (p.distance_km !== undefined) {
            return p.distance_km <= Number(radiusKm);
          }
          const locNorm = normalizeText(p.location || "");
          return (
            locNorm.includes(normalizedQuery) ||
            normalizedQuery.includes(locNorm)
          );
        })
      : [];

    // Respaldo por coincidencia de texto si no hubo resultados en el radio
    if (inRadius.length === 0 && matchedCatalogCommunes.length === 0) {
      inRadius = withDistances.filter(
        (p) =>
          matchesStructuredFilters(p) &&
          (normalizeText(p.location || "").includes(normalizedQuery) ||
            normalizeText(p.name || "").includes(normalizedQuery) ||
            normalizedQuery.includes(normalizeText(p.location || "")))
      );
    }

    let filtered: ProjectWithCoords[] = [];
    let searchScopeNote: string | undefined;

    if (matchedCatalogCommunes.length > 0) {
      const matchedSet = new Set(
        matchedCatalogCommunes.map((c) => normalizeText(c))
      );
      const exactCommuneMatches = withDistances.filter(
        (p) =>
          matchedSet.has(normalizeText(p.location)) &&
          matchesStructuredFilters(p)
      );

      if (exactCommuneMatches.length >= 2) {
        filtered = exactCommuneMatches;
        if (unmatchedCommuneTokens.length > 0) {
          searchScopeNote = `En ${unmatchedCommuneTokens.join(
            ", "
          )} no hay proyectos publicados en catálogo; mostramos las mejores opciones en ${matchedCatalogCommunes.join(
            ", "
          )}.`;
        }
      } else if (exactCommuneMatches.length > 0) {
        const exactIds = new Set(exactCommuneMatches.map((p) => p.id));
        const neighbors = inRadius
          .filter((p) => !exactIds.has(p.id))
          .sort(
            (a, b) =>
              (a.distance_km ?? 999) - (b.distance_km ?? 999) ||
              a.effective_price_uf - b.effective_price_uf
          );
        filtered = [...exactCommuneMatches, ...neighbors];
        searchScopeNote = `En ${matchedCatalogCommunes.join(
          ", "
        )} hay ${exactCommuneMatches.length} proyecto(s) con estos filtros${
          neighbors.length > 0
            ? `; completamos las opciones con comunas vecinas dentro de ${radiusKm} km`
            : ""
        }.`;
      } else {
        filtered = inRadius;
        if (filtered.length > 0) {
          searchScopeNote = `No hay proyectos en ${matchedCatalogCommunes.join(
            ", "
          )} que cumplan exactamente con el filtro UF/entrega/dormitorios; mostramos las opciones más cercanas dentro de ${radiusKm} km.`;
        }
      }
    } else {
      filtered = inRadius;
      // Si buscó una comuna que no está en el catálogo (ej. Providencia, Las Condes), avisar con transparencia
      if (!looksLikeStreetOrMetro && filtered.length > 0) {
        const communesInResult = Array.from(new Set(filtered.map((p) => p.location)));
        const hasExactInResult = communesInResult.some(
          (c) => normalizeText(c) === normalizedQuery
        );
        if (!hasExactInResult) {
          searchScopeNote = `No hay proyectos publicados dentro de "${locationQuery}" en el catálogo; mostramos las mejores opciones en sectores cercanos dentro de ${radiusKm} km (${communesInResult
            .slice(0, 3)
            .join(", ")}).`;
        }
      }
    }

    // Ordenar poniendo primero proyectos de las comunas exactas (si aplica), luego distancia y precio UF
    const matchedCommuneSet = new Set(
      matchedCatalogCommunes.map((c) => normalizeText(c))
    );
    filtered.sort((a, b) => {
      if (matchedCommuneSet.size > 0) {
        const aExact = matchedCommuneSet.has(normalizeText(a.location)) ? 0 : 1;
        const bExact = matchedCommuneSet.has(normalizeText(b.location)) ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
      }
      return (
        (a.distance_km ?? 999) - (b.distance_km ?? 999) ||
        a.effective_price_uf - b.effective_price_uf
      );
    });

    // En búsquedas multi-comuna, balancear candidatos entre todas las comunas pedidas (round-robin)
    let selectedForCandidates: ProjectWithCoords[];
    if (isMultiCommuneSearch && filtered.length > 12) {
      const queues = matchedCatalogCommunes.map((c) =>
        filtered.filter((p) => normalizeText(p.location) === normalizeText(c))
      );
      const balanced: ProjectWithCoords[] = [];
      let round = 0;
      while (balanced.length < 12) {
        let addedAny = false;
        for (const q of queues) {
          if (round < q.length && balanced.length < 12) {
            balanced.push(q[round]);
            addedAny = true;
          }
        }
        if (!addedAny) break;
        round++;
      }
      selectedForCandidates = balanced;
    } else {
      selectedForCandidates = filtered.slice(0, 12);
    }

    // Consultar stock real de unidades en vivo (cacheado 15 min) para los candidatos preseleccionados
    const hasBedroomsFilter =
      bedrooms !== "all" &&
      bedrooms !== "" &&
      bedrooms !== null &&
      bedrooms !== undefined;

    const rawCandidates = selectedForCandidates.map((p) => ({
      ...p,
      nearby_pois:
        p.lat !== null && p.lng !== null ? findNearbyPois(p.lat, p.lng) : [],
    }));

    const candidatesWithLiveStock = await Promise.all(
      rawCandidates.map(async (p) => {
        const unitsSummary = await getProjectUnitsSummary(p.id, {
          maxUf: maxUf ? Number(maxUf) : null,
          bedrooms,
        });
        if (!unitsSummary) return p;

        return {
          ...p,
          effective_price_uf:
            unitsSummary.min_matching_uf ?? p.effective_price_uf,
          units_summary: unitsSummary,
        };
      })
    );

    // Excluir proyectos agotados o sin unidades que cumplan el filtro (siempre que existan otros con stock real)
    const withRealMatchingStock = candidatesWithLiveStock.filter((p) => {
      if (p.units_summary) {
        return p.units_summary.matching_count > 0;
      }
      // Si la API de unidades no respondió para este proyecto, aplicar filtro de dormitorios de proyectos.json
      if (hasBedroomsFilter) {
        const targetBed = Number(bedrooms);
        if (!Number.isNaN(targetBed)) {
          return targetBed >= 2 ? p.bedrooms >= 2 : p.bedrooms === targetBed;
        }
      }
      return true;
    });

    let candidates = withRealMatchingStock;
    if (candidates.length === 0 && !hasBedroomsFilter) {
      // Si ninguno tuvo stock bajo maxUf exacto pero sí hay unidades disponibles, mostrar fallback con aviso
      const withAnyStock = candidatesWithLiveStock.filter(
        (p) => !p.units_summary || p.units_summary.available_count > 0
      );
      if (withAnyStock.length > 0) {
        candidates = withAnyStock;
        searchScopeNote =
          searchScopeNote ||
          "Las unidades disponibles actualmente en estos proyectos superan el tope UF ingresado o están en actualización; revisa el detalle de stock en cada tarjeta.";
      }
    }

    if (candidates.length === 0) {
      return NextResponse.json({
        resolvedLocation: targetCoords?.displayName ?? locationQuery,
        targetCoords: targetCoords
          ? { lat: targetCoords.lat, lng: targetCoords.lng }
          : null,
        radiusKm: Number(radiusKm),
        recommendations: [],
        whatsappMessage: "",
        totalMatches: 0,
        analysisMode: "smart_local",
        note: "No se encontraron proyectos con esos filtros. Prueba ampliando el radio, el presupuesto UF o cambiando dormitorios/entrega.",
      });
    }

    let topPicks: RecommendationPick[] = [];
    let whatsappMessage = "";
    let analysisMode: "gemini" | "smart_local" = "smart_local";
    let aiNotice: string | undefined;

    const apiKey = getServerSecret("GEMINI_API_KEY");

    if (isValidGeminiKey(apiKey)) {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const compactCandidates = candidates.map((p) => ({
          id: p.id,
          nombre: p.name,
          inmobiliaria: p.developer_name,
          comuna: p.location,
          distancia_km: p.distance_km ?? null,
          precio_uf: p.effective_price_uf,
          entrega: p.delivery_type,
          fecha_entrega: p.expected_delivery_date,
          etapa_condiciones: p.stage_label,
          dormitorios: p.bedrooms,
          banos: p.bathrooms,
          superficie_m2: p.usable_area_m2,
          reserva_clp: p.reservation_clp,
          acepta_abono: p.accepts_abono,
          stock_real: p.units_summary
            ? {
                unidades_disponibles_que_calzan: p.units_summary.matching_count,
                unidades_disponibles_totales: p.units_summary.available_count,
                tipologias: p.units_summary.typologies.map(
                  (t) => `${t.label} (${t.count} disp., desde ${t.min_uf} UF)`
                ),
                mejores_unidades: p.units_summary.matching_units.slice(0, 3).map((u) => ({
                  depto: u.code,
                  piso: u.floor,
                  tipologia: u.bedrooms === 0 ? "Studio" : `${u.bedrooms}D/${u.bathrooms}B`,
                  m2_util: u.usable_area_m2,
                  m2_terraza: u.terrace_area_m2,
                  orientacion: u.orientation,
                  precio_uf: u.price_uf,
                })),
              }
            : null,
          puntos_interes_cercanos: (p.nearby_pois || []).slice(0, 6).map((poi) => ({
            nombre: poi.name,
            categoria: poi.category,
            distancia_m: poi.distance_m,
          })),
        }));

        const prompt = `
Eres un asesor inmobiliario experto en inversión en departamentos nuevos en Chile. Analiza el perfil del cliente y elige los ${Math.min(2, candidates.length)} proyectos MÁS CONVENIENTES de la siguiente lista prefiltrada, considerando ubicación (prioriza fuertemente proyectos dentro de la comuna buscada "${locationQuery}" cuando existan en la lista), condiciones comerciales (Bono Pie, Arriendo Garantizado/AAGG, entrega), precio UF y cercanía a puntos de interés (Metro, hospitales, supermercados, parques, universidades).

Ubicación buscada: ${locationQuery}
Presupuesto máximo UF: ${maxUf || "Sin límite especificado"}
Preferencia entrega: ${deliveryType === "immediate" ? "Entrega inmediata" : deliveryType === "long_term" ? "Entrega futura" : "Indiferente"}
Perfil / notas del cliente: ${clientNotes || "Inversionista estándar, busca buena relación precio/condiciones y alta demanda de arriendo."}

Proyectos candidatos (JSON):
${JSON.stringify(compactCandidates, null, 2)}

Responde EXCLUSIVAMENTE con un JSON válido con esta estructura exacta:
{
  "top_picks": [
    {
      "id": "id exacto del proyecto",
      "rank": 1,
      "motivo_principal": "Por qué es la mejor opción en 1-2 frases concretas mencionando condiciones y entorno",
      "puntos_fuertes": ["punto 1", "punto 2", "punto 3"],
      "alerta": "Detalle a considerar o null si no hay"
    }
  ],
  "whatsapp_message": "Mensaje breve, cercano y profesional para enviarle al cliente por WhatsApp presentando las opciones seleccionadas y su entorno cercano (sin inventar datos que no estén en el JSON)."
}
`;

        const modelCandidates = [
          "gemini-3.5-flash-lite",
          "gemini-3.5-flash",
          "gemini-flash-latest",
        ];

        let lastErr: unknown = null;
        for (const modelName of modelCandidates) {
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: {
                responseMimeType: "application/json",
              },
            });

            await recordUsage("gemini", 1, {
              promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
              outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
            });

            const parsed = JSON.parse(response.text || "{}");
            if (Array.isArray(parsed.top_picks) && parsed.top_picks.length > 0) {
              topPicks = parsed.top_picks.slice(0, 2);
              whatsappMessage = parsed.whatsapp_message || "";
              analysisMode = "gemini";
              break;
            }
          } catch (modelErr) {
            lastErr = modelErr;
          }
        }

        if (topPicks.length === 0 && lastErr) {
          throw lastErr;
        }
      } catch (geminiErr) {
        console.warn("Gemini no disponible, usando motor local:", geminiErr);
        aiNotice =
          "No se pudo conectar con Gemini (verifica tu GEMINI_API_KEY o cuota); se usó el motor de ranking local.";
      }
    } else {
      aiNotice =
        "Modo inteligente local activo (configura GEMINI_API_KEY en .env.local si deseas además redacción con Gemini IA).";
    }

    if (topPicks.length === 0) {
      const localResult = buildLocalRecommendations(
        candidates,
        locationQuery,
        clientNotes,
        maxUf ? Number(maxUf) : null,
        matchedCatalogCommunes
      );
      topPicks = localResult.top_picks;
      whatsappMessage = localResult.whatsapp_message;
      analysisMode = "smart_local";
    }

    // Enriquecer cada recomendación con datos completos, geocodificar si falta lat/lng
    // y consultar puntos de interés reales con Google Places API (New)
    let usedGooglePlaces = false;
    const enrichedPicks = await Promise.all(
      topPicks.map(async (pick, idx) => {
        const full = candidates.find((c) => c.id === pick.id);
        if (!full) return { ...pick, rank: pick.rank || idx + 1, project: null };

        let projectWithCoords = full;
        if (full.lat === null || full.lng === null) {
          const fallbackGeo = await geocodeLocationChile(
            `${full.name}, ${full.location}, Chile`
          );
          if (fallbackGeo) {
            projectWithCoords = {
              ...full,
              lat: fallbackGeo.lat,
              lng: fallbackGeo.lng,
              nearby_pois: findNearbyPois(fallbackGeo.lat, fallbackGeo.lng),
            };
          }
        }

        if (projectWithCoords.lat !== null && projectWithCoords.lng !== null) {
          const googleResult = await fetchGoogleNearbyPois(
            projectWithCoords.lat,
            projectWithCoords.lng,
            projectWithCoords.nearby_pois || []
          );
          if (googleResult.usedGoogle) {
            usedGooglePlaces = true;
          }
          projectWithCoords = {
            ...projectWithCoords,
            nearby_pois: googleResult.pois,
          };
        }

        return {
          ...pick,
          rank: pick.rank || idx + 1,
          project: projectWithCoords,
        };
      })
    );

    const validRecommendations = enrichedPicks.filter((r) => r.project !== null);

    // Calcular distancias reales caminando por calle de forma secuencial para evitar rate-limit de OSRM
    for (const rec of validRecommendations) {
      const proj = rec.project;
      if (proj && proj.lat !== null && proj.lng !== null && proj.nearby_pois?.length) {
        proj.nearby_pois = await enrichPoisWithWalkingDistances(
          proj.lat,
          proj.lng,
          proj.nearby_pois
        );
      }
    }

    return NextResponse.json({
      resolvedLocation: isMultiCommuneSearch
        ? matchedCatalogCommunes.join(", ")
        : targetCoords?.displayName ?? locationQuery,
      targetCoords: targetCoords
        ? { lat: targetCoords.lat, lng: targetCoords.lng }
        : null,
      radiusKm: Number(radiusKm),
      recommendations: validRecommendations,
      whatsappMessage,
      totalMatches: filtered.length,
      analysisMode,
      poiSource: usedGooglePlaces ? "google" : "local",
      aiNotice,
      note: searchScopeNote,
    });
  } catch (error) {
    console.error("Error en /api/recommend:", error);
    return NextResponse.json(
      { error: "Error procesando la recomendación." },
      { status: 500 }
    );
  }
}
