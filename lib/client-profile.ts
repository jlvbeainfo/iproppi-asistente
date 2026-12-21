import {
  DEFAULT_FINANCIAL_PARAMS,
  evaluateClientCapacity,
  type ClientCapacitySummary,
  type ClientFinancialProfile,
  type FitStatus,
} from "./financial-evaluator";

export type DebtType =
  | "consumo"
  | "tarjeta"
  | "automotriz"
  | "hipotecario"
  | "cae"
  | "linea_credito"
  | "otra";

export const DEBT_TYPE_LABELS: Record<DebtType, string> = {
  consumo: "Crédito de consumo",
  tarjeta: "Tarjeta de crédito (cuotas)",
  automotriz: "Crédito automotriz",
  hipotecario: "Crédito hipotecario vigente",
  cae: "CAE / Educacional",
  linea_credito: "Línea de crédito",
  otra: "Otra deuda",
};

export interface ClientDebtItem {
  id: string;
  type: DebtType;
  institution: string;
  monthlyPaymentClp: number;
  remainingBalanceClp?: number | null;
  remainingMonths?: number | null;
  canPrepay?: boolean;
  notes?: string;
}

export interface ClientNoteEntry {
  id: string;
  createdAt: string;
  text: string;
}

export type PurchasePurpose = "inversion" | "vivir" | "mixto" | "segunda_vivienda";
export type MaritalStatus =
  | "soltero"
  | "casado"
  | "conviviente_civil"
  | "divorciado"
  | "viudo";
export type EmploymentType =
  | "dependiente_indefinido"
  | "dependiente_plazo_fijo"
  | "independiente"
  | "empresario"
  | "rentista_jubilado";
export type CreditHistoryStatus = "limpio" | "regularizando" | "observaciones";
export type PreApprovalStatus = "no_tiene" | "en_tramite" | "aprobada";
export type RequirementLevel = "no_requiere" | "deseable" | "obligatorio";
export type DeliveryPreference = "all" | "immediate" | "long_term";
export type FloorPreference = "indiferente" | "bajos" | "medios" | "altos";
export type OrientationPreference =
  | "indiferente"
  | "Norte"
  | "Nor-Oriente"
  | "Nor-Poniente"
  | "Oriente"
  | "Poniente"
  | "Sur";
export type CommercialBenefitPref = "indiferente" | "bono_pie" | "aagg" | "ambos";

export type EnvironmentPriority =
  | "metro"
  | "salud"
  | "supermercado"
  | "parque"
  | "educacion"
  | "comercio";

export interface ClientAppointmentInfo {
  title: string;
  startTime: string;
  endTime?: string | null;
  status?: string | null;
  meetingUrl?: string | null;
  calendarName?: string | null;
  source?: "ghl" | "google_calendar" | "manual";
}

export interface ClientProfile {
  id: string;
  createdAt: string;
  updatedAt: string;

  // Origen CRM / GoHighLevel (opcional)
  source?: "manual" | "ghl" | "google_calendar";
  ghlContactId?: string | null;
  ghlTags?: string[];
  nextAppointment?: ClientAppointmentInfo | null;

  // 1. Datos personales y contacto
  fullName: string;
  rut: string;
  phone: string;
  email: string;
  age: number | null;
  maritalStatus: MaritalStatus;

  // 2. Grupo familiar y estilo de vida
  purchasePurpose: PurchasePurpose;
  adultsCount: number;
  childrenCount: number;
  childrenAges: string;
  hasPets: boolean;
  petsDetail: string;
  commuteMode: "metro_transporte" | "auto" | "mixto" | "remoto";
  workOrStudyZone: string;

  // 3. Perfil laboral y financiero
  employmentType: EmploymentType;
  jobSeniorityMonths: number | null;
  monthlyIncomeClp: number;
  coBorrowerEnabled: boolean;
  coBorrowerRelation: string;
  coBorrowerIncomeClp: number;
  initialSavingsClp: number;
  monthlySavingsClp: number;
  creditHistory: CreditHistoryStatus;
  creditHistoryNotes: string;
  preApprovalStatus: PreApprovalStatus;
  preApprovalBank: string;
  preApprovalMaxUf: number | null;
  existingPropertiesCount: number;

  // 4. Detalle de deudas vigentes
  debts: ClientDebtItem[];

  // 5. Parámetros de simulación hipotecaria
  annualRatePct: number;
  termYears: number;
  bankFinancingPct: number;
  maxDividendRatioPct: number;

  // 6. Preferencias de propiedad y ubicación
  preferredCommunes: string[];
  otherLocations: string;
  preferredTypologies: string[]; // "0" (Studio), "1", "2", "3+"
  deliveryPreference: DeliveryPreference;
  maxDeliveryYear: number | null;
  targetMaxUf: number | null;
  minAreaM2: number | null;
  parkingRequirement: RequirementLevel;
  storageRequirement: RequirementLevel;
  orientationPreference: OrientationPreference;
  floorPreference: FloorPreference;
  commercialBenefitPref: CommercialBenefitPref;
  environmentPriorities: EnvironmentPriority[];

