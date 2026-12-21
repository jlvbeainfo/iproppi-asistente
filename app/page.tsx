"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  MapPin,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  Search,
  FileText,
  Crosshair,
  Building2,
  Info,
  ClipboardList,
} from "lucide-react";
import { POI_CATEGORY_META, type NearbyPoi } from "@/lib/chile-pois";
import type { RecommendResponse } from "@/lib/types";
import ApiUsageDashboard from "@/components/ApiUsageDashboard";
import CatalogExplorer from "@/components/CatalogExplorer";
import ClientSheetAdvisor from "@/components/ClientSheetAdvisor";

const LeafletRecommendationsMap = dynamic(
  () => import("@/components/RecommendationsMap"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[540px] w-full rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-sm text-slate-400">
        Cargando mapa interactivo y puntos de interés...
      </div>
    ),
  }
);

const GoogleRecommendationsMap = dynamic(
  () => import("@/components/GoogleRecommendationsMap"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[560px] w-full rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-sm text-slate-400">
        Cargando Google Maps y puntos de interés...
      </div>
    ),
  }
);

const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";

const QUICK_LOCATIONS = [
  "Ñuñoa",
  "Santiago",
  "La Florida",
  "Metro Irarrázaval",
  "Independencia",
  "Estación Central",
  "Quinta Normal",
  "La Cisterna",
  "Temuco",
];

const RANK_STYLES: Record<
  number,
  { badge: string; border: string; ring: string }
> = {
  1: {
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    border: "border-emerald-500/60",
    ring: "ring-2 ring-emerald-500/40",
  },
  2: {
    badge: "bg-blue-500/15 text-blue-300 border-blue-500/40",
    border: "border-blue-500/60",
    ring: "ring-2 ring-blue-500/40",
  },
  3: {
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    border: "border-amber-500/60",
    ring: "ring-2 ring-amber-500/40",
  },
};

