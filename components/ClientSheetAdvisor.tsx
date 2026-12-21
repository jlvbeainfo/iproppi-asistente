"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  User,
  Users,
  Briefcase,
  CreditCard,
  Home as HomeIcon,
  StickyNote,
  Sparkles,
  Save,
  Plus,
  Trash2,
  Check,
  Copy,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  FileText,
  ExternalLink,
  FolderOpen,
  Award,
  TrendingUp,
  Compass,
  Clock,
  ShieldAlert,
  ChevronRight,
  Wand2,
  ImagePlus,
  X,
} from "lucide-react";
import {
  computeCapacitiesForProfile,
  createEmptyClientProfile,
  DEBT_TYPE_LABELS,
  type AdvisorPickDetail,
  type ClientAdvisorResponse,
  type ClientDebtItem,
  type ClientProfile,
  type CommercialBenefitPref,
  type CreditHistoryStatus,
  type DebtType,
  type DeliveryPreference,
  type EmploymentType,
  type EnvironmentPriority,
  type FloorPreference,
  type MaritalStatus,
  type OrientationPreference,
  type PreApprovalStatus,
  type PurchasePurpose,
  type RequirementLevel,
} from "@/lib/client-profile";
import { DEFAULT_FINANCIAL_PARAMS } from "@/lib/financial-evaluator";
import NumericInput from "./NumericInput";

interface ClientSheetAdvisorProps {
  ufValueClp?: number;
  onAnalysisComplete?: () => void;
  onSendToMap?: (params: {
    locationQuery: string;
    maxUf?: string;
    deliveryType?: string;
    clientNotes?: string;
  }) => void;
}

const TYPOLOGY_OPTIONS = [
  { value: "0", label: "Studio" },
  { value: "1", label: "1 Dormitorio" },
  { value: "2", label: "2 Dormitorios" },
  { value: "3+", label: "3+ Dormitorios" },
];

const ENV_PRIORITY_OPTIONS: Array<{
  value: EnvironmentPriority;
  label: string;
  emoji: string;
}> = [
  { value: "metro", label: "Metro / Conectividad", emoji: "🚇" },
  { value: "supermercado", label: "Supermercados", emoji: "🛒" },
  { value: "salud", label: "Hospitales / Clínicas", emoji: "🏥" },
  { value: "parque", label: "Parques / Áreas verdes", emoji: "🌳" },
  { value: "educacion", label: "Universidades / Colegios", emoji: "🎓" },
  { value: "comercio", label: "Comercio / Mall", emoji: "🛍️" },
];

function formatClp(val: number): string {
  return `$${Math.round(val).toLocaleString("es-CL")}`;
}

function formatUf(val: number): string {
  return `${val.toLocaleString("es-CL", {
    minimumFractionDigits: val % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  })} UF`;
}

function fitBadgeClass(status: string): string {
  if (status === "fit") {
    return "bg-emerald-500/15 text-emerald-300 border-emerald-500/40";
  }
  if (status === "tight") {
    return "bg-amber-500/15 text-amber-300 border-amber-500/40";
  }
  return "bg-rose-500/15 text-rose-300 border-rose-500/40";
}

function fitLabel(status: string): string {
  if (status === "fit") return "Calza bien";
  if (status === "tight") return "Calce ajustado";
  return "Supera capacidad actual";
}

