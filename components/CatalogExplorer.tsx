"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Building2,
  Calculator,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Filter,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import type { ProjectUnitsSummary } from "@/lib/iproppi-units";
import {
  ClientFinancialProfile,
  DEFAULT_FINANCIAL_PARAMS,
  evaluateClientCapacity,
  evaluateProjectForClient,
  ProjectFinancialEvaluation,
} from "@/lib/financial-evaluator";

interface ExtraFile {
  id: string;
  title?: string;
  file_name?: string;
  view_url?: string;
  download_url?: string;
}

interface CatalogProject {
  id: string;
  name: string;
  developer_name: string;
  location: string;
  google_maps_url?: string | null;
  image_url?: string | null;
  effective_price_uf: number;
  delivery_type: string;
  expected_delivery_date?: string | null;
  stage_label?: string | null;
  bedrooms: number;
  bathrooms: number;
  usable_area_m2: string;
  reservation_clp: number;
  accepts_abono?: boolean;
  bono_pie_pct?: number | null;
  aagg_years?: number | null;
  presentation?: {
    title?: string;
    view_url?: string;
  } | null;
  extra_files?: ExtraFile[];
}

interface CatalogApiResponse {
  total: number;
  source?: "iproppi_live" | "local_backup";
  syncedAt?: string;
  communes: Array<{ name: string; count: number }>;
  developers: Array<{ name: string; count: number }>;
  deliveryYears?: string[];
  minUf: number;
  maxUf: number;
  projects: CatalogProject[];
}

interface CatalogExplorerProps {
  liveUf?: { value: number; date: string; isLive: boolean } | null;
  onSendToAssistant: (params: {
    locationQuery: string;
    maxUf?: string;
    deliveryType?: string;
    clientNotes?: string;
  }) => void;
}

type SortOption =
  | "financial_fit"
  | "price_asc"
  | "price_desc"
  | "uf_m2_asc"
  | "bp_desc"
  | "aagg_desc"
  | "area_desc"
  | "name_asc";

function getProjectDeliveryYear(p: CatalogProject): string {
  if (p.delivery_type === "immediate") return "immediate";
  return (
    p.expected_delivery_date?.slice(0, 4) ||
    p.stage_label?.match(/20\d{2}/)?.[0] ||
    "future"
  );
}