  // 7. Notas de reuniones y observaciones libres
  freeNotes: string;
  meetingLogs: ClientNoteEntry[];
}

export interface ClientDebtSummary {
  combinedIncomeClp: number;
  totalMonthlyDebtClp: number;
  totalDebtBalanceClp: number;
  prepayableMonthlyDebtClp: number;
  shortTermMonthlyDebt12mClp: number;
  shortTermMonthlyDebt24mClp: number;
  debtToIncomePct: number;
}

export interface AdvisorRecommendedUnit {
  code: string;
  floor: number | null;
  typology: string;
  bedrooms: number;
  bathrooms: number;
  usable_area_m2: number;
  terrace_area_m2: number;
  orientation: string | null;
  price_uf: number;
  parking_requirement?: string | null;
  storage_requirement?: string | null;
  estimated_dividend_uf: number;
  estimated_dividend_clp: number;
  client_pie_uf: number;
  client_pie_clp: number;
  monthly_pie_installment_clp: number;
  months_to_delivery: number;
  total_load_ratio_pct: number;
  fit_status: FitStatus;
  fit_score: number;
}

export interface AdvisorPickDetail {
  project_id: string;
  project_name: string;
  developer_name: string;
  location: string;
  delivery_type: string;
  expected_delivery_date: string | null;
  stage_label: string | null;
  bono_pie_pct: number | null;
  aagg_years: number | null;
  reservation_clp: number;
  effective_price_uf: number;
  lat: number | null;
  lng: number | null;
  google_maps_url?: string | null;
  presentation_url?: string | null;
  recommended_unit_code: string | null;
  recommended_unit: AdvisorRecommendedUnit | null;
  alternative_units: AdvisorRecommendedUnit[];
  fit_status: FitStatus;
  fit_score: number;
  role_label: string; // ej. "Mejor Opción #1" / "Alternativa menor pie"
  razon_principal: string;
  como_calza_con_ficha: string[];
  alertas_y_objeciones: string[];
  estrategia_cierre: string;
  nearby_highlights: Array<{
    name: string;
    category: string;
    distance_m: number;
    walk_min: number;
  }>;
}

export interface ClientAdvisorResponse {
  analysisMode: "gemini" | "smart_local";
  modelUsed?: string;
  aiNotice?: string;
  ufValueClp: number;
  evaluatedProjectsCount: number;
  inspectedUnitsProjectsCount: number;
  capacityNow: ClientCapacitySummary;
  capacityAt24Months: ClientCapacitySummary | null;
  debtSummary: ClientDebtSummary;
  diagnostico: {
    resumen_perfil: string;
    fortalezas: string[];
    riesgos_y_alertas: string[];
    estrategia_financiera: string;
  };
  mejor_opcion: AdvisorPickDetail | null;
  alternativas: AdvisorPickDetail[];
  plan_de_accion: string[];
  mensaje_whatsapp: string;
}

export function createEmptyClientProfile(): ClientProfile {
  const now = new Date().toISOString();
  return {
    id: "",
    createdAt: now,
    updatedAt: now,
    source: "manual",
    ghlContactId: null,
    ghlTags: [],
    nextAppointment: null,
    fullName: "",
    rut: "",
    phone: "",
    email: "",
    age: null,
    maritalStatus: "soltero",
    purchasePurpose: "inversion",
    adultsCount: 1,
    childrenCount: 0,
    childrenAges: "",
    hasPets: false,
    petsDetail: "",
    commuteMode: "metro_transporte",
    workOrStudyZone: "",
    employmentType: "dependiente_indefinido",
    jobSeniorityMonths: null,
    monthlyIncomeClp: 0,
    coBorrowerEnabled: false,
    coBorrowerRelation: "",
    coBorrowerIncomeClp: 0,
    initialSavingsClp: 0,
    monthlySavingsClp: 0,
    creditHistory: "limpio",
    creditHistoryNotes: "",
    preApprovalStatus: "no_tiene",
    preApprovalBank: "",
    preApprovalMaxUf: null,
    existingPropertiesCount: 0,
    debts: [],
    annualRatePct: DEFAULT_FINANCIAL_PARAMS.annualRatePct,
    termYears: DEFAULT_FINANCIAL_PARAMS.termYears,
    bankFinancingPct: DEFAULT_FINANCIAL_PARAMS.bankFinancingPct,
    maxDividendRatioPct: DEFAULT_FINANCIAL_PARAMS.maxDividendRatioPct,
    preferredCommunes: [],
    otherLocations: "",
    preferredTypologies: [],
    deliveryPreference: "all",
    maxDeliveryYear: null,
    targetMaxUf: null,
    minAreaM2: null,
    parkingRequirement: "deseable",
    storageRequirement: "deseable",
    orientationPreference: "indiferente",
    floorPreference: "indiferente",
    commercialBenefitPref: "indiferente",
    environmentPriorities: ["metro", "supermercado"],
    freeNotes: "",
    meetingLogs: [],
  };
}

