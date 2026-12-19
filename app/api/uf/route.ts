import { NextResponse } from "next/server";

interface UfResponseData {
  value: number;
  date: string;
  source: string;
  isLive: boolean;
}

const FALLBACK_UF = 41574.08;

let cachedUf: { chileDate: string; data: UfResponseData } | null = null;

function getTodayChile(): string {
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

async function fetchWithTimeout<T>(url: string, timeoutMs = 4000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "iProppi-Broker-Assistant/1.0" },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface SerieIndicatorResponse {
  serie?: Array<{ valor?: number; fecha?: string }>;
}

interface BoostrUfResponse {
  data?: { value?: number | string; date?: string };
}

async function fetchLiveUf(): Promise<UfResponseData | null> {
  // 1. findic.cl (muy rápido, datos oficiales Banco Central)
  const findic = await fetchWithTimeout<SerieIndicatorResponse>("https://findic.cl/api/uf", 4000);
  const findicItem = findic?.serie?.[0];
  if (typeof findicItem?.valor === "number" && findicItem.valor > 10000) {
    return {
      value: Number(findicItem.valor.toFixed(2)),
      date: String(findicItem.fecha || getTodayChile()).slice(0, 10),
      source: "findic.cl",
      isLive: true,
    };
  }

  // 2. api.boostr.cl (respaldo rápido)
  const boostr = await fetchWithTimeout<BoostrUfResponse>(
    "https://api.boostr.cl/economy/indicator/uf.json",
    4000
  );
  const boostrVal = Number(boostr?.data?.value);
  if (Number.isFinite(boostrVal) && boostrVal > 10000) {
    return {
      value: Number(boostrVal.toFixed(2)),
      date: String(boostr?.data?.date || getTodayChile()).slice(0, 10),
      source: "boostr.cl",
      isLive: true,
    };
  }

  // 3. mindicador.cl (respaldo adicional)
  const mindicador = await fetchWithTimeout<SerieIndicatorResponse>(
    "https://mindicador.cl/api/uf",
    4500
  );
  const mindItem = mindicador?.serie?.[0];
  if (typeof mindItem?.valor === "number" && mindItem.valor > 10000) {
    return {
      value: Number(mindItem.valor.toFixed(2)),
      date: String(mindItem.fecha || getTodayChile()).slice(0, 10),
      source: "mindicador.cl",
      isLive: true,
    };
  }

  return null;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const forceRefresh = searchParams.get("refresh") === "1";
  const todayChile = getTodayChile();

  if (!forceRefresh && cachedUf && cachedUf.chileDate === todayChile) {
    return NextResponse.json(cachedUf.data);
  }

  const live = await fetchLiveUf();
  if (live) {
    cachedUf = { chileDate: todayChile, data: live };
    return NextResponse.json(live);
  }

  return NextResponse.json({
    value: cachedUf?.data.value ?? FALLBACK_UF,
    date: cachedUf?.data.date ?? todayChile,
    source: "referencial",
    isLive: false,
  });
}
