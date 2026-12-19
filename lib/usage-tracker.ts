import { getAppKv } from "./cf-env";

export type UsageEventType =
  | "maps_js"
  | "places"
  | "places_cache_hit"
  | "geocoding"
  | "geocoding_local_hit"
  | "gemini";

export interface DailyUsageBucket {
  maps_js: number;
  places: number;
  places_cache_hit: number;
  geocoding: number;
  geocoding_local_hit: number;
  gemini: number;
  gemini_prompt_tokens: number;
  gemini_output_tokens: number;
}

interface UsageStore {
  days: Record<string, DailyUsageBucket>;
  updatedAt: string;
}

export const FREE_TIER_LIMITS = {
  maps_js_monthly: 10_000, // Dynamic Maps (Essentials): 10.000 cargas/mes gratis
  places_pro_monthly: 5_000, // Nearby Search (Pro, sin rating): 5.000 consultas/mes gratis
  geocoding_monthly: 10_000, // Geocoding (Essentials): 10.000 consultas/mes gratis
  gemini_daily: 1_000, // Gemini Flash-Lite capa gratuita AI Studio (~1.000 req/día)
} as const;

const KV_USAGE_KEY = "api-usage:v1";

// Respaldo en memoria por si APP_KV no está disponible temporalmente
let memoryStore: UsageStore = {
  days: {},
  updatedAt: new Date().toISOString(),
};

function emptyBucket(): DailyUsageBucket {
  return {
    maps_js: 0,
    places: 0,
    places_cache_hit: 0,
    geocoding: 0,
    geocoding_local_hit: 0,
    gemini: 0,
    gemini_prompt_tokens: 0,
    gemini_output_tokens: 0,
  };
}

function getTodayKey(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Santiago",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function readStore(): Promise<UsageStore> {
  const kv = getAppKv();
  if (kv) {
    try {
      const raw = await kv.get(KV_USAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.days) {
          memoryStore = parsed as UsageStore;
          return memoryStore;
        }
      }
    } catch {
      // Fallback a memoria
    }
  }
  return memoryStore;
}

async function writeStore(store: UsageStore): Promise<void> {
  store.updatedAt = new Date().toISOString();
  memoryStore = store;
  const kv = getAppKv();
  if (kv) {
    try {
      await kv.put(KV_USAGE_KEY, JSON.stringify(store));
    } catch (err) {
      console.warn("No se pudo guardar uso en KV:", err);
    }
  }
}

export async function recordUsage(
  event: UsageEventType,
  count = 1,
  tokens?: { promptTokens?: number; outputTokens?: number }
): Promise<void> {
  const store = await readStore();
  const today = getTodayKey();
  if (!store.days[today]) {
    store.days[today] = emptyBucket();
  }
  const bucket = store.days[today];
  bucket[event] = (bucket[event] || 0) + count;

  if (tokens?.promptTokens) {
    bucket.gemini_prompt_tokens =
      (bucket.gemini_prompt_tokens || 0) + tokens.promptTokens;
  }
  if (tokens?.outputTokens) {
    bucket.gemini_output_tokens =
      (bucket.gemini_output_tokens || 0) + tokens.outputTokens;
  }

  await writeStore(store);
}

export async function resetUsageStore(): Promise<void> {
  await writeStore({ days: {}, updatedAt: new Date().toISOString() });
}

export interface ApiQuotaMetric {
  id: "maps_js" | "places_pro" | "geocoding" | "gemini";
  label: string;
  tierLabel: string;
  periodLabel: string;
  used: number;
  limit: number;
  percent: number;
  savedCount?: number;
  savedLabel?: string;
  extraText?: string;
  color: string;
}

export interface UsageSummaryResponse {
  today: string;
  month: string;
  updatedAt: string;
  metrics: ApiQuotaMetric[];
  maxPercent: number;
  totals: {
    monthTotalPaidApiCalls: number;
    monthSavedCalls: number;
    geminiMonthCalls: number;
    geminiMonthTokens: number;
  };
  last7Days: Array<{
    date: string;
    label: string;
    maps_js: number;
    places: number;
    geocoding: number;
    gemini: number;
    total: number;
  }>;
}