function formatDistM(m: number): string {
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

export default function Home() {
  const [activeTab, setActiveTab] = useState<
    "client_sheet" | "assistant" | "catalog"
  >("client_sheet");
  const [liveUf, setLiveUf] = useState<{
    value: number;
    date: string;
    source?: string;
    isLive: boolean;
  } | null>(null);
  const [locationQuery, setLocationQuery] = useState("");
  const [maxUf, setMaxUf] = useState("");
  const [radiusKm, setRadiusKm] = useState("5");
  const [deliveryType, setDeliveryType] = useState("all");
  const [bedrooms, setBedrooms] = useState("all");
  const [clientNotes, setClientNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [expandedUnitsByProject, setExpandedUnitsByProject] = useState<
    Record<string, boolean>
  >({});
  const [focusedPoi, setFocusedPoi] = useState<{
    poi: NearbyPoi;
    projectId: string;
    projectName: string;
    rank: number;
  } | null>(null);
  const [forceLeafletFallback, setForceLeafletFallback] = useState(false);
  const [usageRefresh, setUsageRefresh] = useState(0);

  const mapSectionRef = useRef<HTMLDivElement | null>(null);
  const [data, setData] = useState<RecommendResponse | null>(null);

  useEffect(() => {
    fetch("/api/uf")
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{
              value: number;
              date: string;
              source?: string;
              isLive: boolean;
            }>)
          : null
      )
      .then((json) => {
        if (json?.value) setLiveUf(json);
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setData(null);
    setSelectedProjectId(null);
    setFocusedPoi(null);
    setExpandedUnitsByProject({});

    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          locationQuery,
          maxUf: maxUf ? Number(maxUf) : null,
          radiusKm: Number(radiusKm),
          deliveryType,
          bedrooms,
          clientNotes,
        }),
      });
      const json = (await res.json()) as RecommendResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || "Error en la búsqueda");
      setData(json);
      setUsageRefresh((n) => n + 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error inesperado");
    } finally {
      setLoading(false);
    }
  }

  function handleFocusOnMap(projectId: string) {
    setFocusedPoi(null);
    setSelectedProjectId((prev) => (prev === projectId ? null : projectId));
    mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleFocusPoiOnMap(
    poi: NearbyPoi,
    projectId: string,
    projectName: string,
    rank: number
  ) {
    setSelectedProjectId(projectId);
    setFocusedPoi({ poi, projectId, projectName, rank });
    mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleSendFromCatalog(params: {
    locationQuery: string;
    maxUf?: string;
    deliveryType?: string;
    clientNotes?: string;
  }) {
    setLocationQuery(params.locationQuery);
    if (params.maxUf !== undefined) setMaxUf(params.maxUf);
    if (params.deliveryType !== undefined) setDeliveryType(params.deliveryType);
    if (params.clientNotes !== undefined) setClientNotes(params.clientNotes);
    setActiveTab("assistant");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function copyWhatsApp() {
    if (!data?.whatsappMessage) return;
    navigator.clipboard.writeText(data.whatsappMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-6 md:px-8 md:py-10">
      <div className="max-w-7xl mx-auto space-y-8">
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full">
              <Building2 className="w-3.5 h-3.5" />
              Buscador de Inversión Inmobiliaria · Catálogo Chile
            </div>
            {liveUf && (
              <div
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 px-3 py-1 rounded-full"
                title={
                  liveUf.isLive
                    ? `Valor oficial actualizado desde ${liveUf.source || "indicador diario"} (${liveUf.date})`
                    : "Valor UF referencial"
                }
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                UF hoy:{" "}
                <strong className="text-emerald-300">
                  ${liveUf.value.toLocaleString("es-CL", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
                <span className="text-[11px] text-slate-400">({liveUf.date})</span>
              </div>
            )}
          </div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <Sparkles className="w-6 h-6 text-emerald-400 shrink-0" />
            Asistente de Proyectos iProppi
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Ingresa el perfil y ubicación del inversionista para obtener las{" "}
            <span className="text-slate-200 font-medium">2 mejores opciones</span> en un
            mapa interactivo con estaciones de Metro, hospitales, supermercados, parques y
            universidades cercanas.
          </p>
        </header>

        <ApiUsageDashboard refreshSignal={usageRefresh} />

        {/* Navegación principal: Ficha de Cliente vs Asistente Mapa vs Catálogo */}
        <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-900 border border-slate-800 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("client_sheet")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
              activeTab === "client_sheet"
                ? "bg-emerald-500 text-slate-950 font-semibold shadow"
                : "text-slate-300 hover:text-white hover:bg-slate-800/70"
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            Ficha de Cliente + IA
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("assistant")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
              activeTab === "assistant"
                ? "bg-emerald-500 text-slate-950 font-semibold shadow"
                : "text-slate-300 hover:text-white hover:bg-slate-800/70"
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Asistente IA + Mapa (Top 2)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("catalog")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
              activeTab === "catalog"
                ? "bg-emerald-500 text-slate-950 font-semibold shadow"
                : "text-slate-300 hover:text-white hover:bg-slate-800/70"
            }`}
          >
            <Search className="w-4 h-4" />
            Buscador de Catálogo
          </button>
        </div>

        {activeTab === "client_sheet" ? (
          <ClientSheetAdvisor
            ufValueClp={liveUf?.value}
            onAnalysisComplete={() => setUsageRefresh((n) => n + 1)}
            onSendToMap={handleSendFromCatalog}
          />
        ) : activeTab === "catalog" ? (
          <CatalogExplorer
            liveUf={liveUf}
            onSendToAssistant={handleSendFromCatalog}
          />
        ) : (
        <>
        <form
          onSubmit={handleSubmit}
          className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 md:p-6 space-y-5 shadow-lg"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5">
              <label
                htmlFor="locationQuery"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Ubicación / Comuna / Estación de Metro *
              </label>
              <input
                id="locationQuery"
                type="text"
                required
                placeholder="Ej: Ñuñoa, Santiago, La Florida o Metro Irarrázaval..."
                value={locationQuery}
                onChange={(e) => setLocationQuery(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="maxUf"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Presupuesto máx. (UF)
              </label>
              <input
                id="maxUf"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Ej: 3500"
                value={maxUf}
                onChange={(e) => setMaxUf(e.target.value.replace(/\D/g, ""))}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="radiusKm"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Radio búsqueda
              </label>
              <select
                id="radiusKm"
                value={radiusKm}
                onChange={(e) => setRadiusKm(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                <option value="2">2 km</option>
                <option value="5">5 km</option>
                <option value="10">10 km</option>
                <option value="25">25 km</option>
              </select>
            </div>

            <div className="md:col-span-3 grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="deliveryType"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Entrega
                </label>
                <select
                  id="deliveryType"
                  value={deliveryType}
                  onChange={(e) => setDeliveryType(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">Todas</option>
                  <option value="immediate">Inmediata</option>
                  <option value="long_term">Futura</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="bedrooms"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Dormitorios
                </label>
                <select
                  id="bedrooms"
                  value={bedrooms}
                  onChange={(e) => setBedrooms(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">Todos</option>
                  <option value="0">Studio</option>
                  <option value="1">1 Dorm</option>
                  <option value="2">2+ Dorm</option>
                </select>
              </div>
            </div>
          </div>

          {/* Accesos rápidos de ubicación */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500 mr-1">Zonas rápidas:</span>
            {QUICK_LOCATIONS.map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setLocationQuery(loc)}
                className={`text-xs px-2.5 py-1 rounded-full border transition cursor-pointer ${
                  locationQuery.toLowerCase() === loc.toLowerCase()
                    ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-600"
                }`}
              >
                {loc}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="clientNotes"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Perfil del cliente / prioridades de inversión
            </label>
            <textarea
              id="clientNotes"
              rows={2}
              placeholder="Ej: Inversionista busca bono pie alto, arriendo garantizado (AAGG), cercanía a Metro y supermercados, renta $2.5M..."
              value={clientNotes}
              onChange={(e) => setClientNotes(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold px-6 py-2.5 rounded-xl text-sm transition cursor-pointer shadow-md shadow-emerald-500/15"
            >
              <Search className="w-4 h-4" />
              {loading ? "Analizando proyectos y entorno..." : "Buscar 2 mejores opciones"}
            </button>
            <span className="text-xs text-slate-500">
              Cruza catálogo local, distancia geográfica, condiciones comerciales y entorno cercano.
            </span>
          </div>
        </form>

        {error && (
          <div className="p-4 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-sm">
            {error}
          </div>
        )}

        {data?.note && (
          <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-800 text-amber-200 text-sm">
            {data.note}
          </div>
        )}

        {data && data.recommendations.length > 0 && (
          <div className="space-y-6">
            {/* Barra de contexto */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Referencia:{" "}
                  <strong className="text-slate-200">{data.resolvedLocation}</strong>
                  {data.totalMatches !== undefined && (
                    <> · {data.totalMatches} proyectos evaluados en zona</>
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {data.poiSource === "google" && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                    Google Places en tiempo real
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300">
                  <Sparkles className="w-3 h-3 text-emerald-400" />
                  {data.analysisMode === "gemini"
                    ? "Análisis con Gemini IA"
                    : "Motor de Ranking Inteligente"}
                </span>
              </div>
            </div>

            {data.aiNotice && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-400">
                <Info className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{data.aiNotice}</span>
              </div>
            )}

            {/* Mapa Interactivo con Top 3 y Puntos de Interés */}
            <div ref={mapSectionRef}>
              {GOOGLE_MAPS_KEY && !forceLeafletFallback ? (
                <GoogleRecommendationsMap
                  apiKey={GOOGLE_MAPS_KEY}
                  recommendations={data.recommendations}
                  targetCoords={data.targetCoords}
                  resolvedLocation={data.resolvedLocation}
                  radiusKm={data.radiusKm}
                  selectedProjectId={selectedProjectId}
                  onSelectProject={setSelectedProjectId}
                  focusedPoi={focusedPoi}
                  onFocusPoi={(target) => {
                    setSelectedProjectId(target.projectId);
                    setFocusedPoi(target);
                  }}
                  onClearFocusedPoi={() => setFocusedPoi(null)}
                  onAuthFallback={() => setForceLeafletFallback(true)}
                  onMapLoaded={() => setUsageRefresh((n) => n + 1)}
                />
              ) : (
                <LeafletRecommendationsMap
                  recommendations={data.recommendations}
                  targetCoords={data.targetCoords}
                  resolvedLocation={data.resolvedLocation}
                  radiusKm={data.radiusKm}
                  selectedProjectId={selectedProjectId}
                  onSelectProject={setSelectedProjectId}
                />
              )}
            </div>

            {/* Tarjetas de las 2 mejores opciones */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {data.recommendations.map((rec) => {
                const proj = rec.project;
                if (!proj) return null;
                const isSelected = selectedProjectId === rec.id;
                const rankStyle = RANK_STYLES[rec.rank] || RANK_STYLES[1];
                const tipologia =
                  proj.bedrooms === 0
                    ? "Studio"
                    : `${proj.bedrooms}D / ${proj.bathrooms}B`;

                // Tomar el POI más cercano de cada categoría principal (Metro siempre primero)
                const topHighlights = (["metro", "supermercado", "salud", "parque", "educacion", "comercio"] as const)
                  .map((cat) => proj.nearby_pois?.find((p) => p.category === cat))
                  .filter((p): p is NonNullable<typeof p> => Boolean(p))
                  .slice(0, 5);

                return (
                  <article
                    key={rec.id}
                    className={`bg-slate-900 border rounded-2xl overflow-hidden flex flex-col transition ${
                      isSelected
                        ? `${rankStyle.border} ${rankStyle.ring}`
                        : "border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => proj.lat !== null && proj.lng !== null && handleFocusOnMap(rec.id)}
                      className="relative w-full text-left cursor-pointer group"
                      title="Ver este proyecto en el mapa"
                    >
                      {proj.image_url ? (
                        <img
                          src={proj.image_url}
                          alt={proj.name}
                          className="w-full h-44 object-cover group-hover:brightness-110 transition"
                        />
                      ) : (
                        <div className="w-full h-44 bg-slate-800 flex items-center justify-center text-slate-500 text-xs">
                          Sin imagen
                        </div>
                      )}
                      <span
                        className={`absolute top-3 left-3 text-xs font-bold px-2.5 py-1 rounded-full border backdrop-blur-md bg-slate-950/75 ${rankStyle.badge}`}
                      >
                        OPCIÓN #{rec.rank}
                      </span>
                      {proj.distance_km !== undefined && (
                        <span className="absolute top-3 right-3 text-xs font-medium bg-slate-950/80 text-slate-100 px-2.5 py-1 rounded-full backdrop-blur-md">
                          {proj.distance_km} km
                        </span>
                      )}
                    </button>

                    <div className="p-4 space-y-3.5 flex-1 flex flex-col">
                      <div>
                        <button
                          type="button"
                          onClick={() => proj.lat !== null && proj.lng !== null && handleFocusOnMap(rec.id)}
                          className="text-left cursor-pointer hover:text-emerald-300 transition"
                        >
                          <h3 className="font-semibold text-base text-slate-100 hover:text-emerald-300">
                            {proj.name}
                          </h3>
                        </button>
                        <p className="text-xs text-slate-400">
                          {proj.developer_name} · {proj.location}
                        </p>
                      </div>

                      <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-base font-bold text-emerald-300">
                            Desde {proj.effective_price_uf.toLocaleString("es-CL")} UF
                          </div>
                          {proj.units_summary && (
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                proj.units_summary.matching_count > 0
                                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                                  : "bg-amber-500/15 text-amber-300 border-amber-500/40"
                              }`}
                            >
                              {proj.units_summary.matching_count} disp. en filtro
                              {proj.units_summary.available_count !==
                              proj.units_summary.matching_count
                                ? ` (${proj.units_summary.available_count} tot.)`
                                : ""}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-300">
                          {tipologia} · {proj.usable_area_m2} m² ·{" "}
                          {proj.delivery_type === "immediate"
                            ? "Entrega inmediata"
                            : proj.expected_delivery_date
                            ? `Entrega ${proj.expected_delivery_date.slice(0, 7)}`
                            : "Entrega futura"}
                        </div>
                        {proj.stage_label && (
                          <div className="text-xs text-emerald-400/90 font-medium pt-0.5">
                            {proj.stage_label}
                          </div>
                        )}
                      </div>

                      {/* Stock real de unidades disponibles en vivo */}
                      {proj.units_summary && proj.units_summary.available_count > 0 && (
                        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                              Stock en vivo ({proj.units_summary.available_count} / {proj.units_summary.total_units})
                            </span>
                            {proj.units_summary.matching_units.length > 3 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedUnitsByProject((prev) => ({
                                    ...prev,
                                    [rec.id]: !prev[rec.id],
                                  }))
                                }
                                className="text-[11px] text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                              >
                                {expandedUnitsByProject[rec.id]
                                  ? "Ver menos"
                                  : `Ver todas (${proj.units_summary.matching_units.length})`}
                              </button>
                            )}
                          </div>

                          {/* Tipologías disponibles */}
                          {proj.units_summary.typologies.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {proj.units_summary.typologies.map((t) => (
                                <span
                                  key={t.label}
                                  className="text-[10px] bg-slate-900 border border-slate-700/80 text-slate-300 px-2 py-0.5 rounded-md"
                                >
                                  <strong className="text-slate-100">{t.label}</strong>: {t.count} · desde{" "}
                                  {Math.round(t.min_uf).toLocaleString("es-CL")} UF
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Listado de unidades que calzan con el filtro */}
                          {proj.units_summary.matching_units.length > 0 ? (
                            <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                              {(expandedUnitsByProject[rec.id]
                                ? proj.units_summary.matching_units
                                : proj.units_summary.matching_units.slice(0, 3)
                              ).map((u) => (
                                <div
                                  key={u.id}
                                  className="flex items-center justify-between gap-2 text-[11px] bg-slate-900/90 border border-slate-800/90 rounded-lg px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <span className="font-semibold text-slate-100">
                                      Depto {u.code}
                                    </span>
                                    {u.floor !== null && (
                                      <span className="text-slate-400"> · P{u.floor}</span>
                                    )}
                                    <span className="text-slate-400">
                                      {" "}
                                      · {u.bedrooms === 0 ? "Studio" : `${u.bedrooms}D/${u.bathrooms}B`}
                                    </span>
                                    <div className="text-[10px] text-slate-400 truncate">
                                      {u.usable_area_m2.toFixed(1)} m²
                                      {u.terrace_area_m2 > 0
                                        ? ` + ${u.terrace_area_m2.toFixed(1)} terr.`
                                        : ""}{" "}
                                      · {u.orientation}
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className="font-bold text-emerald-300">
                                      {u.price_uf.toLocaleString("es-CL")} UF
                                    </div>
                                    {u.has_promotion && u.regular_price_uf && (
                                      <div className="text-[10px] text-slate-500 line-through">
                                        {u.regular_price_uf.toLocaleString("es-CL")} UF
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-[11px] text-amber-300">
                              Hay {proj.units_summary.available_count} unidades disponibles, pero ninguna bajo el filtro UF/dormitorios actual.
                            </div>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-slate-200 leading-relaxed">
                        {rec.motivo_principal}
                      </p>

                      {rec.puntos_fuertes?.length > 0 && (
                        <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
                          {rec.puntos_fuertes.map((pt, i) => (
                            <li key={i}>{pt}</li>
                          ))}
                        </ul>
                      )}

                      {/* Resumen de puntos de interés cercanos */}
                      {topHighlights.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Entorno cercano (toca para ubicar en mapa)
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {topHighlights.map((poi) => {
                              const meta = POI_CATEGORY_META[poi.category];
                              return (
                                <button
                                  key={poi.id}
                                  type="button"
                                  onClick={() =>
                                    handleFocusPoiOnMap(poi, rec.id, proj.name, rec.rank)
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] bg-slate-950 hover:bg-emerald-500/15 border border-slate-700 hover:border-emerald-500/60 text-slate-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
                                  title={`Ver ${poi.name} en el mapa (~${poi.walk_min} min a pie)${
                                    poi.address ? ` · ${poi.address}` : ""
                                  }`}
                                >
                                  <span>{meta.emoji}</span>
                                  <span className="truncate max-w-[140px]">{poi.name}</span>
                                  <span className="text-emerald-400 font-medium">
                                    {formatDistM(poi.distance_m)}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {rec.alerta && (
                        <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-900/60 rounded-lg p-2.5">
                          <strong>Nota:</strong> {rec.alerta}
                        </p>
                      )}

                      <div className="mt-auto pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-3">
                        {proj.lat !== null && proj.lng !== null && (
                          <button
                            type="button"
                            onClick={() => handleFocusOnMap(rec.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
                          >
                            <Crosshair className="w-3.5 h-3.5" />
                            {isSelected ? "Mostrando en mapa" : "Enfocar en mapa"}
                          </button>
                        )}

                        {proj.google_maps_url && (
                          <a
                            href={proj.google_maps_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
                          >
                            Google Maps <ExternalLink className="w-3 h-3" />
                          </a>
                        )}

                        {proj.presentation?.view_url && (
                          <a
                            href={proj.presentation.view_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white ml-auto"
                          >
                            <FileText className="w-3 h-3" /> Ficha PDF
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {data.whatsappMessage && (
              <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-emerald-400">
                    Borrador listo para WhatsApp
                  </h3>
                  <button
                    type="button"
                    onClick={copyWhatsApp}
                    className="inline-flex items-center gap-1.5 text-xs bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg cursor-pointer transition"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? "Copiado" : "Copiar texto"}
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-sm text-slate-200 bg-slate-950 p-4 rounded-xl border border-slate-800 leading-relaxed">
                  {data.whatsappMessage}
                </pre>
              </section>
            )}
          </div>
        )}
        </>
        )}
      </div>
    </main>
  );
}
