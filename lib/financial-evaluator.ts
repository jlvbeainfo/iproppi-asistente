export interface ClientFinancialProfile {
  monthlyIncomeClp: number; // Renta líquida mensual (CLP)
  monthlyDebtClp: number; // Cuotas mensuales de deudas vigentes (CLP)
  initialSavingsClp: number; // Ahorro disponible hoy para pie/reserva (CLP)
  monthlySavingsClp: number; // Capacidad de ahorro mensual para cuotas del pie (CLP)
  ufValueClp: number; // Valor UF referencial (CLP)
  annualRatePct: number; // Tasa anual crédito hipotecario (%)
  termYears: number; // Plazo en años (20, 25, 30)
  maxDividendRatioPct: number; // Relación dividendo+deuda / renta máx. (25% o 30%)
  bankFinancingPct: number; // % de financiamiento bancario (80%, 85%, 90%)
}

export const DEFAULT_FINANCIAL_PARAMS = {
  ufValueClp: 41574.08,
  annualRatePct: 4.6,
  termYears: 30,
  maxDividendRatioPct: 25,
  bankFinancingPct: 80,
} as const;

export interface EvaluableProject {
  id: string;
  name: string;
  effective_price_uf: number;
  delivery_type: string;
  expected_delivery_date?: string | null;
  bono_pie_pct?: number | null;
  aagg_years?: number | null;
  accepts_abono?: boolean;
  reservation_clp: number;
}

export interface ClientCapacitySummary {
  maxDividendClp: number;
  maxDividendUf: number;
  maxLoanUf: number;
  maxPropertyUfBase: number;
}

export type FitStatus = "fit" | "tight" | "no_fit";

export interface ProjectFinancialEvaluation {
  status: FitStatus;
  score: number; // 0 a 100
  loanUf: number;
  estimatedDividendUf: number;
  estimatedDividendClp: number;
  dividendOnlyRatioPct: number;
  totalLoadRatioPct: number;
  bonoPiePct: number;
  clientPiePct: number;
  clientPieUf: number;
  clientPieClp: number;
  monthsToDelivery: number;
  monthlyPieInstallmentClp: number;
  pieGapClp: number;
  dividendOk: boolean;
  dividendTight: boolean;
  pieOk: boolean;
  pieTight: boolean;
  summaryText: string;
  highlights: string[];
}

/**
 * Cuota mensual sistema francés exacto en UF (misma fórmula que simulador iProppi: sin seguros ni gastos operacionales).
 */