export function computeClientDebtSummary(profile: ClientProfile): ClientDebtSummary {
  const combinedIncomeClp =
    Math.max(0, Number(profile.monthlyIncomeClp) || 0) +
    (profile.coBorrowerEnabled ? Math.max(0, Number(profile.coBorrowerIncomeClp) || 0) : 0);

  let totalMonthlyDebtClp = 0;
  let totalDebtBalanceClp = 0;
  let prepayableMonthlyDebtClp = 0;
  let shortTermMonthlyDebt12mClp = 0;
  let shortTermMonthlyDebt24mClp = 0;

  for (const debt of profile.debts || []) {
    const monthly = Math.max(0, Number(debt.monthlyPaymentClp) || 0);
    const balance = Math.max(0, Number(debt.remainingBalanceClp) || 0);
    const months =
      debt.remainingMonths !== null && debt.remainingMonths !== undefined
        ? Number(debt.remainingMonths)
        : null;

    totalMonthlyDebtClp += monthly;
    totalDebtBalanceClp += balance;
    if (debt.canPrepay) prepayableMonthlyDebtClp += monthly;
    if (months !== null && months > 0 && months <= 12) {
      shortTermMonthlyDebt12mClp += monthly;
    }
    if (months !== null && months > 0 && months <= 24) {
      shortTermMonthlyDebt24mClp += monthly;
    }
  }

  const debtToIncomePct =
    combinedIncomeClp > 0
      ? Number(((totalMonthlyDebtClp / combinedIncomeClp) * 100).toFixed(1))
      : 0;

  return {
    combinedIncomeClp,
    totalMonthlyDebtClp,
    totalDebtBalanceClp,
    prepayableMonthlyDebtClp,
    shortTermMonthlyDebt12mClp,
    shortTermMonthlyDebt24mClp,
    debtToIncomePct,
  };
}

/**
 * Convierte la ficha del cliente a un ClientFinancialProfile para evaluar proyectos.
 * Si se indica `monthsUntilClosing > 0`, descuenta automáticamente cuotas de deudas
 * que terminan de pagarse antes de la escrituración.
 */
export function toFinancialProfile(
  profile: ClientProfile,
  ufValueClp: number,
  monthsUntilClosing = 0
): ClientFinancialProfile {
  const summary = computeClientDebtSummary(profile);
  let activeDebtAtClosing = summary.totalMonthlyDebtClp;

  if (monthsUntilClosing > 0 && Array.isArray(profile.debts)) {
    activeDebtAtClosing = profile.debts.reduce((acc, d) => {
      const monthly = Math.max(0, Number(d.monthlyPaymentClp) || 0);
      const rem =
        d.remainingMonths !== null && d.remainingMonths !== undefined
          ? Number(d.remainingMonths)
          : null;
      if (rem !== null && rem > 0 && rem <= monthsUntilClosing) {
        return acc; // Ya estará pagada antes de escriturar
      }
      return acc + monthly;
    }, 0);
  }

  return {
    monthlyIncomeClp: summary.combinedIncomeClp,
    monthlyDebtClp: activeDebtAtClosing,
    initialSavingsClp: Math.max(0, Number(profile.initialSavingsClp) || 0),
    monthlySavingsClp: Math.max(0, Number(profile.monthlySavingsClp) || 0),
    ufValueClp: ufValueClp > 10_000 ? ufValueClp : DEFAULT_FINANCIAL_PARAMS.ufValueClp,
    annualRatePct: Number(profile.annualRatePct) || DEFAULT_FINANCIAL_PARAMS.annualRatePct,
    termYears: Number(profile.termYears) || DEFAULT_FINANCIAL_PARAMS.termYears,
    maxDividendRatioPct:
      Number(profile.maxDividendRatioPct) || DEFAULT_FINANCIAL_PARAMS.maxDividendRatioPct,
    bankFinancingPct:
      Number(profile.bankFinancingPct) || DEFAULT_FINANCIAL_PARAMS.bankFinancingPct,
  };
}

export function computeCapacitiesForProfile(
  profile: ClientProfile,
  ufValueClp: number
): {
  now: ClientCapacitySummary;
  at24Months: ClientCapacitySummary | null;
  debtSummary: ClientDebtSummary;
} {
  const debtSummary = computeClientDebtSummary(profile);
  const now = evaluateClientCapacity(toFinancialProfile(profile, ufValueClp, 0));
  const at24Months =
    debtSummary.shortTermMonthlyDebt24mClp > 0
      ? evaluateClientCapacity(toFinancialProfile(profile, ufValueClp, 24))
      : null;

  return { now, at24Months, debtSummary };
}