export default function ClientSheetAdvisor({
  ufValueClp,
  onAnalysisComplete,
  onSendToMap,
}: ClientSheetAdvisorProps) {
  const effectiveUf =
    ufValueClp && ufValueClp > 10_000
      ? ufValueClp
      : DEFAULT_FINANCIAL_PARAMS.ufValueClp;

  const [profile, setProfile] = useState<ClientProfile>(() =>
    createEmptyClientProfile()
  );
  const [savedClients, setSavedClients] = useState<ClientProfile[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState("");
  const [availableCommunes, setAvailableCommunes] = useState<string[]>([]);

  const [newLogText, setNewLogText] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState("");
  const [result, setResult] = useState<ClientAdvisorResponse | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);

  // Estado del importador de leads con IA (texto o captura)
  const [importOpen, setImportOpen] = useState(false);
  const [importTarget, setImportTarget] = useState<"new" | "merge">("new");
  const [importText, setImportText] = useState("");
  const [importImageDataUrl, setImportImageDataUrl] = useState<string | null>(
    null
  );
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [importSummary, setImportSummary] = useState("");

  const resultRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Cargar fichas guardadas y comunas del catálogo
  useEffect(() => {
    fetch("/api/clients")
      .then((r) =>
        r.ok ? (r.json() as Promise<{ clients?: ClientProfile[] }>) : null
      )
      .then((json) => {
        if (json?.clients) setSavedClients(json.clients);
      })
      .catch(() => {})
      .finally(() => setLoadingClients(false));

    fetch("/api/projects")
      .then((r) =>
        r.ok
          ? (r.json() as Promise<{ projects?: Array<{ location?: string }> }>)
          : null
      )
      .then((json) => {
        if (json?.projects) {
          const unique = Array.from(
            new Set(
              json.projects
                .map((p) => (p.location || "").trim())
                .filter(Boolean)
            )
          ).sort((a, b) => a.localeCompare(b, "es"));
          setAvailableCommunes(unique);
        }
      })
      .catch(() => {});
  }, []);

  const capacities = useMemo(
    () => computeCapacitiesForProfile(profile, effectiveUf),
    [profile, effectiveUf]
  );

  function updateField<K extends keyof ClientProfile>(
    key: K,
    value: ClientProfile[K]
  ) {
    setProfile((prev) => ({ ...prev, [key]: value }));
  }

  function toggleCommune(commune: string) {
    setProfile((prev) => {
      const exists = prev.preferredCommunes.includes(commune);
      return {
        ...prev,
        preferredCommunes: exists
          ? prev.preferredCommunes.filter((c) => c !== commune)
          : [...prev.preferredCommunes, commune],
      };
    });
  }

  function toggleTypology(val: string) {
    setProfile((prev) => {
      const exists = prev.preferredTypologies.includes(val);
      return {
        ...prev,
        preferredTypologies: exists
          ? prev.preferredTypologies.filter((t) => t !== val)
          : [...prev.preferredTypologies, val],
      };
    });
  }

  function toggleEnvPriority(val: EnvironmentPriority) {
    setProfile((prev) => {
      const exists = prev.environmentPriorities.includes(val);
      return {
        ...prev,
        environmentPriorities: exists
          ? prev.environmentPriorities.filter((e) => e !== val)
          : [...prev.environmentPriorities, val],
      };
    });
  }

  function addDebtRow() {
    const newDebt: ClientDebtItem = {
      id: `debt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: "consumo",
      institution: "",
      monthlyPaymentClp: 0,
      remainingBalanceClp: null,
      remainingMonths: null,
      canPrepay: false,
      notes: "",
    };
    setProfile((prev) => ({ ...prev, debts: [...prev.debts, newDebt] }));
  }

  function updateDebtRow(id: string, patch: Partial<ClientDebtItem>) {
    setProfile((prev) => ({
      ...prev,
      debts: prev.debts.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  }

  function removeDebtRow(id: string) {
    setProfile((prev) => ({
      ...prev,
      debts: prev.debts.filter((d) => d.id !== id),
    }));
  }

  function addMeetingLog() {
    const clean = newLogText.trim();
    if (!clean) return;
    setProfile((prev) => ({
      ...prev,
      meetingLogs: [
        {
          id: `log-${Date.now()}`,
          createdAt: new Date().toISOString(),
          text: clean,
        },
        ...prev.meetingLogs,
      ],
    }));
    setNewLogText("");
  }

  function removeMeetingLog(id: string) {
    setProfile((prev) => ({
      ...prev,
      meetingLogs: prev.meetingLogs.filter((l) => l.id !== id),
    }));
  }

  async function handleSaveProfile(silent = false): Promise<ClientProfile | null> {
    if (!profile.fullName.trim()) {
      if (!silent) {
        setSaveNotice("Ingresa el nombre del cliente para guardar la ficha.");
        setTimeout(() => setSaveNotice(""), 3500);
      }
      return null;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile }),
      });
      const json = (await res.json()) as {
        profile?: ClientProfile;
        clients?: ClientProfile[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Error guardando ficha");
      if (json.profile) setProfile(json.profile);
      if (json.clients) setSavedClients(json.clients);
      if (!silent) {
        setSaveNotice("Ficha guardada en Cloudflare KV.");
        setTimeout(() => setSaveNotice(""), 3000);
      }
      return json.profile || null;
    } catch (err) {
      if (!silent) {
        setSaveNotice(
          err instanceof Error ? err.message : "No se pudo guardar la ficha."
        );
        setTimeout(() => setSaveNotice(""), 4000);
      }
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProfile(id: string) {
    if (!id) return;
    try {
      const res = await fetch(`/api/clients?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { clients?: ClientProfile[] };
      if (res.ok && json.clients) {
        setSavedClients(json.clients);
        if (profile.id === id) {
          setProfile(createEmptyClientProfile());
          setResult(null);
        }
      }
    } catch {
      // Silencioso
    }
  }

  function handleSelectSavedClient(c: ClientProfile) {
    setProfile({
      ...createEmptyClientProfile(),
      ...c,
      debts: Array.isArray(c.debts) ? c.debts : [],
      preferredCommunes: Array.isArray(c.preferredCommunes)
        ? c.preferredCommunes
        : [],
      preferredTypologies: Array.isArray(c.preferredTypologies)
        ? c.preferredTypologies
        : [],
      environmentPriorities: Array.isArray(c.environmentPriorities)
        ? c.environmentPriorities
        : [],
      meetingLogs: Array.isArray(c.meetingLogs) ? c.meetingLogs : [],
    });
    setResult(null);
    setAnalysisError("");
  }

  function handleNewClient() {
    setProfile(createEmptyClientProfile());
    setResult(null);
    setAnalysisError("");
  }

  function compressImageToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
      reader.onload = () => {
        const rawUrl = String(reader.result || "");
        const img = new Image();
        img.onerror = () => resolve(rawUrl);
        img.onload = () => {
          const maxDim = 1600;
          let { width, height } = img;
          if (width <= maxDim && height <= maxDim && rawUrl.length < 1_500_000) {
            resolve(rawUrl);
            return;
          }
          if (width > height && width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.88));
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleImageFileSelected(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setImportError("Selecciona un archivo de imagen válido (PNG, JPG o WebP).");
      return;
    }
    setImportError("");
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setImportImageDataUrl(dataUrl);
    } catch {
      setImportError("No se pudo procesar la captura seleccionada.");
    }
  }

  function handleImportPaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleImageFileSelected(file);
          return;
        }
      }
    }
  }

  async function handleExtractLeadWithAi() {
    if (!importText.trim() && !importImageDataUrl) {
      setImportError(
        "Pega el texto del lead (desde GoHighLevel, WhatsApp o correo) o pega/sube una captura de pantalla."
      );
      return;
    }

    setImporting(true);
    setImportError("");
    setImportSummary("");

    try {
      const res = await fetch("/api/clients/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          rawText: importText,
          imageDataUrl: importImageDataUrl || undefined,
        }),
      });
      const json = (await res.json()) as {
        extracted?: Partial<ClientProfile>;
        detectedFields?: string[];
        mode?: string;
        modelUsed?: string;
        notice?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "No se pudieron extraer los datos.");
      }

      const ext = json.extracted || {};
      const now = new Date().toISOString();

      setProfile((prev) => {
        const base =
          importTarget === "new" ? createEmptyClientProfile() : { ...prev };

        const mergedCommunes = Array.from(
          new Set([
            ...(importTarget === "merge" ? base.preferredCommunes : []),
            ...(ext.preferredCommunes || []),
          ])
        );
        const mergedTypologies = Array.from(
          new Set([
            ...(importTarget === "merge" ? base.preferredTypologies : []),
            ...(ext.preferredTypologies || []),
          ])
        );
        const mergedDebts =
          importTarget === "merge"
            ? [...base.debts, ...(ext.debts || [])]
            : ext.debts || [];
        const mergedNotes =
          importTarget === "merge" && base.freeNotes && ext.freeNotes
            ? `${base.freeNotes}\n\n[Importado con IA · ${now.slice(0, 10)}]\n${ext.freeNotes}`
            : ext.freeNotes ?? base.freeNotes;

        return {
          ...base,
          ...ext,
          source: "ai_import",
          preferredCommunes: mergedCommunes,
          preferredTypologies: mergedTypologies,
          debts: mergedDebts,
          freeNotes: mergedNotes,
          meetingLogs: [
            {
              id: `import-${Date.now()}`,
              createdAt: now,
              text: `✨ Ficha ${
                importTarget === "new" ? "creada" : "enriquecida"
              } con IA${
                json.detectedFields?.length
                  ? `: ${json.detectedFields.slice(0, 6).join(", ")}`
                  : ""
              }`,
            },
            ...base.meetingLogs,
          ],
        };
      });

      if (importTarget === "new") {
        setResult(null);
      }

      const fieldsText =
        json.detectedFields && json.detectedFields.length > 0
          ? json.detectedFields.join(" · ")
          : "Revisa los campos de la ficha abajo";
      setImportSummary(
        `${
          json.mode === "gemini"
            ? `Datos extraídos con Gemini (${json.modelUsed || "IA"})`
            : "Extracción básica aplicada"
        }: ${fieldsText}${json.notice ? ` — ${json.notice}` : ""}`
      );
      setImportText("");
      setImportImageDataUrl(null);
      setImportOpen(false);
      onAnalysisComplete?.();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Error extrayendo datos del lead."
      );
    } finally {
      setImporting(false);
    }
  }

  async function handleAnalyzeWithGemini() {
    setAnalyzing(true);
    setAnalysisError("");
    setResult(null);

    // Si tiene nombre, guardar automáticamente antes de analizar
    if (profile.fullName.trim()) {
      await handleSaveProfile(true);
    }

    try {
      const res = await fetch("/api/client-advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          profile,
          ufValueClp: effectiveUf,
        }),
      });
      const json = (await res.json()) as ClientAdvisorResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "Error al analizar la ficha del cliente.");
      }
      setResult(json);
      onAnalysisComplete?.();
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : "Error inesperado en el análisis."
      );
    } finally {
      setAnalyzing(false);
    }
  }

  function copyWhatsApp() {
    if (!result?.mensaje_whatsapp) return;
    navigator.clipboard.writeText(result.mensaje_whatsapp);
    setCopiedWa(true);
    setTimeout(() => setCopiedWa(false), 2000);
  }

  function sendPickToMap(pick: AdvisorPickDetail) {
    if (!onSendToMap) return;
    const summaryNotes = [
      profile.fullName ? `Cliente: ${profile.fullName}` : "",
      `Objetivo: ${profile.purchasePurpose}`,
      pick.recommended_unit
        ? `Unidad foco: ${pick.project_name} Depto ${pick.recommended_unit.code} (${pick.recommended_unit.typology}, ${pick.recommended_unit.price_uf} UF)`
        : `Proyecto foco: ${pick.project_name}`,
      profile.freeNotes ? `Notas: ${profile.freeNotes.slice(0, 220)}` : "",
    ]
      .filter(Boolean)
      .join(" | ");

    onSendToMap({
      locationQuery: pick.location,
      maxUf: String(
        Math.ceil(
          (pick.recommended_unit?.price_uf ?? pick.effective_price_uf) + 300
        )
      ),
      deliveryType:
        pick.delivery_type === "immediate" ? "immediate" : "long_term",
      clientNotes: summaryNotes,
    });
  }

  return (
    <div className="space-y-6">
      {/* Barra superior de gestión de Fichas Guardadas */}
      <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Ficha Integral del Cliente + Análisis Gemini IA
              </h2>
              <p className="text-xs text-slate-400">
                Registra perfil familiar, deudas detalladas, ahorro, preferencias y notas de reuniones. Gemini cruza todo con el stock real de iProppi para recomendarte el departamento exacto.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setImportOpen((v) => !v);
                setImportError("");
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                importOpen
                  ? "bg-violet-500 text-slate-950 border-violet-400"
                  : "bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border-violet-500/40"
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Importar Lead con IA (Texto / Captura)
            </button>
            <button
              type="button"
              onClick={handleNewClient}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nueva ficha
            </button>
            <button
              type="button"
              onClick={() => handleSaveProfile(false)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 text-xs font-semibold border border-sky-500/40 transition cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? "Guardando..." : "Guardar ficha"}
            </button>
          </div>
        </div>

        {/* Panel Importador con IA (Texto copiado o Captura de pantalla Ctrl+V) */}
        {importOpen && (
          <div
            onPaste={handleImportPaste}
            className="rounded-2xl bg-violet-950/25 border border-violet-500/40 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-violet-200 font-semibold text-sm">
                <Wand2 className="w-4 h-4 text-violet-400" />
                Importar Lead desde GoHighLevel, WhatsApp o Correo con Gemini IA
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setImportTarget("new")}
                    className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                      importTarget === "new"
                        ? "bg-violet-500 text-slate-950 font-semibold"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Crear ficha nueva
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportTarget("merge")}
                    className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                      importTarget === "merge"
                        ? "bg-violet-500 text-slate-950 font-semibold"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Completar ficha actual
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  title="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-300">
              Copia el texto del lead en GoHighLevel o WhatsApp y pégalo abajo,{" "}
              <strong className="text-violet-200">
                o pega directamente una captura de pantalla (Win+Shift+S → Ctrl+V)
              </strong>
              . Gemini leerá todos los datos y rellenará automáticamente la ficha.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-8">
                <textarea
                  rows={4}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Pega aquí el texto copiado de GoHighLevel, un chat de WhatsApp o presiona Ctrl+V para pegar una captura de pantalla..."
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 outline-none resize-y"
                />
              </div>

              <div className="md:col-span-4 flex flex-col justify-between gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    void handleImageFileSelected(e.target.files?.[0] || null)
                  }
                />

                {importImageDataUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-violet-400/50 bg-slate-950 h-24 flex items-center justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={importImageDataUrl}
                      alt="Captura del lead"
                      className="max-h-24 w-auto object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setImportImageDataUrl(null);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                      className="absolute top-1 right-1 p-1 rounded-full bg-slate-950/90 text-slate-200 hover:text-rose-400 cursor-pointer"
                      title="Quitar captura"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-24 rounded-xl border border-dashed border-violet-500/40 bg-slate-950/60 hover:bg-slate-950 flex flex-col items-center justify-center gap-1.5 text-xs text-violet-200 transition cursor-pointer px-3 text-center"
                  >
                    <ImagePlus className="w-5 h-5 text-violet-400" />
                    <span>Subir captura o pegar con Ctrl+V</span>
                  </button>
                )}
              </div>
            </div>

            {importError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                {importError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleExtractLeadWithAi}
                disabled={importing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 text-slate-950 font-bold text-xs transition cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {importing
                  ? "Leyendo datos con Gemini..."
                  : "Extraer datos y rellenar ficha"}
              </button>
            </div>
          </div>
        )}

        {importSummary && (
          <div className="text-xs text-violet-200 bg-violet-500/15 border border-violet-500/40 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2">
            <span>
              <strong>✨ {importSummary}</strong> — Revisa los campos abajo y haz clic en{" "}
              <em>Guardar ficha</em> cuando quieras conservarla.
            </span>
            <button
              type="button"
              onClick={() => setImportSummary("")}
              className="text-violet-300 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {saveNotice && (
          <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
            {saveNotice}
          </div>
        )}

        {/* Lista de fichas guardadas */}
        <div className="space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Clientes guardados ({savedClients.length})
          </div>
          {loadingClients ? (
            <div className="text-xs text-slate-500">Cargando fichas...</div>
          ) : savedClients.length === 0 ? (
            <div className="text-xs text-slate-500">
              Aún no hay fichas guardadas. Completa el nombre (o usa{" "}
              <span className="text-violet-300">Importar Lead con IA</span>) y haz clic en{" "}
              <span className="text-slate-300">Guardar ficha</span> para conservar el historial de cada cliente en Cloudflare KV.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {savedClients.map((c) => {
                const isActive = profile.id === c.id;
                return (
                  <div
                    key={c.id}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition ${
                      isActive
                        ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-200"
                        : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSavedClient(c)}
                      className="flex items-center gap-1.5 cursor-pointer text-left"
                    >
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-medium">{c.fullName}</span>
                      {c.monthlyIncomeClp > 0 && (
                        <span className="text-[10px] text-slate-400">
                          · {formatClp(c.monthlyIncomeClp)}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProfile(c.id)}
                      title="Eliminar ficha"
                      className="ml-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Resumen financiero en vivo */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 pt-2 border-t border-slate-800/80">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">Renta combinada</div>
            <div className="text-sm font-bold text-white mt-0.5">
              {formatClp(capacities.debtSummary.combinedIncomeClp)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">
              Deudas vigentes ({capacities.debtSummary.debtToIncomePct}%)
            </div>
            <div className="text-sm font-bold text-amber-300 mt-0.5">
              {formatClp(capacities.debtSummary.totalMonthlyDebtClp)}/mes
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">Dividendo máx. hoy</div>
            <div className="text-sm font-bold text-sky-300 mt-0.5">
              {formatClp(capacities.now.maxDividendClp)}
            </div>
            <div className="text-[10px] text-slate-500">
              {capacities.now.maxDividendUf} UF/mes
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">Crédito máx. hoy</div>
            <div className="text-sm font-bold text-emerald-300 mt-0.5">
              {formatUf(capacities.now.maxLoanUf)}
            </div>
            <div className="text-[10px] text-slate-500">
              {profile.termYears}a · {profile.annualRatePct}%
            </div>
          </div>
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 col-span-2 md:col-span-1">
            <div className="text-[11px] text-emerald-300/90">
              Propiedad máx. hoy
            </div>
            <div className="text-sm font-extrabold text-emerald-300 mt-0.5">
              {formatUf(capacities.now.maxPropertyUfBase)}
            </div>
            {capacities.at24Months &&
              capacities.at24Months.maxPropertyUfBase >
                capacities.now.maxPropertyUfBase && (
                <div className="text-[10px] text-emerald-200 mt-0.5">
                  En 24m (sin deudas cortas):{" "}
                  <strong>{formatUf(capacities.at24Months.maxPropertyUfBase)}</strong>
                </div>
              )}
          </div>
        </div>
      </section>

      {/* FORMULARIO COMPLETO DE LA FICHA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Datos Personales y Grupo Familiar */}
        <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
            <Users className="w-4 h-4" />
            1. Datos Personales, Familia y Estilo de Vida
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-400 mb-1">
                Nombre completo del cliente *
              </label>
              <input
                type="text"
                value={profile.fullName}
                onChange={(e) => updateField("fullName", e.target.value)}
                placeholder="Ej: Rodrigo Morales Silva"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Teléfono / WhatsApp
              </label>
              <input
                type="text"
                value={profile.phone}
                onChange={(e) => updateField("phone", e.target.value)}
                placeholder="+56 9 1234 5678"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Email (opcional)
              </label>
              <input
                type="email"
                value={profile.email}
                onChange={(e) => updateField("email", e.target.value)}
                placeholder="cliente@correo.cl"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                RUT (opcional)
              </label>
              <input
                type="text"
                value={profile.rut}
                onChange={(e) => updateField("rut", e.target.value)}
                placeholder="15.234.567-8"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Edad</label>
                <NumericInput
                  min={18}
                  max={90}
                  value={profile.age}
                  onValueChange={(v) => updateField("age", v)}
                  placeholder="Ej: 35"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Estado civil
                </label>
                <select
                  value={profile.maritalStatus}
                  onChange={(e) =>
                    updateField("maritalStatus", e.target.value as MaritalStatus)
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                >
                  <option value="soltero">Soltero/a</option>
                  <option value="casado">Casado/a</option>
                  <option value="conviviente_civil">Conviviente civil</option>
                  <option value="divorciado">Divorciado/a</option>
                  <option value="viudo">Viudo/a</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Objetivo principal de compra
              </label>
              <select
                value={profile.purchasePurpose}
                onChange={(e) =>
                  updateField(
                    "purchasePurpose",
                    e.target.value as PurchasePurpose
                  )
                }
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              >
                <option value="inversion">Inversión (arriendo / plusvalía)</option>
                <option value="vivir">Vivir (primera vivienda)</option>
                <option value="mixto">Mixto (vivir un tiempo y arrendar)</option>
                <option value="segunda_vivienda">Segunda vivienda</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Movilidad habitual
              </label>
              <select
                value={profile.commuteMode}
                onChange={(e) =>
                  updateField(
                    "commuteMode",
                    e.target.value as ClientProfile["commuteMode"]
                  )
                }
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              >
                <option value="metro_transporte">Metro / Transporte público</option>
                <option value="auto">Auto propio</option>
                <option value="mixto">Mixto (Auto + Metro)</option>
                <option value="remoto">Teletrabajo / Remoto</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Adultos en hogar
                </label>
                <NumericInput
                  min={1}
                  max={10}
                  showEmptyWhenZero={false}
                  defaultOnBlur={1}
                  value={profile.adultsCount}
                  onValueChange={(v) => updateField("adultsCount", v ?? 0)}
                  placeholder="1"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Hijos / cargas
                </label>
                <NumericInput
                  min={0}
                  max={10}
                  showEmptyWhenZero
                  defaultOnBlur={0}
                  value={profile.childrenCount}
                  onValueChange={(v) => updateField("childrenCount", v ?? 0)}
                  placeholder="0"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Edades hijos / colegio / U
              </label>
              <input
                type="text"
                value={profile.childrenAges}
                onChange={(e) => updateField("childrenAges", e.target.value)}
                placeholder="Ej: 4 y 9 años (colegio en Ñuñoa)"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Zona de trabajo / estudio
              </label>
              <input
                type="text"
                value={profile.workOrStudyZone}
                onChange={(e) => updateField("workOrStudyZone", e.target.value)}
                placeholder="Ej: Providencia / Las Condes / Centro"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>

            <div className="flex flex-col justify-end gap-1.5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.hasPets}
                  onChange={(e) => updateField("hasPets", e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                />
                Tiene mascotas
              </label>
              {profile.hasPets && (
                <input
                  type="text"
                  value={profile.petsDetail}
                  onChange={(e) => updateField("petsDetail", e.target.value)}
                  placeholder="Ej: Perro mediano (necesita parque/terraza)"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-white focus:border-emerald-500 outline-none"
                />
              )}
            </div>
          </div>
        </section>

        {/* 2. Perfil Laboral, Ingresos, Ahorro y Crédito */}
        <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
          <div className="flex items-center gap-2 text-sky-400 font-semibold text-sm">
            <Briefcase className="w-4 h-4" />
            2. Perfil Laboral, Ingresos, Ahorro y Banco
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Situación laboral
              </label>
              <select
                value={profile.employmentType}
                onChange={(e) =>
                  updateField("employmentType", e.target.value as EmploymentType)
                }
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-sky-500 outline-none"
              >
                <option value="dependiente_indefinido">
                  Dependiente contrato indefinido
                </option>
                <option value="dependiente_plazo_fijo">
                  Dependiente plazo fijo
                </option>
                <option value="independiente">
                  Independiente / Boletas honorarios
                </option>
                <option value="empresario">Empresario / Socio</option>
                <option value="rentista_jubilado">Rentista / Jubilado</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Antigüedad laboral (meses)
              </label>
              <NumericInput
                min={0}
                value={profile.jobSeniorityMonths}
                onValueChange={(v) => updateField("jobSeniorityMonths", v)}
                placeholder="Ej: 24"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-sky-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Renta líquida mensual (CLP) *
              </label>
              <NumericInput
                min={0}
                showEmptyWhenZero
                defaultOnBlur={0}
                value={profile.monthlyIncomeClp}
                onValueChange={(v) => updateField("monthlyIncomeClp", v ?? 0)}
                placeholder="Ej: 2200000"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-sky-500 outline-none"
              />
            </div>

            <div className="flex flex-col justify-end gap-1.5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.coBorrowerEnabled}
                  onChange={(e) =>
                    updateField("coBorrowerEnabled", e.target.checked)
                  }
                  className="rounded border-slate-700 bg-slate-950 text-sky-500"
                />
                Complementa renta (codeudor)
              </label>
              {profile.coBorrowerEnabled && (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={profile.coBorrowerRelation}
                    onChange={(e) =>
                      updateField("coBorrowerRelation", e.target.value)
                    }
                    placeholder="Pareja / Padre"
                    className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-xs text-white"
                  />
                  <NumericInput
                    min={0}
                    showEmptyWhenZero
                    defaultOnBlur={0}
                    value={profile.coBorrowerIncomeClp}
                    onValueChange={(v) =>
                      updateField("coBorrowerIncomeClp", v ?? 0)
                    }
                    placeholder="Renta CLP"
                    className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Ahorro disponible hoy para pie/reserva (CLP)
              </label>
              <NumericInput
                min={0}
                showEmptyWhenZero
                defaultOnBlur={0}
                value={profile.initialSavingsClp}
                onValueChange={(v) => updateField("initialSavingsClp", v ?? 0)}
                placeholder="Ej: 5000000"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-sky-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Capacidad ahorro mensual p/ cuotas pie (CLP)
              </label>
              <NumericInput
                min={0}
                showEmptyWhenZero
                defaultOnBlur={0}
                value={profile.monthlySavingsClp}
                onValueChange={(v) => updateField("monthlySavingsClp", v ?? 0)}
                placeholder="Ej: 400000"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-sky-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Historial comercial / Dicom
              </label>
              <select
                value={profile.creditHistory}
                onChange={(e) =>
                  updateField(
                    "creditHistory",
                    e.target.value as CreditHistoryStatus
                  )
                }
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-sky-500 outline-none"
              >
                <option value="limpio">Limpio (sin morosidades)</option>
                <option value="regularizando">Regularizando morosidad</option>
                <option value="observaciones">Con observaciones / Dicom</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Propiedades actuales (para DFL-2 / inversión)
              </label>
              <NumericInput
                min={0}
                max={20}
                showEmptyWhenZero
                defaultOnBlur={0}
                value={profile.existingPropertiesCount}
                onValueChange={(v) =>
                  updateField("existingPropertiesCount", v ?? 0)
                }
                placeholder="0"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-sky-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Preaprobación bancaria
              </label>
              <select
                value={profile.preApprovalStatus}
                onChange={(e) =>
                  updateField(
                    "preApprovalStatus",
                    e.target.value as PreApprovalStatus
                  )
                }
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-sky-500 outline-none"
              >
                <option value="no_tiene">No tiene aún</option>
                <option value="en_tramite">En trámite</option>
                <option value="aprobada">Preaprobación lista</option>
              </select>
            </div>

            {profile.preApprovalStatus !== "no_tiene" ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Banco
                  </label>
                  <input
                    type="text"
                    value={profile.preApprovalBank}
                    onChange={(e) =>
                      updateField("preApprovalBank", e.target.value)
                    }
                    placeholder="B. Chile / Itaú"
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Monto UF
                  </label>
                  <NumericInput
                    min={0}
                    value={profile.preApprovalMaxUf}
                    onValueChange={(v) => updateField("preApprovalMaxUf", v)}
                    placeholder="Ej: 3500"
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Detalle historial / banco (opcional)
                </label>
                <input
                  type="text"
                  value={profile.creditHistoryNotes}
                  onChange={(e) =>
                    updateField("creditHistoryNotes", e.target.value)
                  }
                  placeholder="Ej: Cliente preferente Santander"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-sky-500 outline-none"
                />
              </div>
            )}
          </div>

          {/* Parámetros de simulación hipotecaria */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Plazo crédito
              </label>
              <select
                value={profile.termYears}
                onChange={(e) => updateField("termYears", Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5 text-xs text-white"
              >
                <option value={15}>15 años</option>
                <option value={20}>20 años</option>
                <option value={25}>25 años</option>
                <option value={30}>30 años</option>
                <option value={35}>35 años</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Tasa anual (%)
              </label>
              <NumericInput
                allowDecimal
                min={1}
                max={15}
                showEmptyWhenZero={false}
                defaultOnBlur={DEFAULT_FINANCIAL_PARAMS.annualRatePct}
                value={profile.annualRatePct}
                onValueChange={(v) =>
                  updateField(
                    "annualRatePct",
                    v ?? DEFAULT_FINANCIAL_PARAMS.annualRatePct
                  )
                }
                placeholder="4.6"
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Financiamiento
              </label>
              <select
                value={profile.bankFinancingPct}
                onChange={(e) =>
                  updateField("bankFinancingPct", Number(e.target.value))
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5 text-xs text-white"
              >
                <option value={80}>80% (Pie 20%)</option>
                <option value={85}>85% (Pie 15%)</option>
                <option value={90}>90% (Pie 10%)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Carga máx. renta
              </label>
              <select
                value={profile.maxDividendRatioPct}
                onChange={(e) =>
                  updateField("maxDividendRatioPct", Number(e.target.value))
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5 text-xs text-white"
              >
                <option value={25}>25% (estándar)</option>
                <option value={30}>30% (flexible)</option>
              </select>
            </div>
          </div>
        </section>
      </div>

      {/* 3. Detalle de Deudas Vigentes */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
              <CreditCard className="w-4 h-4" />
              3. Detalle de Deudas Vigentes (CMF / Consumo / Tarjetas / Auto / Hipotecarios)
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Indicar los <strong>meses restantes</strong> permite que Gemini detecte si una deuda termina antes de escriturar un proyecto en entrega futura.
            </p>
          </div>
          <button
            type="button"
            onClick={addDebtRow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold border border-amber-500/40 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Agregar deuda
          </button>
        </div>

        {profile.debts.length === 0 ? (
          <div className="rounded-xl bg-slate-950/60 border border-dashed border-slate-800 p-4 text-xs text-slate-400 text-center">
            Sin deudas registradas. Si el cliente tiene créditos de consumo, automotriz, tarjetas en cuotas, CAE u otro hipotecario, haz clic en <strong>+ Agregar deuda</strong>.
          </div>
        ) : (
          <div className="space-y-2.5">
            {profile.debts.map((debt) => (
              <div
                key={debt.id}
                className="grid grid-cols-1 md:grid-cols-12 gap-2.5 rounded-xl bg-slate-950/80 border border-slate-800 p-3 items-end"
              >
                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Tipo
                  </label>
                  <select
                    value={debt.type}
                    onChange={(e) =>
                      updateDebtRow(debt.id, {
                        type: e.target.value as DebtType,
                      })
                    }
                    className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white"
                  >
                    {(Object.keys(DEBT_TYPE_LABELS) as DebtType[]).map((k) => (
                      <option key={k} value={k}>
                        {DEBT_TYPE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Institución / Detalle
                  </label>
                  <input
                    type="text"
                    value={debt.institution}
                    onChange={(e) =>
                      updateDebtRow(debt.id, { institution: e.target.value })
                    }
                    placeholder="Ej: Falabella / Auto"
                    className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Cuota mensual (CLP)
                  </label>
                  <NumericInput
                    min={0}
                    showEmptyWhenZero
                    defaultOnBlur={0}
                    value={debt.monthlyPaymentClp}
                    onValueChange={(v) =>
                      updateDebtRow(debt.id, {
                        monthlyPaymentClp: v ?? 0,
                      })
                    }
                    placeholder="Ej: 250000"
                    className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Saldo aprox. (CLP)
                  </label>
                  <NumericInput
                    min={0}
                    value={debt.remainingBalanceClp ?? null}
                    onValueChange={(v) =>
                      updateDebtRow(debt.id, {
                        remainingBalanceClp: v,
                      })
                    }
                    placeholder="Opcional"
                    className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>

                <div className="md:col-span-1">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Meses rest.
                  </label>
                  <NumericInput
                    min={1}
                    max={360}
                    value={debt.remainingMonths ?? null}
                    onValueChange={(v) =>
                      updateDebtRow(debt.id, {
                        remainingMonths: v,
                      })
                    }
                    placeholder="Ej: 12"
                    className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white"
                  />
                </div>

                <div className="md:col-span-2 flex items-center gap-2 pb-1">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(debt.canPrepay)}
                      onChange={(e) =>
                        updateDebtRow(debt.id, { canPrepay: e.target.checked })
                      }
                      className="rounded border-slate-700 bg-slate-900 text-amber-500"
                    />
                    Prepagable
                  </label>
                </div>

                <div className="md:col-span-1 flex justify-end pb-1">
                  <button
                    type="button"
                    onClick={() => removeDebtRow(debt.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    title="Eliminar deuda"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}

            {capacities.debtSummary.shortTermMonthlyDebt24mClp > 0 && (
              <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2 flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  Oportunidad detectada: hay{" "}
                  <strong>
                    {formatClp(capacities.debtSummary.shortTermMonthlyDebt24mClp)}/mes
                  </strong>{" "}
                  en deudas que vencen dentro de 24 meses. En proyectos de entrega futura el cliente podrá acceder a un ticket mayor al momento de escriturar.
                </span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. Preferencias de Propiedad y Ubicación */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
        <div className="flex items-center gap-2 text-violet-400 font-semibold text-sm">
          <HomeIcon className="w-4 h-4" />
          4. Preferencias de Comunas, Propiedad y Entorno
        </div>

        {/* Multi-selector de comunas */}
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-400">
            Comunas de interés (puedes marcar varias; si no marcas ninguna, Gemini evaluará todo el catálogo)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {availableCommunes.map((commune) => {
              const selected = profile.preferredCommunes.includes(commune);
              return (
                <button
                  key={commune}
                  type="button"
                  onClick={() => toggleCommune(commune)}
                  className={`px-2.5 py-1 rounded-lg text-xs border transition cursor-pointer ${
                    selected
                      ? "bg-violet-500/25 border-violet-400 text-violet-200 font-semibold"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {commune}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">
              Otras zonas, barrios o estaciones de Metro específicas
            </label>
            <input
              type="text"
              value={profile.otherLocations}
              onChange={(e) => updateField("otherLocations", e.target.value)}
              placeholder="Ej: Cerca de Metro Irarrázaval, Parque Bustamante, Línea 3..."
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-violet-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Presupuesto objetivo máx. (UF)
            </label>
            <NumericInput
              min={0}
              value={profile.targetMaxUf}
              onValueChange={(v) => updateField("targetMaxUf", v)}
              placeholder="Auto (según capacidad)"
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-violet-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Superficie mínima útil (m²)
            </label>
            <NumericInput
              min={0}
              value={profile.minAreaM2}
              onValueChange={(v) => updateField("minAreaM2", v)}
              placeholder="Ej: 35"
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:border-violet-500 outline-none"
            />
          </div>
        </div>

        {/* Tipologías */}
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-400">
            Tipologías de departamento de interés
          </label>
          <div className="flex flex-wrap gap-2">
            {TYPOLOGY_OPTIONS.map((t) => {
              const active = profile.preferredTypologies.includes(t.value);
              return (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => toggleTypology(t.value)}
                  className={`px-3 py-1.5 rounded-xl text-xs border transition cursor-pointer ${
                    active
                      ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Entrega</label>
            <select
              value={profile.deliveryPreference}
              onChange={(e) =>
                updateField(
                  "deliveryPreference",
                  e.target.value as DeliveryPreference
                )
              }
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
            >
              <option value="all">Indiferente</option>
              <option value="immediate">Inmediata</option>
              <option value="long_term">Futura (en verde)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Año máx. entrega
            </label>
            <select
              value={profile.maxDeliveryYear ?? ""}
              onChange={(e) =>
                updateField(
                  "maxDeliveryYear",
                  e.target.value ? Number(e.target.value) : null
                )
              }
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
            >
              <option value="">Sin tope</option>
              <option value={2026}>Hasta 2026</option>
              <option value={2027}>Hasta 2027</option>
              <option value={2028}>Hasta 2028</option>
              <option value={2029}>Hasta 2029</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Estacionamiento
            </label>
            <select
              value={profile.parkingRequirement}
              onChange={(e) =>
                updateField(
                  "parkingRequirement",
                  e.target.value as RequirementLevel
                )
              }
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
            >
              <option value="no_requiere">No requiere</option>
              <option value="deseable">Deseable</option>
              <option value="obligatorio">Obligatorio</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Bodega</label>
            <select
              value={profile.storageRequirement}
              onChange={(e) =>
                updateField(
                  "storageRequirement",
                  e.target.value as RequirementLevel
                )
              }
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
            >
              <option value="no_requiere">No requiere</option>
              <option value="deseable">Deseable</option>
              <option value="obligatorio">Obligatoria</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Orientación
            </label>
            <select
              value={profile.orientationPreference}
              onChange={(e) =>
                updateField(
                  "orientationPreference",
                  e.target.value as OrientationPreference
                )
              }
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white"
            >
              <option value="indiferente">Indiferente</option>
              <option value="Norte">Norte</option>
              <option value="Nor-Oriente">Nor-Oriente</option>
              <option value="Nor-Poniente">Nor-Poniente</option>
              <option value="Oriente">Oriente</option>
              <option value="Poniente">Poniente</option>
              <option value="Sur">Sur</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Piso / Beneficio
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              <select
                value={profile.floorPreference}
                onChange={(e) =>
                  updateField(
                    "floorPreference",
                    e.target.value as FloorPreference
                  )
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2 py-1 text-[11px] text-white"
              >
                <option value="indiferente">Piso: Indiferente</option>
                <option value="bajos">Pisos bajos (1-5)</option>
                <option value="medios">Pisos medios (6-14)</option>
                <option value="altos">Pisos altos (15+)</option>
              </select>
              <select
                value={profile.commercialBenefitPref}
                onChange={(e) =>
                  updateField(
                    "commercialBenefitPref",
                    e.target.value as CommercialBenefitPref
                  )
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2 py-1 text-[11px] text-white"
              >
                <option value="indiferente">Beneficio: Indiferente</option>
                <option value="bono_pie">Priorizar Bono Pie</option>
                <option value="aagg">Priorizar Arriendo Gar.</option>
                <option value="ambos">Bono Pie + AAGG</option>
              </select>
            </div>
          </div>
        </div>

        {/* Prioridades del entorno */}
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-400">
            ¿Qué valora más en el entorno cercano?
          </label>
          <div className="flex flex-wrap gap-2">
            {ENV_PRIORITY_OPTIONS.map((opt) => {
              const active = profile.environmentPriorities.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleEnvPriority(opt.value)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border transition cursor-pointer ${
                    active
                      ? "bg-sky-500/20 border-sky-400 text-sky-200 font-semibold"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <span>{opt.emoji}</span>
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Notas libres + Bitácora de reuniones */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
        <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
          <StickyNote className="w-4 h-4" />
          5. Notas Libres del Corredor y Bitácora de Reuniones (Clave para Gemini)
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              Anota aquí cualquier detalle cualitativo, miedos, objeciones, planes de venta, herencia, prioridades personales, etc.
            </label>
            <textarea
              rows={6}
              value={profile.freeNotes}
              onChange={(e) => updateField("freeNotes", e.target.value)}
              placeholder="Ej: Quiere invertir pero le da temor quedar sin liquidez. Su crédito automotriz termina en 10 meses y planea recibir bono anual de $4M en marzo. Prefiere edificios tranquilos con buena conectividad a Línea 3 o 6. No le gustan pisos bajos por ruido..."
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 outline-none resize-y"
            />
          </div>

          <div className="space-y-2.5">
            <label className="block text-xs text-slate-400">
              Bitácora de conversaciones / seguimiento con fecha
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newLogText}
                onChange={(e) => setNewLogText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addMeetingLog();
                  }
                }}
                placeholder="Ej: 21/12 - Llamada inicial, interesada en Ñuñoa con bono pie..."
                className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white focus:border-emerald-500 outline-none"
              />
              <button
                type="button"
                onClick={addMeetingLog}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 cursor-pointer"
              >
                Agregar
              </button>
            </div>

            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {profile.meetingLogs.length === 0 ? (
                <div className="text-xs text-slate-500 italic py-2">
                  Sin entradas en la bitácora todavía.
                </div>
              ) : (
                profile.meetingLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-2 rounded-lg bg-slate-950/80 border border-slate-800/80 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="text-[10px] text-emerald-400 font-mono mr-2">
                        {log.createdAt.slice(0, 10)}
                      </span>
                      <span className="text-slate-200">{log.text}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeMeetingLog(log.id)}
                      className="text-slate-500 hover:text-rose-400 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Botón principal de análisis con Gemini */}
        <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            Al analizar, se evalúan todos los proyectos en vivo de iProppi, se consulta el <strong>stock real de unidades</strong> de los mejores candidatos y Gemini selecciona el departamento exacto.
          </div>
          <button
            type="button"
            onClick={handleAnalyzeWithGemini}
            disabled={analyzing}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm shadow-lg shadow-emerald-500/20 transition cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {analyzing
              ? "Analizando ficha, deudas y stock real con Gemini..."
              : "Analizar Ficha con Gemini y Recomendar Mejor Depto"}
          </button>
        </div>

        {analysisError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-200 px-4 py-3 text-sm">
            {analysisError}
          </div>
        )}
      </section>

      {/* RESULTADOS DEL ANÁLISIS DE GEMINI */}
      {result && (
        <div ref={resultRef} className="space-y-6">
          {/* Header del informe */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-900/90 border border-slate-800 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                {result.analysisMode === "gemini"
                  ? `Análisis Gemini IA (${result.modelUsed || "Gemini"})`
                  : "Motor Financiero Local"}
              </span>
              <span className="text-slate-400">
                {result.evaluatedProjectsCount} proyectos evaluados ·{" "}
                {result.inspectedUnitsProjectsCount} proyectos con stock real inspeccionado · UF{" "}
                {formatClp(result.ufValueClp)}
              </span>
            </div>
            {result.aiNotice && (
              <span className="text-xs text-amber-300">{result.aiNotice}</span>
            )}
          </div>

          {/* Diagnóstico integral del cliente */}
          <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center gap-2 text-white font-bold text-base">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
              Diagnóstico Estratégico del Cliente
            </div>

            <p className="text-sm text-slate-200 leading-relaxed">
              {result.diagnostico.resumen_perfil}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-xl bg-emerald-500/5 border border-emerald-500/25 p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  Fortalezas del perfil
                </div>
                <ul className="space-y-1.5 text-xs text-slate-200">
                  {result.diagnostico.fortalezas.map((f, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="text-emerald-400 mt-0.5">•</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl bg-amber-500/5 border border-amber-500/25 p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <ShieldAlert className="w-4 h-4" />
                  Riesgos y alertas clave
                </div>
                <ul className="space-y-1.5 text-xs text-slate-200">
                  {result.diagnostico.riesgos_y_alertas.map((r, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="text-amber-400 mt-0.5">•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl bg-sky-500/5 border border-sky-500/25 p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                  <Compass className="w-4 h-4" />
                  Estrategia financiera recomendada
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  {result.diagnostico.estrategia_financiera}
                </p>
              </div>
            </div>
          </section>

          {/* MEJOR OPCIÓN #1 */}
          {result.mejor_opcion && (
            <AdvisorPickCard
              pick={result.mejor_opcion}
              isPrimary
              onSendToMap={onSendToMap ? () => sendPickToMap(result.mejor_opcion!) : undefined}
            />
          )}

          {/* ALTERNATIVAS COMPLEMENTARIAS */}
          {result.alternativas.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">
                Alternativas complementarias para presentar en la reunión
              </h3>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {result.alternativas.map((alt) => (
                  <AdvisorPickCard
                    key={alt.project_id}
                    pick={alt}
                    isPrimary={false}
                    onSendToMap={onSendToMap ? () => sendPickToMap(alt) : undefined}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Plan de Acción + Mensaje WhatsApp */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ChevronRight className="w-4 h-4 text-emerald-400" />
                Plan de Acción para el Corredor
              </h3>
              <ol className="space-y-2">
                {result.plan_de_accion.map((step, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-xs text-slate-200 bg-slate-950/70 border border-slate-800/80 rounded-xl p-3"
                  >
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold flex items-center justify-center shrink-0 text-[11px]">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">
                  Mensaje personalizado para WhatsApp
                </h3>
                <button
                  type="button"
                  onClick={copyWhatsApp}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-xs font-semibold cursor-pointer"
                >
                  {copiedWa ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copiar mensaje
                    </>
                  )}
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-200 bg-slate-950 border border-slate-800 rounded-xl p-4 leading-relaxed">
                {result.mensaje_whatsapp}
              </pre>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

function AdvisorPickCard({
  pick,
  isPrimary,
  onSendToMap,
}: {
  pick: AdvisorPickDetail;
  isPrimary: boolean;
  onSendToMap?: () => void;
}) {
  const unit = pick.recommended_unit;

  return (
    <section
      className={`rounded-2xl p-5 space-y-4 border ${
        isPrimary
          ? "bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-900 border-emerald-500/60 shadow-xl shadow-emerald-950/30"
          : "bg-slate-900 border-slate-800"
      }`}
    >
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                isPrimary
                  ? "bg-emerald-500 text-slate-950 border-emerald-400"
                  : "bg-sky-500/15 text-sky-300 border-sky-500/40"
              }`}
            >
              {isPrimary && <Award className="w-3.5 h-3.5" />}
              {pick.role_label}
            </span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${fitBadgeClass(
                pick.fit_status
              )}`}
            >
              {fitLabel(pick.fit_status)} · {pick.fit_score}/100
            </span>
            {pick.bono_pie_pct ? (
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-violet-500/15 text-violet-300 border border-violet-500/30 font-medium">
                Bono Pie {pick.bono_pie_pct}%
              </span>
            ) : null}
            {pick.aagg_years ? (
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                AAGG {pick.aagg_years} años
              </span>
            ) : null}
          </div>

          <h3 className="text-lg md:text-xl font-bold text-white">
            {pick.project_name}
          </h3>
          <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
            <span>{pick.location}</span>
            <span>·</span>
            <span>{pick.developer_name}</span>
            <span>·</span>
            <span>
              {pick.delivery_type === "immediate"
                ? "Entrega Inmediata"
                : `Entrega Futura${
                    pick.expected_delivery_date
                      ? ` (${pick.expected_delivery_date})`
                      : ""
                  }`}
            </span>
            <span>·</span>
            <span>Reserva: {formatClp(pick.reservation_clp)}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {onSendToMap && (
            <button
              type="button"
              onClick={onSendToMap}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-xs font-semibold cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              Ver zona en Mapa
            </button>
          )}
          {pick.google_maps_url && (
            <a
              href={pick.google_maps_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Maps
            </a>
          )}
          {pick.presentation_url && (
            <a
              href={pick.presentation_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF
            </a>
          )}
        </div>
      </div>

      {/* Unidad exacta recomendada */}
      {unit ? (
        <div className="rounded-xl bg-slate-950/90 border border-emerald-500/35 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-bold">
                Unidad Exacta Recomendada (Stock real iProppi)
              </div>
              <div className="text-base font-bold text-white mt-0.5">
                Depto {unit.code} · {unit.typology}
                {unit.floor !== null ? ` · Piso ${unit.floor}` : ""}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {unit.usable_area_m2} m² útil
                {unit.terrace_area_m2 > 0
                  ? ` + ${unit.terrace_area_m2} m² terraza`
                  : ""}
                {unit.orientation ? ` · Orientación ${unit.orientation}` : ""}
                {unit.parking_requirement
                  ? ` · Estac.: ${unit.parking_requirement}`
                  : ""}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xl font-extrabold text-emerald-300">
                {formatUf(unit.price_uf)}
              </div>
              <div className="text-[11px] text-slate-400">
                Precio unidad disponible
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800">
            <div className="rounded-lg bg-slate-900/90 p-2.5">
              <div className="text-[10px] text-slate-400">Dividendo est.</div>
              <div className="text-sm font-bold text-white">
                {formatClp(unit.estimated_dividend_clp)}
              </div>
              <div className="text-[10px] text-slate-500">
                {unit.estimated_dividend_uf} UF/mes
              </div>
            </div>
            <div className="rounded-lg bg-slate-900/90 p-2.5">
              <div className="text-[10px] text-slate-400">
                Carga total / renta
              </div>
              <div className="text-sm font-bold text-sky-300">
                {unit.total_load_ratio_pct}%
              </div>
              <div className="text-[10px] text-slate-500">
                Dividendo + deudas
              </div>
            </div>
            <div className="rounded-lg bg-slate-900/90 p-2.5">
              <div className="text-[10px] text-slate-400">Pie cliente est.</div>
              <div className="text-sm font-bold text-amber-300">
                {formatClp(unit.client_pie_clp)}
              </div>
              <div className="text-[10px] text-slate-500">
                {unit.client_pie_uf} UF
              </div>
            </div>
            <div className="rounded-lg bg-slate-900/90 p-2.5">
              <div className="text-[10px] text-slate-400">
                {unit.months_to_delivery > 0
                  ? `Cuota pie (${unit.months_to_delivery}m)`
                  : "Modalidad pie"}
              </div>
              <div className="text-sm font-bold text-emerald-300">
                {unit.months_to_delivery > 0
                  ? unit.monthly_pie_installment_clp > 0
                    ? `${formatClp(unit.monthly_pie_installment_clp)}/mes`
                    : "Cubierto c/ ahorro"
                  : "Entrega inmediata"}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-xs text-slate-300">
          Precio referencial desde{" "}
          <strong className="text-emerald-300">
            {formatUf(pick.effective_price_uf)}
          </strong>{" "}
          (sin stock detallado publicado en este instante; confirmar lista vigente).
        </div>
      )}

      {/* Razón principal */}
      <p className="text-sm text-slate-100 leading-relaxed">
        {pick.razon_principal}
      </p>

      {/* Calce + Alertas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl bg-slate-950/60 border border-slate-800/90 p-3.5 space-y-1.5">
          <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Cómo calza con la ficha y notas
          </div>
          <ul className="space-y-1 text-xs text-slate-300">
            {pick.como_calza_con_ficha.map((item, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <span className="text-emerald-400">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl bg-slate-950/60 border border-slate-800/90 p-3.5 space-y-2">
          <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            Alertas, objeciones y estrategia de cierre
          </div>
          <ul className="space-y-1 text-xs text-slate-300">
            {pick.alertas_y_objeciones.map((a, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <span className="text-amber-400">•</span>
                <span>{a}</span>
              </li>
            ))}
          </ul>
          {pick.estrategia_cierre && (
            <div className="pt-1.5 border-t border-slate-800 text-xs text-sky-200">
              <strong>Cierre sugerido:</strong> {pick.estrategia_cierre}
            </div>
          )}
        </div>
      </div>

      {/* Otras unidades del mismo proyecto */}
      {pick.alternative_units.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Otras unidades disponibles en {pick.project_name}
          </div>
          <div className="flex flex-wrap gap-2">
            {pick.alternative_units.map((u) => (
              <div
                key={u.code}
                className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-300"
              >
                <strong className="text-white">Depto {u.code}</strong> ·{" "}
                {u.typology} · {u.usable_area_m2}m² ·{" "}
                <span className="text-emerald-300 font-semibold">
                  {formatUf(u.price_uf)}
                </span>{" "}
                · Div. {formatClp(u.estimated_dividend_clp)}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* POIs cercanos */}
      {pick.nearby_highlights.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {pick.nearby_highlights.map((poi, i) => (
            <span
              key={i}
              className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[11px] text-slate-400"
            >
              {poi.name} ({poi.distance_m} m · ~{poi.walk_min} min)
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