export function calculateMonthlyDividendUf(
  loanUf: number,
  annualRatePct: number,
  termYears: number
): number {
  if (loanUf <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  const n = termYears * 12;
  const baseFactor =
    r > 0 ? (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1) : 1 / n;
  return loanUf * baseFactor;
}

/**
 * Monto máximo de crédito en UF que soporta un dividendo mensual en UF (sin seguros, igual que iProppi).
 */
export function calculateMaxLoanUf(
  maxDividendUf: number,
  annualRatePct: number,
  termYears: number
): number {
  if (maxDividendUf <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  const n = termYears * 12;
  const baseFactor =
    r > 0 ? (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1) : 1 / n;
  return maxDividendUf / baseFactor;
}

export function evaluateClientCapacity(
  profile: ClientFinancialProfile
): ClientCapacitySummary {
  const ratio = profile.maxDividendRatioPct / 100;
  // En Chile la carga máxima considera dividendo + otras deudas financieras
  const maxDividendClp = Math.max(
    0,
    Math.round(profile.monthlyIncomeClp * ratio - profile.monthlyDebtClp)
  );
  const maxDividendUf =
    profile.ufValueClp > 0 ? maxDividendClp / profile.ufValueClp : 0;
  const maxLoanUf = calculateMaxLoanUf(
    maxDividendUf,
    profile.annualRatePct,
    profile.termYears
  );
  const financingFrac = Math.max(0.5, Math.min(0.95, profile.bankFinancingPct / 100));
  const maxPropertyUfBase = maxLoanUf / financingFrac;

  return {
    maxDividendClp,
    maxDividendUf: Number(maxDividendUf.toFixed(2)),
    maxLoanUf: Number(maxLoanUf.toFixed(2)),
    maxPropertyUfBase: Number(maxPropertyUfBase.toFixed(2)),
  };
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

export function evaluateProjectForClient(
  project: EvaluableProject,
  profile: ClientFinancialProfile
): ProjectFinancialEvaluation {
  const priceUf = project.effective_price_uf;
  const ufClp = Math.max(1, profile.ufValueClp);
  const income = Math.max(1, profile.monthlyIncomeClp);
  const financingFrac = Math.max(0.5, Math.min(0.95, profile.bankFinancingPct / 100));
  const requiredPiePct = Math.max(0, 100 - profile.bankFinancingPct);
  const bonoPiePct = Math.max(0, project.bono_pie_pct ?? 0);

  // El Bono Pie cubre parte (o todo) del pie exigido por el banco
  const clientPiePct = Math.max(0, requiredPiePct - bonoPiePct);
  const clientPieUf = (priceUf * clientPiePct) / 100;
  const clientPieClp = Math.round(clientPieUf * ufClp);

  const loanUf = priceUf * financingFrac;
  const estimatedDividendUf = calculateMonthlyDividendUf(
    loanUf,
    profile.annualRatePct,
    profile.termYears
  );
  const estimatedDividendClp = Math.round(estimatedDividendUf * ufClp);

  const dividendOnlyRatioPct = Number(
    ((estimatedDividendClp / income) * 100).toFixed(1)
  );
  const totalLoadRatioPct = Number(
    (((estimatedDividendClp + profile.monthlyDebtClp) / income) * 100).toFixed(1)
  );

  const maxAllowedRatio = profile.maxDividendRatioPct;
  const dividendOk = totalLoadRatioPct <= maxAllowedRatio;
  const dividendTight =
    !dividendOk && totalLoadRatioPct <= maxAllowedRatio + 6;

  // Evaluación del pie: ahorro inicial + cuotas mensuales hasta la entrega
  const monthsToDelivery = estimateMonthsToDelivery(
    project.delivery_type,
    project.expected_delivery_date
  );
  const remainingPieAfterInitialClp = Math.max(
    0,
    clientPieClp - profile.initialSavingsClp
  );
  const maxSavingsOverBuildClp =
    monthsToDelivery > 0 ? profile.monthlySavingsClp * monthsToDelivery : 0;
  const pieGapClp = Math.max(
    0,
    remainingPieAfterInitialClp - maxSavingsOverBuildClp
  );
  const monthlyPieInstallmentClp =
    monthsToDelivery > 0 && remainingPieAfterInitialClp > 0
      ? Math.round(remainingPieAfterInitialClp / monthsToDelivery)
      : 0;

  const pieOk = pieGapClp === 0;
  // "Ajustado" si falta menos de 20% del pie o menos de $2.5M CLP (financiable con tarjeta/cuotas/abono)
  const pieTight =
    !pieOk &&
    (pieGapClp <= Math.max(2_500_000, clientPieClp * 0.25) ||
      (monthsToDelivery === 0 && Boolean(project.accepts_abono) && pieGapClp <= 4_000_000));

  let status: FitStatus = "no_fit";
  if (dividendOk && pieOk) {
    status = "fit";
  } else if ((dividendOk || dividendTight) && (pieOk || pieTight)) {
    status = "tight";
  } else {
    status = "no_fit";
  }

  // Puntaje de conveniencia financiera (0–100)
  let score = 0;

  // 1. Holgura hipotecaria (hasta 40 pts)
  if (dividendOk) {
    const margin = Math.max(0, maxAllowedRatio - totalLoadRatioPct);
    score += Math.min(40, 28 + margin * 1.2);
  } else if (dividendTight) {
    score += 16;
  } else {
    score += Math.max(0, 10 - (totalLoadRatioPct - maxAllowedRatio));
  }

  // 2. Facilidad para cubrir el pie (hasta 38 pts)
  if (pieOk) {
    if (clientPieClp === 0) {
      score += 38; // Bono Pie cubre el 100% del pie
    } else if (remainingPieAfterInitialClp === 0) {
      score += 35; // Cubre todo el pie con ahorro actual
    } else {
      const savingsUtil =
        profile.monthlySavingsClp > 0
          ? monthlyPieInstallmentClp / profile.monthlySavingsClp
          : 1;
      score += Math.round(24 + Math.max(0, 1 - savingsUtil) * 12);
    }
  } else if (pieTight) {
    score += 14;
  }

  // 3. Incentivos comerciales que protegen flujo de inversión (hasta 22 pts)
  if (bonoPiePct > 0) score += Math.min(10, bonoPiePct * 0.55);
  if (project.aagg_years) score += Math.min(10, project.aagg_years * 2.5);
  if (project.accepts_abono) score += 2;

  score = Math.max(0, Math.min(100, Math.round(score)));

  // Explicaciones concretas para el corredor
  const highlights: string[] = [];
  if (clientPiePct === 0) {
    highlights.push(`Bono Pie ${bonoPiePct}% cubre el 100% del pie`);
  } else if (bonoPiePct > 0) {
    highlights.push(
      `Bono Pie ${bonoPiePct}% reduce tu pie real a ${clientPiePct.toFixed(0)}%`
    );
  }

  if (monthsToDelivery > 0 && remainingPieAfterInitialClp > 0) {
    highlights.push(
      `Pie restante en ~${monthsToDelivery} cuotas de $${monthlyPieInstallmentClp.toLocaleString(
        "es-CL"
      )}/mes`
    );
  } else if (remainingPieAfterInitialClp === 0 && clientPieClp > 0) {
    highlights.push("Tu ahorro inicial cubre el 100% del pie requerido");
  }

  if (project.aagg_years) {
    highlights.push(`Arriendo Garantizado por ${project.aagg_years} años`);
  }

  let summaryText = "";
  if (status === "fit") {
    summaryText =
      "Califica cómodo en dividendo y cubre el pie sin descalce de caja.";
  } else if (status === "tight") {
    const notes: string[] = [];
    if (!dividendOk) {
      notes.push(
        `carga financiera al ${totalLoadRatioPct}% (evaluar co-deudor o mutuaria)`
      );
    }
    if (!pieOk) {
      notes.push(
        `faltan ~$${pieGapClp.toLocaleString("es-CL")} para completar el pie`
      );
    }
    summaryText = `Califica ajustado: ${notes.join(" y ")}.`;
  } else {
    const notes: string[] = [];
    if (!dividendOk && !dividendTight) {
      notes.push(`carga financiera alta (${totalLoadRatioPct}% de la renta)`);
    }
    if (!pieOk && !pieTight) {
      notes.push(
        `brecha de pie de ~$${pieGapClp.toLocaleString("es-CL")}`
      );
    }
    summaryText = `Fuera de capacidad actual: ${notes.join(" y ")}.`;
  }

  return {
    status,
    score,
    loanUf: Math.round(loanUf),
    estimatedDividendUf: Number(estimatedDividendUf.toFixed(2)),
    estimatedDividendClp,
    dividendOnlyRatioPct,
    totalLoadRatioPct,
    bonoPiePct,
    clientPiePct: Number(clientPiePct.toFixed(1)),
    clientPieUf: Number(clientPieUf.toFixed(1)),
    clientPieClp,
    monthsToDelivery,
    monthlyPieInstallmentClp,
    pieGapClp,
    dividendOk,
    dividendTight,
    pieOk,
    pieTight,
    summaryText,
    highlights,
  };
}