export async function getUsageSummary(): Promise<UsageSummaryResponse> {
  const store = await readStore();
  const today = getTodayKey();
  const currentMonth = today.slice(0, 7);

  const monthTotals = emptyBucket();
  for (const [dateKey, bucket] of Object.entries(store.days)) {
    if (dateKey.startsWith(currentMonth)) {
      monthTotals.maps_js += bucket.maps_js || 0;
      monthTotals.places += bucket.places || 0;
      monthTotals.places_cache_hit += bucket.places_cache_hit || 0;
      monthTotals.geocoding += bucket.geocoding || 0;
      monthTotals.geocoding_local_hit += bucket.geocoding_local_hit || 0;
      monthTotals.gemini += bucket.gemini || 0;
      monthTotals.gemini_prompt_tokens += bucket.gemini_prompt_tokens || 0;
      monthTotals.gemini_output_tokens += bucket.gemini_output_tokens || 0;
    }
  }

  const todayBucket = store.days[today] || emptyBucket();

  const pct = (used: number, limit: number) =>
    Number(Math.min(100, (used / limit) * 100).toFixed(2));

  const geminiTotalTokens =
    monthTotals.gemini_prompt_tokens + monthTotals.gemini_output_tokens;

  const metrics: ApiQuotaMetric[] = [
    {
      id: "maps_js",
      label: "Google Maps JS",
      tierLabel: "Dynamic Maps · Essentials",
      periodLabel: "este mes",
      used: monthTotals.maps_js,
      limit: FREE_TIER_LIMITS.maps_js_monthly,
      percent: pct(monthTotals.maps_js, FREE_TIER_LIMITS.maps_js_monthly),
      color: "#10b981",
    },
    {
      id: "places_pro",
      label: "Google Places (Pro)",
      tierLabel: "Nearby Search Pro (sin rating)",
      periodLabel: "este mes",
      used: monthTotals.places,
      limit: FREE_TIER_LIMITS.places_pro_monthly,
      percent: pct(monthTotals.places, FREE_TIER_LIMITS.places_pro_monthly),
      savedCount: monthTotals.places_cache_hit,
      savedLabel: "ahorradas por caché",
      color: "#f59e0b",
    },
    {
      id: "geocoding",
      label: "Google Geocoding",
      tierLabel: "Geocoding API · Essentials",
      periodLabel: "este mes",
      used: monthTotals.geocoding,
      limit: FREE_TIER_LIMITS.geocoding_monthly,
      percent: pct(monthTotals.geocoding, FREE_TIER_LIMITS.geocoding_monthly),
      savedCount: monthTotals.geocoding_local_hit,
      savedLabel: "resueltas local",
      color: "#3b82f6",
    },
    {
      id: "gemini",
      label: "Gemini IA",
      tierLabel: "Flash Lite / Flash · Capa gratuita",
      periodLabel: "hoy",
      used: todayBucket.gemini,
      limit: FREE_TIER_LIMITS.gemini_daily,
      percent: pct(todayBucket.gemini, FREE_TIER_LIMITS.gemini_daily),
      extraText: `${monthTotals.gemini} este mes · ${geminiTotalTokens.toLocaleString(
        "es-CL"
      )} tokens`,
      color: "#a855f7",
    },
  ];

  const last7Days: UsageSummaryResponse["last7Days"] = [];
  const baseDate = new Date(`${today}T12:00:00Z`);
  for (let i = 6; i >= 0; i--) {
    const d = new Date(baseDate.getTime() - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    const b = store.days[key] || emptyBucket();
    const label = `${key.slice(8, 10)}/${key.slice(5, 7)}`;
    const total = b.maps_js + b.places + b.geocoding + b.gemini;
    last7Days.push({
      date: key,
      label,
      maps_js: b.maps_js,
      places: b.places,
      geocoding: b.geocoding,
      gemini: b.gemini,
      total,
    });
  }

  const maxPercent = Math.max(...metrics.map((m) => m.percent), 0);

  return {
    today,
    month: currentMonth,
    updatedAt: store.updatedAt,
    metrics,
    maxPercent,
    totals: {
      monthTotalPaidApiCalls:
        monthTotals.maps_js +
        monthTotals.places +
        monthTotals.geocoding +
        monthTotals.gemini,
      monthSavedCalls:
        monthTotals.places_cache_hit + monthTotals.geocoding_local_hit,
      geminiMonthCalls: monthTotals.gemini,
      geminiMonthTokens: geminiTotalTokens,
    },
    last7Days,
  };
}
