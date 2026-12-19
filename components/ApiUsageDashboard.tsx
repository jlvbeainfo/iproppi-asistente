"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import type { ApiQuotaMetric, UsageSummaryResponse } from "@/lib/usage-tracker";

interface ApiUsageDashboardProps {
  refreshSignal: number;
}

function getStatusColor(percent: number, defaultColor: string): string {
  if (percent >= 85) return "#ef4444";
  if (percent >= 60) return "#f59e0b";
  return defaultColor;
}

function formatPct(percent: number): string {
  if (percent === 0) return "0%";
  if (percent < 0.1) return "<0.1%";
  if (percent < 10) return `${percent.toFixed(2)}%`;
  return `${percent.toFixed(1)}%`;
}

function RadialGauge({ metric }: { metric: ApiQuotaMetric }) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, metric.percent));
  // Mostrar al menos un pequeño arco visible si used > 0
  const visualPct = metric.used > 0 && clamped < 1.5 ? 1.5 : clamped;
  const dashOffset = circumference - (visualPct / 100) * circumference;
  const strokeColor = getStatusColor(metric.percent, metric.color);

  return (
    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-100 truncate">
            {metric.label}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {metric.tierLabel}
          </div>
        </div>

        {/* Gráfico circular SVG */}
        <div className="relative w-[82px] h-[82px] shrink-0">
          <svg
            viewBox="0 0 84 84"
            className="w-full h-full -rotate-90"
            aria-label={`${metric.label}: ${formatPct(metric.percent)} usado`}
          >
            <circle
              cx="42"
              cy="42"
              r={radius}
              fill="none"
              stroke="#1e293b"
              strokeWidth="7"
            />
            <circle
              cx="42"
              cy="42"
              r={radius}
              fill="none"
              stroke={strokeColor}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: "stroke-dashoffset 0.5s ease" }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className="text-sm font-bold leading-none"
              style={{ color: strokeColor }}
            >
              {formatPct(metric.percent)}
            </span>
            <span className="text-[9px] text-slate-400 mt-0.5">usado</span>
          </div>
        </div>
      </div>

      {/* Barra lineal + cifras exactas */}
      <div className="space-y-1.5">
        <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${visualPct}%`,
              backgroundColor: strokeColor,
            }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-200 font-medium">
            {metric.used.toLocaleString("es-CL")}{" "}
            <span className="text-slate-500 font-normal">
              / {metric.limit.toLocaleString("es-CL")} {metric.periodLabel}
            </span>
          </span>
        </div>

        {metric.savedCount !== undefined && metric.savedCount > 0 && (
          <div className="text-[11px] text-emerald-400/90">
            ⚡ {metric.savedCount.toLocaleString("es-CL")} {metric.savedLabel}
          </div>
        )}

        {metric.extraText && (
          <div className="text-[11px] text-slate-400">{metric.extraText}</div>
        )}
      </div>
    </div>
  );
}

export default function ApiUsageDashboard({
  refreshSignal,
}: ApiUsageDashboardProps) {
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState<UsageSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchUsage = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/usage", { cache: "no-store" });
      if (res.ok) {
        const json: UsageSummaryResponse = await res.json();
        setUsage(json);
      }
    } catch {
      // Silencioso si no hay respuesta
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage, refreshSignal]);

  async function handleReset() {
    const confirmed = window.confirm(
      "¿Reiniciar el registro local de consumo? (No afecta los datos oficiales de Google Cloud ni AI Studio)."
    );
    if (!confirmed) return;
    setLoading(true);
    try {
      const res = await fetch("/api/usage", { method: "DELETE" });
      if (res.ok) {
        setUsage(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }

  const maxDailyTotal = Math.max(
    ...(usage?.last7Days.map((d) => d.total) || [0]),
    1
  );

  const badgeColor =
    (usage?.maxPercent ?? 0) >= 85
      ? "text-red-300 border-red-500/40 bg-red-500/10"
      : (usage?.maxPercent ?? 0) >= 60
      ? "text-amber-300 border-amber-500/40 bg-amber-500/10"
      : "text-emerald-300 border-emerald-500/30 bg-emerald-500/10";

  return (
    <div className="space-y-3">
      {/* Botón compacto en cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium transition cursor-pointer ${badgeColor} hover:brightness-110`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Consumo capa gratuita APIs</span>
          {usage && (
            <span className="px-1.5 py-0.5 rounded-md bg-slate-950/60 font-semibold">
              máx. {formatPct(usage.maxPercent)}
            </span>
          )}
          {open ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {usage && !open && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            {usage.metrics.map((m) => (
              <span key={m.id} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: m.color }}
                />
                <span>{m.label.replace("Google ", "")}:</span>
                <strong className="text-slate-200">{formatPct(m.percent)}</strong>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Panel desplegable con gráficos */}
      {open && usage && (
        <section className="bg-slate-900/95 border border-slate-800 rounded-2xl p-5 space-y-5 shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Monitor de Capa Gratuita · {usage.month}
              </h2>
              <p className="text-xs text-slate-400">
                Porcentaje estimado de uso registrado localmente por esta app respecto al límite gratuito de cada API.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={fetchUsage}
                disabled={loading}
                className="inline-flex items-center gap-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg cursor-pointer transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                Actualizar
              </button>
              <button
                type="button"
                onClick={handleReset}
                disabled={loading}
                className="inline-flex items-center gap-1.5 text-xs bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 px-3 py-1.5 rounded-lg cursor-pointer transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reiniciar
              </button>
            </div>
          </div>

          {/* 4 Gauges circulares (% de capa gratuita) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {usage.metrics.map((metric) => (
              <RadialGauge key={metric.id} metric={metric} />
            ))}
          </div>

          {/* Gráfico de barras de los últimos 7 días + ahorro por caché */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 bg-slate-950/90 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">
                  Actividad diaria (últimos 7 días)
                </span>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-sm bg-emerald-500" /> Maps JS
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-sm bg-amber-500" /> Places Pro
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-sm bg-blue-500" /> Geocoding
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-sm bg-purple-500" /> Gemini
                  </span>
                </div>
              </div>

              <div className="h-32 flex items-end justify-between gap-2 pt-4">
                {usage.last7Days.map((day) => {
                  const hPct =
                    day.total > 0
                      ? Math.max(8, Math.round((day.total / maxDailyTotal) * 100))
                      : 0;
                  const seg = (val: number) =>
                    day.total > 0 ? `${(val / day.total) * 100}%` : "0%";
                  return (
                    <div
                      key={day.date}
                      className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                      title={`${day.date}: ${day.total} llamadas (Maps: ${day.maps_js}, Places: ${day.places}, Geocoding: ${day.geocoding}, Gemini: ${day.gemini})`}
                    >
                      <span className="text-[10px] text-slate-400 font-medium">
                        {day.total > 0 ? day.total : ""}
                      </span>
                      <div className="w-full max-w-[36px] h-full flex items-end">
                        {day.total > 0 ? (
                          <div
                            className="w-full rounded-t-md overflow-hidden flex flex-col-reverse bg-slate-800"
                            style={{ height: `${hPct}%` }}
                          >
                            {day.maps_js > 0 && (
                              <div
                                style={{ height: seg(day.maps_js) }}
                                className="w-full bg-emerald-500"
                              />
                            )}
                            {day.places > 0 && (
                              <div
                                style={{ height: seg(day.places) }}
                                className="w-full bg-amber-500"
                              />
                            )}
                            {day.geocoding > 0 && (
                              <div
                                style={{ height: seg(day.geocoding) }}
                                className="w-full bg-blue-500"
                              />
                            )}
                            {day.gemini > 0 && (
                              <div
                                style={{ height: seg(day.gemini) }}
                                className="w-full bg-purple-500"
                              />
                            )}
                          </div>
                        ) : (
                          <div className="w-full h-1 rounded-full bg-slate-800/80" />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Resumen de ahorro + enlaces oficiales */}
            <div className="lg:col-span-4 bg-slate-950/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">
                  Resumen del mes ({usage.month})
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Llamadas enviadas a APIs</span>
                  <strong className="text-slate-100">
                    {usage.totals.monthTotalPaidApiCalls.toLocaleString("es-CL")}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Ahorradas (caché + local)</span>
                  <strong className="text-emerald-400">
                    {usage.totals.monthSavedCalls.toLocaleString("es-CL")}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Tokens Gemini del mes</span>
                  <strong className="text-purple-300">
                    {usage.totals.geminiMonthTokens.toLocaleString("es-CL")}
                  </strong>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-1.5">
                <div className="text-[11px] text-slate-500">
                  Contrastarlo en paneles oficiales:
                </div>
                <div className="flex flex-col gap-1">
                  <a
                    href="https://console.cloud.google.com/google/maps-apis/metrics"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline"
                  >
                    Google Cloud · Métricas Maps <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://aistudio.google.com/usage"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-purple-300 hover:underline"
                  >
                    Google AI Studio · Uso Gemini <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