function getUfPerM2(p: CatalogProject): number {
  const m2 = parseFloat(p.usable_area_m2 || "0");
  if (!m2 || m2 <= 0) return 9999;
  return p.effective_price_uf / m2;
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export default function CatalogExplorer({
  liveUf,
  onSendToAssistant,
}: CatalogExplorerProps) {
  const [catalog, setCatalog] = useState<CatalogApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");

  // Filtros
  const [searchText, setSearchText] = useState("");
  const [selectedCommunes, setSelectedCommunes] = useState<string[]>([]);
  const [minUf, setMinUf] = useState("");
  const [maxUf, setMaxUf] = useState("");
  const [deliveryType, setDeliveryType] = useState("all");
  const [deliveryYear, setDeliveryYear] = useState("all");
  const [minBonoPie, setMinBonoPie] = useState("all");
  const [minAagg, setMinAagg] = useState("all");
  const [minAreaM2, setMinAreaM2] = useState("all");
  const [maxReservationClp, setMaxReservationClp] = useState("all");
  const [bedrooms, setBedrooms] = useState("all");
  const [developer, setDeveloper] = useState("all");
  const [onlySinIvaOr2da, setOnlySinIvaOr2da] = useState(false);
  const [onlyWithPlanos, setOnlyWithPlanos] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("price_asc");

  // Evaluador financiero del cliente
  const [showFinancial, setShowFinancial] = useState(true);
  const [showAssumptions, setShowAssumptions] = useState(false);
  const [monthlyIncome, setMonthlyIncome] = useState("");
  const [monthlyDebt, setMonthlyDebt] = useState("");
  const [initialSavings, setInitialSavings] = useState("");
  const [monthlySavings, setMonthlySavings] = useState("");
  const [ufValueClp, setUfValueClp] = useState(
    String(liveUf?.value ?? DEFAULT_FINANCIAL_PARAMS.ufValueClp)
  );
  const [ufEditedManually, setUfEditedManually] = useState(false);

  // Sincronizar automáticamente cuando llega la UF del día desde /api/uf
  useEffect(() => {
    if (liveUf?.value && !ufEditedManually) {
      setUfValueClp(String(liveUf.value));
    }
  }, [liveUf?.value, ufEditedManually]);
  const [annualRatePct, setAnnualRatePct] = useState(
    String(DEFAULT_FINANCIAL_PARAMS.annualRatePct)
  );
  const [termYears, setTermYears] = useState(
    String(DEFAULT_FINANCIAL_PARAMS.termYears)
  );
  const [maxDividendRatioPct, setMaxDividendRatioPct] = useState(
    String(DEFAULT_FINANCIAL_PARAMS.maxDividendRatioPct)
  );
  const [bankFinancingPct, setBankFinancingPct] = useState(
    String(DEFAULT_FINANCIAL_PARAMS.bankFinancingPct)
  );
  const [onlyQualified, setOnlyQualified] = useState(false);

  // Stock en vivo bajo demanda por proyecto
  const [unitsByProject, setUnitsByProject] = useState<
    Record<
      string,
      { loading: boolean; error?: string; data?: ProjectUnitsSummary; open: boolean }
    >
  >({});

  async function loadCatalog(forceRefresh = false) {
    if (forceRefresh) {
      setSyncing(true);
    } else {
      setLoading(true);
    }
    setError("");
    try {
      const res = await fetch(
        forceRefresh ? "/api/projects?refresh=1" : "/api/projects",
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("No se pudo cargar el catálogo.");
      const json: CatalogApiResponse = await res.json();
      setCatalog(json);
      if (forceRefresh) {
        setUnitsByProject({});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando catálogo");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    loadCatalog(false);
  }, []);

  function toggleCommune(name: string) {
    setSelectedCommunes((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
    );
  }

  function clearFilters() {
    setSearchText("");
    setSelectedCommunes([]);
    setMinUf("");
    setMaxUf("");
    setDeliveryType("all");
    setDeliveryYear("all");
    setMinBonoPie("all");
    setMinAagg("all");
    setMinAreaM2("all");
    setMaxReservationClp("all");
    setBedrooms("all");
    setDeveloper("all");
    setOnlySinIvaOr2da(false);
    setOnlyWithPlanos(false);
    setOnlyQualified(false);
    setSortBy(financialProfile ? "financial_fit" : "price_asc");
  }

  function clearFinancialProfile() {
    setMonthlyIncome("");
    setMonthlyDebt("");
    setInitialSavings("");
    setMonthlySavings("");
    setOnlyQualified(false);
    if (sortBy === "financial_fit") setSortBy("price_asc");
  }

  const financialProfile: ClientFinancialProfile | null = useMemo(() => {
    const income = Number(monthlyIncome);
    if (!income || Number.isNaN(income) || income <= 0) return null;
    return {
      monthlyIncomeClp: income,
      monthlyDebtClp: Math.max(0, Number(monthlyDebt) || 0),
      initialSavingsClp: Math.max(0, Number(initialSavings) || 0),
      monthlySavingsClp: Math.max(0, Number(monthlySavings) || 0),
      ufValueClp: Math.max(10000, Number(ufValueClp) || DEFAULT_FINANCIAL_PARAMS.ufValueClp),
      annualRatePct: Math.max(1, Number(annualRatePct) || DEFAULT_FINANCIAL_PARAMS.annualRatePct),
      termYears: Math.max(5, Number(termYears) || DEFAULT_FINANCIAL_PARAMS.termYears),
      maxDividendRatioPct:
        Math.max(15, Number(maxDividendRatioPct) || DEFAULT_FINANCIAL_PARAMS.maxDividendRatioPct),
      bankFinancingPct:
        Math.max(50, Math.min(95, Number(bankFinancingPct) || DEFAULT_FINANCIAL_PARAMS.bankFinancingPct)),
    };
  }, [
    monthlyIncome,
    monthlyDebt,
    initialSavings,
    monthlySavings,
    ufValueClp,
    annualRatePct,
    termYears,
    maxDividendRatioPct,
    bankFinancingPct,
  ]);

  const capacitySummary = useMemo(
    () => (financialProfile ? evaluateClientCapacity(financialProfile) : null),
    [financialProfile]
  );

  // Activar automáticamente orden por "Mejor calce financiero" cuando ingresan la renta
  useEffect(() => {
    if (financialProfile && sortBy === "price_asc") {
      setSortBy("financial_fit");
    } else if (!financialProfile && sortBy === "financial_fit") {
      setSortBy("price_asc");
    }
  }, [Boolean(financialProfile)]);

  const evaluationsByProject = useMemo(() => {
    const map = new Map<string, ProjectFinancialEvaluation>();
    if (!catalog || !financialProfile) return map;
    for (const p of catalog.projects) {
      map.set(p.id, evaluateProjectForClient(p, financialProfile));
    }
    return map;
  }, [catalog, financialProfile]);

  const financialStats = useMemo(() => {
    if (!financialProfile) return { fit: 0, tight: 0, no_fit: 0 };
    let fit = 0;
    let tight = 0;
    let no_fit = 0;
    evaluationsByProject.forEach((ev) => {
      if (ev.status === "fit") fit++;
      else if (ev.status === "tight") tight++;
      else no_fit++;
    });
    return { fit, tight, no_fit };
  }, [financialProfile, evaluationsByProject]);

  function buildFinancialNotes(): string | undefined {
    const extraPrefs: string[] = [];
    if (minBonoPie !== "all") extraPrefs.push(`Bono Pie mínimo ${minBonoPie}%`);
    if (minAagg !== "all") extraPrefs.push(`Arriendo Garantizado mínimo ${minAagg} años`);
    if (deliveryYear !== "all") {
      extraPrefs.push(
        deliveryYear === "immediate"
          ? "entrega inmediata"
          : `entrega año ${deliveryYear}`
      );
    }
    if (minAreaM2 !== "all") extraPrefs.push(`superficie mínima ${minAreaM2} m²`);
    if (onlySinIvaOr2da) extraPrefs.push("ideal Sin IVA o 2da transferencia");

    if (!financialProfile || !capacitySummary) {
      return extraPrefs.length > 0
        ? `Preferencias del cliente: ${extraPrefs.join(", ")}.`
        : undefined;
    }
    const parts = [
      `Renta líquida $${financialProfile.monthlyIncomeClp.toLocaleString("es-CL")}/mes`,
      financialProfile.monthlyDebtClp > 0
        ? `deuda vigente $${financialProfile.monthlyDebtClp.toLocaleString("es-CL")}/mes`
        : "sin deudas vigentes",
      financialProfile.initialSavingsClp > 0
        ? `ahorro inicial $${financialProfile.initialSavingsClp.toLocaleString("es-CL")}`
        : "sin ahorro inicial",
      financialProfile.monthlySavingsClp > 0
        ? `capacidad de ahorro $${financialProfile.monthlySavingsClp.toLocaleString("es-CL")}/mes`
        : null,
      `dividendo máx. aprox. $${capacitySummary.maxDividendClp.toLocaleString("es-CL")}/mes (${financialProfile.maxDividendRatioPct}% renta, crédito ${financialProfile.bankFinancingPct}% a ${financialProfile.termYears} años)`,
    ].filter(Boolean);
    const prefsStr =
      extraPrefs.length > 0 ? ` Preferencias: ${extraPrefs.join(", ")}.` : "";
    return `Perfil financiero del cliente: ${parts.join(", ")}.${prefsStr} Priorizar proyectos donde el Bono Pie y cuotas del pie calcen con su liquidez.`;
  }

  async function toggleLiveUnits(projectId: string) {
    const current = unitsByProject[projectId];
    if (current?.data) {
      setUnitsByProject((prev) => ({
        ...prev,
        [projectId]: { ...current, open: !current.open },
      }));
      return;
    }

    setUnitsByProject((prev) => ({
      ...prev,
      [projectId]: { loading: true, open: true },
    }));

    try {
      const qs = new URLSearchParams({ projectId });
      if (maxUf && Number(maxUf) > 0) qs.set("maxUf", maxUf);
      if (bedrooms !== "all") qs.set("bedrooms", bedrooms);

      const res = await fetch(`/api/units?${qs.toString()}`);
      const json = (await res.json()) as ProjectUnitsSummary & { error?: string };
      if (!res.ok) throw new Error(json.error || "Error consultando stock");

      setUnitsByProject((prev) => ({
        ...prev,
        [projectId]: { loading: false, open: true, data: json },
      }));
    } catch (err) {
      setUnitsByProject((prev) => ({
        ...prev,
        [projectId]: {
          loading: false,
          open: true,
          error: err instanceof Error ? err.message : "Error de conexión",
        },
      }));
    }
  }

  const filteredProjects = useMemo(() => {
    if (!catalog) return [];
    const q = normalizeText(searchText);
    const minVal = minUf ? Number(minUf) : null;
    const maxVal = maxUf ? Number(maxUf) : null;

    const list = catalog.projects.filter((p) => {
      if (selectedCommunes.length > 0 && !selectedCommunes.includes(p.location)) {
        return false;
      }
      if (minVal && !Number.isNaN(minVal) && p.effective_price_uf < minVal) {
        return false;
      }
      if (maxVal && !Number.isNaN(maxVal) && p.effective_price_uf > maxVal) {
        return false;
      }
      if (deliveryType === "immediate" && p.delivery_type !== "immediate") {
        return false;
      }
      if (deliveryType === "long_term" && p.delivery_type === "immediate") {
        return false;
      }
      if (deliveryYear !== "all") {
        if (getProjectDeliveryYear(p) !== deliveryYear) return false;
      }
      if (minBonoPie !== "all") {
        const minBp = Number(minBonoPie);
        if ((p.bono_pie_pct ?? 0) < minBp) return false;
      }
      if (minAagg !== "all") {
        const minA = Number(minAagg);
        if ((p.aagg_years ?? 0) < minA) return false;
      }
      if (minAreaM2 !== "all") {
        const area = parseFloat(p.usable_area_m2 || "0");
        if (area < Number(minAreaM2)) return false;
      }
      if (maxReservationClp !== "all") {
        if ((p.reservation_clp || 0) > Number(maxReservationClp)) return false;
      }
      if (bedrooms !== "all") {
        const target = Number(bedrooms);
        if (!Number.isNaN(target)) {
          const ok = target >= 2 ? p.bedrooms >= 2 : p.bedrooms === target;
          if (!ok) return false;
        }
      }
      if (developer !== "all" && p.developer_name !== developer) {
        return false;
      }
      if (onlySinIvaOr2da) {
        const s = p.stage_label || "";
        if (!/(sin\s+iva|2da\s+trans)/i.test(s)) return false;
      }
      if (onlyWithPlanos) {
        const hasDocs = Boolean(
          p.presentation?.view_url || (p.extra_files && p.extra_files.length > 0)
        );
        if (!hasDocs) return false;
      }
      if (onlyQualified && financialProfile) {
        const ev = evaluationsByProject.get(p.id);
        if (!ev || ev.status === "no_fit") return false;
      }
      if (q) {
        const haystack = normalizeText(
          `${p.name} ${p.location} ${p.developer_name} ${p.stage_label || ""} ${
            p.expected_delivery_date || ""
          }`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case "financial_fit": {
          const evA = evaluationsByProject.get(a.id);
          const evB = evaluationsByProject.get(b.id);
          const statusRank = (s?: string) =>
            s === "fit" ? 0 : s === "tight" ? 1 : 2;
          const rDiff = statusRank(evA?.status) - statusRank(evB?.status);
          if (rDiff !== 0) return rDiff;
          return (
            (evB?.score ?? 0) - (evA?.score ?? 0) ||
            a.effective_price_uf - b.effective_price_uf
          );
        }
        case "price_desc":
          return b.effective_price_uf - a.effective_price_uf;
        case "uf_m2_asc":
          return getUfPerM2(a) - getUfPerM2(b);
        case "bp_desc":
          return (
            (b.bono_pie_pct ?? 0) - (a.bono_pie_pct ?? 0) ||
            a.effective_price_uf - b.effective_price_uf
          );
        case "aagg_desc":
          return (
            (b.aagg_years ?? 0) - (a.aagg_years ?? 0) ||
            a.effective_price_uf - b.effective_price_uf
          );
        case "area_desc":
          return (
            (parseFloat(b.usable_area_m2 || "0") || 0) -
              (parseFloat(a.usable_area_m2 || "0") || 0) ||
            a.effective_price_uf - b.effective_price_uf
          );
        case "name_asc":
          return a.name.localeCompare(b.name, "es");
        case "price_asc":
        default:
          return a.effective_price_uf - b.effective_price_uf;
      }
    });

    return list;
  }, [
    catalog,
    searchText,
    selectedCommunes,
    minUf,
    maxUf,
    deliveryType,
    deliveryYear,
    minBonoPie,
    minAagg,
    minAreaM2,
    maxReservationClp,
    bedrooms,
    developer,
    onlySinIvaOr2da,
    onlyWithPlanos,
    onlyQualified,
    financialProfile,
    evaluationsByProject,
    sortBy,
  ]);

  const hasActiveFilters =
    Boolean(searchText) ||
    selectedCommunes.length > 0 ||
    Boolean(minUf) ||
    Boolean(maxUf) ||
    deliveryType !== "all" ||
    deliveryYear !== "all" ||
    minBonoPie !== "all" ||
    minAagg !== "all" ||
    minAreaM2 !== "all" ||
    maxReservationClp !== "all" ||
    bedrooms !== "all" ||
    developer !== "all" ||
    onlySinIvaOr2da ||
    onlyWithPlanos ||
    onlyQualified;

  if (loading) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
        Cargando catálogo de proyectos...
      </div>
    );
  }

  if (error || !catalog) {
    return (
      <div className="p-4 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-sm">
        {error || "No se pudo cargar el catálogo."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Evaluador Financiero del Cliente */}
      <section className="bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/30 border border-emerald-500/25 rounded-2xl p-5 md:p-6 space-y-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowFinancial((v) => !v)}
            className="flex items-center gap-2 text-left cursor-pointer"
          >
            <Calculator className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                Evaluador Financiero del Cliente
                {financialProfile && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    Activo · ordenando por conveniencia
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Ingresa renta, deuda y ahorro del cliente para calcular dividendo estimado, pie real con Bono Pie y ordenar qué proyecto le conviene más.
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            {financialProfile && (
              <button
                type="button"
                onClick={clearFinancialProfile}
                className="text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 rounded-lg cursor-pointer transition"
              >
                Limpiar datos
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowFinancial((v) => !v)}
              className="text-xs text-slate-300 hover:text-white bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              {showFinancial ? (
                <>
                  Ocultar <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Abrir <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {showFinancial && (
          <div className="space-y-4 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Renta líquida mensual ($ CLP)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Ej: 2500000"
                  value={monthlyIncome}
                  onChange={(e) => setMonthlyIncome(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                {Number(monthlyIncome) > 0 && (
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    ${Number(monthlyIncome).toLocaleString("es-CL")} / mes
                  </span>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Deuda vigente ($ CLP / mes)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Ej: 250000 (cuotas)"
                  value={monthlyDebt}
                  onChange={(e) => setMonthlyDebt(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                {Number(monthlyDebt) > 0 && (
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    ${Number(monthlyDebt).toLocaleString("es-CL")} en cuotas/mes
                  </span>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Ahorro inicial hoy ($ CLP)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Ej: 3000000"
                  value={initialSavings}
                  onChange={(e) => setInitialSavings(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                {Number(initialSavings) > 0 && (
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    ${Number(initialSavings).toLocaleString("es-CL")} disponibles
                  </span>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Capacidad ahorro mensual ($ CLP)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Ej: 450000 (cuotas pie)"
                  value={monthlySavings}
                  onChange={(e) => setMonthlySavings(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                {Number(monthlySavings) > 0 && (
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    ${Number(monthlySavings).toLocaleString("es-CL")} / mes para pie
                  </span>
                )}
              </div>
            </div>

            {/* Supuestos hipotecarios ajustables */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setShowAssumptions((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Supuestos hipotecarios (UF ${Number(ufValueClp).toLocaleString("es-CL", { maximumFractionDigits: 2 })}{liveUf?.isLive && !ufEditedManually ? ` · al día (${liveUf.date})` : ""} · Tasa {annualRatePct}% · {termYears} años · Crédito {bankFinancingPct}% · Carga máx. {maxDividendRatioPct}%)
                {showAssumptions ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {showAssumptions && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Valor UF ($ CLP)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={ufValueClp}
                      onChange={(e) => {
                        setUfEditedManually(true);
                        setUfValueClp(
                          e.target.value.replace(/[^0-9.,]/g, "").replace(/,/g, ".")
                        );
                      }}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                    {liveUf?.isLive && ufEditedManually && (
                      <button
                        type="button"
                        onClick={() => {
                          setUfEditedManually(false);
                          setUfValueClp(String(liveUf.value));
                        }}
                        className="text-[10px] text-emerald-400 hover:underline mt-1 cursor-pointer"
                      >
                        Usar UF hoy (${liveUf.value.toLocaleString("es-CL")})
                      </button>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Tasa anual (%)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={annualRatePct}
                      onChange={(e) =>
                        setAnnualRatePct(
                          e.target.value.replace(/[^0-9.,]/g, "").replace(/,/g, ".")
                        )
                      }
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Plazo (años)
                    </label>
                    <select
                      value={termYears}
                      onChange={(e) => setTermYears(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      <option value="15">15 años</option>
                      <option value="20">20 años</option>
                      <option value="25">25 años</option>
                      <option value="30">30 años</option>
                      <option value="35">35 años</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Financiamiento
                    </label>
                    <select
                      value={bankFinancingPct}
                      onChange={(e) => setBankFinancingPct(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      <option value="80">80% (Pie 20%)</option>
                      <option value="85">85% (Pie 15%)</option>
                      <option value="90">90% (Pie 10%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Carga máx. renta
                    </label>
                    <select
                      value={maxDividendRatioPct}
                      onChange={(e) => setMaxDividendRatioPct(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      <option value="25">25% (Banco estándar)</option>
                      <option value="30">30% (Flexible / Mutuaria)</option>
                      <option value="35">35% (Con co-deudor)</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Resumen de capacidad calculada */}
            {capacitySummary && financialProfile && (
              <div className="bg-slate-950/90 border border-emerald-500/30 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-5">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Precio máx. propiedad ({financialProfile.bankFinancingPct}% créd.)
                      </div>
                      <div className="text-base font-bold text-slate-100">
                        {capacitySummary.maxPropertyUfBase.toLocaleString("es-CL", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{" "}
                        UF
                      </div>
                    </div>
                    <div className="h-8 w-px bg-slate-800 hidden sm:block" />
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Crédito máximo
                      </div>
                      <div className="text-base font-bold text-sky-300">
                        {capacitySummary.maxLoanUf.toLocaleString("es-CL", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{" "}
                        UF
                      </div>
                    </div>
                    <div className="h-8 w-px bg-slate-800 hidden sm:block" />
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Dividendo máximo
                      </div>
                      <div className="text-base font-bold text-emerald-300">
                        ${capacitySummary.maxDividendClp.toLocaleString("es-CL")}
                        <span className="text-xs font-normal text-slate-400">
                          {" "}
                          ({capacitySummary.maxDividendUf.toLocaleString("es-CL")} UF)
                        </span>
                      </div>
                    </div>
                    <div className="h-8 w-px bg-slate-800 hidden sm:block" />
                    <div className="flex items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold">
                        🟢 {financialStats.fit} cómodo
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-semibold">
                        🟡 {financialStats.tight} ajustado
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOnlyQualified((v) => !v)}
                      className={`text-xs px-3 py-1.5 rounded-lg border transition cursor-pointer ${
                        onlyQualified
                          ? "bg-emerald-500 text-slate-950 border-emerald-400 font-semibold"
                          : "bg-slate-900 text-slate-200 border-slate-700 hover:border-slate-500"
                      }`}
                    >
                      {onlyQualified
                        ? "✓ Solo los que califican"
                        : "Ocultar los que no califican"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendToAssistant({
                          locationQuery:
                            selectedCommunes.length > 0
                              ? selectedCommunes.join(", ")
                              : "Santiago, Ñuñoa, La Florida",
                          maxUf:
                            maxUf ||
                            (capacitySummary.maxPropertyUfBase > 0
                              ? String(Math.round(capacitySummary.maxPropertyUfBase))
                              : undefined),
                          deliveryType,
                          clientNotes: buildFinancialNotes(),
                        })
                      }
                      className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-medium cursor-pointer transition"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Evaluar Top 2 en Mapa IA
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Cálculo referencial (sistema francés sin seguros ni gastos operacionales, alineado al simulador de iProppi).
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Barra de filtros */}
      <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 md:p-6 space-y-5 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-100">
            <Filter className="w-4 h-4 text-emerald-400" />
            <span>Buscador directo de catálogo ({catalog.total} proyectos)</span>
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                catalog.source === "iproppi_live"
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                  : "bg-amber-500/15 text-amber-300 border-amber-500/40"
              }`}
              title={
                catalog.syncedAt
                  ? `Última sincronización: ${new Date(catalog.syncedAt).toLocaleString("es-CL")}`
                  : undefined
              }
            >
              {catalog.source === "iproppi_live"
                ? "● Sincronizado con iProppi"
                : "Respaldo local"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadCatalog(true)}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 text-xs text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 px-3 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-50"
              title="Descarga el catálogo actualizado desde el portal de iProppi y refresca el respaldo local"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Sincronizando..." : "Sincronizar iProppi"}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpiar filtros
              </button>
            )}
          </div>
        </div>

        {/* Fila principal de filtros */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Buscar por nombre, inmobiliaria o beneficio
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Ej: Ingevec, BP 20%, AAGG, Mackenna..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-9 pr-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Valor mín. (UF)
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder={`Ej: ${catalog.minUf}`}
              value={minUf}
              onChange={(e) => setMinUf(e.target.value.replace(/\D/g, ""))}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Valor máx. (UF)
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder={`Ej: ${catalog.maxUf}`}
              value={maxUf}
              onChange={(e) => setMaxUf(e.target.value.replace(/\D/g, ""))}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Tipo de entrega
            </label>
            <select
              value={deliveryType}
              onChange={(e) => setDeliveryType(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">Todas</option>
              <option value="immediate">Entrega inmediata</option>
              <option value="long_term">Entrega futura</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Dormitorios base
            </label>
            <select
              value={bedrooms}
              onChange={(e) => setBedrooms(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">Todos</option>
              <option value="0">Studio (0D)</option>
              <option value="1">1 Dorm</option>
              <option value="2">2+ Dorm</option>
            </select>
          </div>
        </div>

        {/* Selector múltiple de comunas con contador */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-emerald-400" />
            Comunas (puedes seleccionar una o varias):
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCommunes([])}
              className={`text-xs px-3 py-1.5 rounded-full border transition cursor-pointer ${
                selectedCommunes.length === 0
                  ? "bg-emerald-500 text-slate-950 border-emerald-400 font-semibold"
                  : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-600"
              }`}
            >
              Todas ({catalog.total})
            </button>
            {catalog.communes.map((c) => {
              const active = selectedCommunes.includes(c.name);
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => toggleCommune(c.name)}
                  className={`text-xs px-3 py-1.5 rounded-full border transition cursor-pointer ${
                    active
                      ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-200 font-semibold"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {c.name}{" "}
                  <span className="text-slate-500 font-normal">({c.count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fila secundaria: Bono Pie, Año de entrega, AAGG, Superficie, Reserva, Inmobiliaria y Orden */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-800/80">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Bono Pie (BP)
            </label>
            <select
              value={minBonoPie}
              onChange={(e) => setMinBonoPie(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs sm:text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">Cualquiera</option>
              <option value="5">Desde 5%</option>
              <option value="10">Desde 10%</option>
              <option value="12">Desde 12%</option>
              <option value="15">Desde 15%</option>
              <option value="20">20% (Sin pie)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Año de entrega
            </label>
            <select
              value={deliveryYear}
              onChange={(e) => setDeliveryYear(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs sm:text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">Cualquier año</option>
              {(catalog.deliveryYears && catalog.deliveryYears.length > 0
                ? catalog.deliveryYears
                : ["immediate", "2027", "2028", "2029", "2030"]
              ).map((y) => (
                <option key={y} value={y}>
                  {y === "immediate" ? "Entrega inmediata" : `Año ${y}`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Arriendo Garantizado
            </label>
            <select
              value={minAagg}
              onChange={(e) => setMinAagg(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs sm:text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">Cualquiera</option>
              <option value="2">Con AAGG (≥ 2 años)</option>
              <option value="3">≥ 3 años</option>
              <option value="4">≥ 4 años</option>
              <option value="5">5 años</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Superficie útil mín.
            </label>
            <select
              value={minAreaM2}
              onChange={(e) => setMinAreaM2(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs sm:text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">Cualquiera</option>
              <option value="25">Desde 25 m²</option>
              <option value="30">Desde 30 m²</option>
              <option value="35">Desde 35 m²</option>
              <option value="45">Desde 45 m²</option>
              <option value="55">Desde 55 m²</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Reserva máx.
            </label>
            <select
              value={maxReservationClp}
              onChange={(e) => setMaxReservationClp(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs sm:text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">Cualquiera</option>
              <option value="50000">Hasta $50.000</option>
              <option value="100000">Hasta $100.000</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Inmobiliaria
            </label>
            <select
              value={developer}
              onChange={(e) => setDeveloper(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs sm:text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">Todas ({catalog.developers.length})</option>
              {catalog.developers.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name} ({d.count})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Fila terciaria: extras rápidos + orden */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/60">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlySinIvaOr2da((v) => !v)}
              className={`text-xs px-3 py-1.5 rounded-xl border transition cursor-pointer ${
                onlySinIvaOr2da
                  ? "bg-amber-500/20 border-amber-500/60 text-amber-200 font-semibold"
                  : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
              }`}
            >
              ✓ Sin IVA / 2da transf.
            </button>
            <button
              type="button"
              onClick={() => setOnlyWithPlanos((v) => !v)}
              className={`text-xs px-3 py-1.5 rounded-xl border transition cursor-pointer ${
                onlyWithPlanos
                  ? "bg-sky-500/20 border-sky-500/60 text-sky-200 font-semibold"
                  : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
              }`}
            >
              ✓ Con PDF / Planos
            </button>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-400">
              Ordenar por:
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs sm:text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              {financialProfile && (
                <option value="financial_fit">Mejor calce financiero</option>
              )}
              <option value="price_asc">Menor valor UF</option>
              <option value="price_desc">Mayor valor UF</option>
              <option value="uf_m2_asc">Mejor valor UF / m²</option>
              <option value="bp_desc">Mayor Bono Pie (%)</option>
              <option value="aagg_desc">Mayor AAGG (años)</option>
              <option value="area_desc">Mayor superficie (m²)</option>
              <option value="name_asc">Nombre (A–Z)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Contador de resultados + botón rápido para pasar filtros al Asistente IA */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <div>
          Mostrando{" "}
          <strong className="text-slate-100">{filteredProjects.length}</strong> de{" "}
          {catalog.total} proyectos publicados
        </div>
        {selectedCommunes.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onSendToAssistant({
                locationQuery: selectedCommunes.join(", "),
                maxUf:
                  maxUf ||
                  (capacitySummary?.maxPropertyUfBase
                    ? String(capacitySummary.maxPropertyUfBase)
                    : undefined),
                deliveryType,
                clientNotes: buildFinancialNotes(),
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-medium cursor-pointer transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Elegir Top 2 con IA en {selectedCommunes.join(", ")}
          </button>
        )}
      </div>

      {/* Grilla de resultados */}
      {filteredProjects.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm text-slate-300">
            No se encontraron proyectos con esa combinación de filtros.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1.5 text-xs bg-emerald-500 text-slate-950 font-semibold px-4 py-2 rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Mostrar todos los proyectos
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map((proj) => {
            const unitState = unitsByProject[proj.id];
            const evalFin = evaluationsByProject.get(proj.id);
            const tipologia =
              proj.bedrooms === 0
                ? "Studio"
                : `${proj.bedrooms}D / ${proj.bathrooms}B`;
            const isImmediate = proj.delivery_type === "immediate";

            const fitBadgeStyle =
              evalFin?.status === "fit"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                : evalFin?.status === "tight"
                ? "bg-amber-500/15 text-amber-200 border-amber-500/40"
                : "bg-red-500/15 text-red-300 border-red-500/40";

            return (
              <article
                key={proj.id}
                className={`bg-slate-900 border rounded-2xl overflow-hidden flex flex-col transition ${
                  evalFin?.status === "fit"
                    ? "border-emerald-500/40 hover:border-emerald-400/70"
                    : evalFin?.status === "tight"
                    ? "border-amber-500/30 hover:border-amber-400/60"
                    : "border-slate-800 hover:border-slate-700"
                }`}
              >
                <div className="relative">
                  {proj.image_url ? (
                    <img
                      src={proj.image_url}
                      alt={proj.name}
                      className="w-full h-40 object-cover"
                    />
                  ) : (
                    <div className="w-full h-40 bg-slate-800 flex items-center justify-center text-slate-500 text-xs">
                      Sin imagen
                    </div>
                  )}
                  <span
                    className={`absolute top-2.5 left-2.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border backdrop-blur-md bg-slate-950/80 ${
                      isImmediate
                        ? "text-emerald-300 border-emerald-500/40"
                        : "text-sky-300 border-sky-500/40"
                    }`}
                  >
                    {isImmediate
                      ? "Entrega inmediata"
                      : proj.expected_delivery_date
                      ? `Entrega ${proj.expected_delivery_date.slice(0, 7)}`
                      : "Entrega futura"}
                  </span>
                  <span className="absolute top-2.5 right-2.5 text-[11px] font-medium bg-slate-950/80 text-slate-100 px-2.5 py-0.5 rounded-full backdrop-blur-md">
                    {proj.location}
                  </span>
                </div>

                <div className="p-4 space-y-3 flex-1 flex flex-col">
                  <div>
                    <h3 className="font-semibold text-base text-slate-100">
                      {proj.name}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {proj.developer_name} · {proj.location}
                    </p>
                  </div>

                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-base font-bold text-emerald-300">
                        Desde {proj.effective_price_uf.toLocaleString("es-CL")} UF
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {tipologia} · {proj.usable_area_m2} m²
                      </span>
                    </div>
                    {proj.stage_label && (
                      <div className="text-xs text-emerald-400/90 font-medium">
                        {proj.stage_label}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {proj.bono_pie_pct ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          BP {proj.bono_pie_pct}%
                        </span>
                      ) : null}
                      {proj.aagg_years ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30">
                          AAGG {proj.aagg_years} años
                        </span>
                      ) : null}
                      {getUfPerM2(proj) < 9999 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-900 text-slate-300 border border-slate-800">
                          {getUfPerM2(proj).toFixed(1)} UF/m²
                        </span>
                      )}
                      {proj.reservation_clp > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-900 text-slate-300 border border-slate-800">
                          Reserva ${proj.reservation_clp.toLocaleString("es-CL")}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Evaluación financiera para el perfil ingresado */}
                  {evalFin && (
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${fitBadgeStyle}`}
                        >
                          {evalFin.status === "fit"
                            ? "🟢 Califica cómodo"
                            : evalFin.status === "tight"
                            ? "🟡 Califica ajustado"
                            : "🔴 Fuera de alcance"}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-300">
                          Calce {evalFin.score}/100
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="bg-slate-900/90 rounded-lg p-2">
                          <div className="text-[10px] text-slate-400">
                            Dividendo est.
                          </div>
                          <div className="font-bold text-slate-100">
                            ${evalFin.estimatedDividendClp.toLocaleString("es-CL")}/m
                          </div>
                          <div
                            className={`text-[10px] ${
                              evalFin.dividendOk
                                ? "text-emerald-400"
                                : evalFin.dividendTight
                                ? "text-amber-300"
                                : "text-red-300"
                            }`}
                          >
                            Carga total: {evalFin.totalLoadRatioPct}%
                          </div>
                        </div>

                        <div className="bg-slate-900/90 rounded-lg p-2">
                          <div className="text-[10px] text-slate-400">
                            Pie real ({evalFin.clientPiePct}%)
                          </div>
                          <div className="font-bold text-slate-100">
                            {evalFin.clientPieClp === 0
                              ? "$0 (BP 100%)"
                              : `$${(evalFin.clientPieClp / 1_000_000).toFixed(1)}M`}
                          </div>
                          <div
                            className={`text-[10px] truncate ${
                              evalFin.pieOk
                                ? "text-emerald-400"
                                : evalFin.pieTight
                                ? "text-amber-300"
                                : "text-red-300"
                            }`}
                          >
                            {evalFin.clientPieClp === 0
                              ? "Cubierto por BP"
                              : evalFin.monthsToDelivery > 0 &&
                                evalFin.monthlyPieInstallmentClp > 0
                              ? `${evalFin.monthsToDelivery}c × $${Math.round(
                                  evalFin.monthlyPieInstallmentClp / 1000
                                )}k`
                              : evalFin.pieOk
                              ? "Cubierto hoy"
                              : `Falta $${(evalFin.pieGapClp / 1_000_000).toFixed(1)}M`}
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-300 leading-snug">
                        {evalFin.summaryText}
                      </p>
                    </div>
                  )}

                  {/* Botón stock en vivo bajo demanda */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleLiveUnits(proj.id)}
                      className="w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-600 text-xs font-medium text-slate-200 transition cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                        {unitState?.data
                          ? `Stock en vivo: ${unitState.data.available_count} disponibles`
                          : "Consultar stock en vivo"}
                      </span>
                      {unitState?.loading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                      ) : unitState?.open ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>

                    {unitState?.open && !unitState.loading && (
                      <div className="mt-2 bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-2">
                        {unitState.error ? (
                          <div className="text-[11px] text-red-300">
                            {unitState.error}
                          </div>
                        ) : unitState.data ? (
                          <>
                            <div className="flex flex-wrap gap-1">
                              {unitState.data.typologies.map((t) => (
                                <span
                                  key={t.label}
                                  className="text-[10px] bg-slate-900 border border-slate-800 text-slate-300 px-2 py-0.5 rounded"
                                >
                                  <strong className="text-slate-100">{t.label}</strong>:{" "}
                                  {t.count} · desde{" "}
                                  {Math.round(t.min_uf).toLocaleString("es-CL")} UF
                                </span>
                              ))}
                            </div>
                            {unitState.data.matching_units.length > 0 ? (
                              <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                                {unitState.data.matching_units.slice(0, 12).map((u) => (
                                  <div
                                    key={u.id}
                                    className="flex items-center justify-between gap-2 text-[11px] bg-slate-900/90 rounded-lg px-2 py-1"
                                  >
                                    <div className="min-w-0 truncate">
                                      <strong className="text-slate-100">
                                        {u.code}
                                      </strong>
                                      {u.floor !== null && (
                                        <span className="text-slate-400">
                                          {" "}
                                          · P{u.floor}
                                        </span>
                                      )}
                                      <span className="text-slate-400">
                                        {" "}
                                        ·{" "}
                                        {u.bedrooms === 0
                                          ? "Studio"
                                          : `${u.bedrooms}D/${u.bathrooms}B`}{" "}
                                        · {u.orientation}
                                      </span>
                                    </div>
                                    <span className="font-semibold text-emerald-300 shrink-0">
                                      {u.price_uf.toLocaleString("es-CL")} UF
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-amber-300">
                                Sin unidades disponibles con el filtro UF/dormitorios actual ({unitState.data.available_count} totales).
                              </div>
                            )}
                          </>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Acciones y documentos */}
                  <div className="mt-auto pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        onSendToAssistant({
                          locationQuery: proj.location,
                          maxUf: String(Math.ceil(proj.effective_price_uf / 100) * 100),
                          deliveryType:
                            proj.delivery_type === "immediate" ? "immediate" : "all",
                          clientNotes: buildFinancialNotes(),
                        })
                      }
                      className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Ver en mapa IA
                    </button>

                    {proj.google_maps_url && (
                      <a
                        href={proj.google_maps_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                      >
                        Maps <ExternalLink className="w-3 h-3" />
                      </a>
                    )}

                    {proj.presentation?.view_url && (
                      <a
                        href={proj.presentation.view_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-white ml-auto"
                      >
                        <FileText className="w-3 h-3" /> PDF
                      </a>
                    )}
                  </div>

                  {proj.extra_files && proj.extra_files.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {proj.extra_files.slice(0, 3).map((f) =>
                        f.view_url ? (
                          <a
                            key={f.id}
                            href={f.view_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 px-2 py-0.5 rounded-md transition"
                          >
                            📎 {f.title || f.file_name || "Documento"}
                          </a>
                        ) : null
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
