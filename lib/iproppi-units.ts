import { getServerSecret } from "./cf-env";

export interface RawApartmentUnit {
  id: string;
  project: string;
  code: string;
  floor: number | null;
  bedrooms: number;
  bathrooms: number;
  usable_area_m2: string;
  terrace_area_m2: string;
  orientation: string | null;
  is_available: boolean;
  price_uf: string;
  regular_price_uf?: string | null;
  reservation_clp?: number | null;
  parking_requirement?: string | null;
  storage_requirement?: string | null;
  sales_note?: string | null;
  promotion?: unknown;
}

export interface AvailableUnitSummary {
  id: string;
  code: string;
  floor: number | null;
  bedrooms: number;
  bathrooms: number;
  usable_area_m2: number;
  terrace_area_m2: number;
  orientation: string;
  price_uf: number;
  regular_price_uf: number | null;
  has_promotion: boolean;
  parking_requirement: string | null;
  storage_requirement: string | null;
  sales_note: string | null;
}

export interface TypologyBreakdown {
  label: string;
  bedrooms: number;
  bathrooms: number;
  count: number;
  min_uf: number;
}

export interface ProjectUnitsSummary {
  total_units: number;
  available_count: number;
  matching_count: number;
  min_matching_uf: number | null;
  max_matching_uf: number | null;
  typologies: TypologyBreakdown[];
  matching_units: AvailableUnitSummary[];
  fetched_live: boolean;
}

const IPROPPI_BASE = "https://soybroker-api-iproppi.onrender.com";
const CACHE_TTL_MS = 1000 * 60 * 15; // 15 minutos en memoria

const UNITS_CACHE = new Map<
  string,
  { expiresAt: number; totalUnits: number; units: RawApartmentUnit[] }
>();

export function clearUnitsCache(): void {
  UNITS_CACHE.clear();
}

async function fetchProjectRawUnits(
  projectId: string
): Promise<{ totalUnits: number; units: RawApartmentUnit[]; ok: boolean }> {
  const cached = UNITS_CACHE.get(projectId);
  if (cached && cached.expiresAt > Date.now()) {
    return { totalUnits: cached.totalUnits, units: cached.units, ok: true };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    const token = getServerSecret("IPROPPI_API_TOKEN");
    if (token) {
      headers.Authorization = token.startsWith("Bearer ")
        ? token
        : `Bearer ${token}`;
    }

    const url = `${IPROPPI_BASE}/apartments/projects/${encodeURIComponent(
      projectId
    )}/apartments/?page_size=500`;

    const res = await fetch(url, {
      headers,
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return { totalUnits: 0, units: [], ok: false };
    }

    const data = (await res.json()) as
      | { results?: RawApartmentUnit[]; count?: number }
      | RawApartmentUnit[];
    const results: RawApartmentUnit[] = Array.isArray(data)
      ? data
      : Array.isArray(data?.results)
      ? data.results
      : [];
    const totalUnits =
      !Array.isArray(data) && typeof data?.count === "number"
        ? data.count
        : results.length;

    UNITS_CACHE.set(projectId, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      totalUnits,
      units: results,
    });

    return { totalUnits, units: results, ok: true };
  } catch {
    return { totalUnits: 0, units: [], ok: false };
  }
}

function formatTypologyLabel(bedrooms: number, bathrooms: number): string {
  if (bedrooms === 0) return `Studio / ${bathrooms}B`;
  return `${bedrooms}D / ${bathrooms}B`;
}

export async function getProjectUnitsSummary(
  projectId: string,
  filters?: { maxUf?: number | null; bedrooms?: string | number | null }
): Promise<ProjectUnitsSummary | null> {
  const { totalUnits, units, ok } = await fetchProjectRawUnits(projectId);
  if (!ok) return null;

  const available = units.filter((u) => u.is_available);

  const normalizedAvailable: AvailableUnitSummary[] = available
    .map((u) => {
      const priceUf = parseFloat(u.price_uf || "0");
      const regularUf = u.regular_price_uf
        ? parseFloat(u.regular_price_uf)
        : null;
      return {
        id: u.id,
        code: u.code || "S/N",
        floor: typeof u.floor === "number" ? u.floor : null,
        bedrooms: Math.round(Number(u.bedrooms || 0)),
        bathrooms: Math.round(Number(u.bathrooms || 1)),
        usable_area_m2: parseFloat(u.usable_area_m2 || "0"),
        terrace_area_m2: parseFloat(u.terrace_area_m2 || "0"),
        orientation: u.orientation?.trim() || "Sin especificar",
        price_uf: Number.isFinite(priceUf) ? priceUf : 0,
        regular_price_uf:
          regularUf && Number.isFinite(regularUf) ? regularUf : null,
        has_promotion: Boolean(
          u.promotion || (regularUf && priceUf > 0 && priceUf < regularUf)
        ),
        parking_requirement: u.parking_requirement || null,
        storage_requirement: u.storage_requirement || null,
        sales_note: u.sales_note?.trim() || null,
      };
    })
    .filter((u) => u.price_uf > 0)
    .sort((a, b) => a.price_uf - b.price_uf);

  // Filtrar unidades disponibles según presupuesto UF y dormitorios solicitados
  const matching = normalizedAvailable.filter((u) => {
    if (filters?.maxUf && Number(filters.maxUf) > 0 && u.price_uf > Number(filters.maxUf)) {
      return false;
    }
    if (
      filters?.bedrooms !== undefined &&
      filters?.bedrooms !== null &&
      filters?.bedrooms !== "" &&
      filters?.bedrooms !== "all"
    ) {
      const targetBed = Number(filters.bedrooms);
      if (!Number.isNaN(targetBed)) {
        const okBed = targetBed >= 2 ? u.bedrooms >= 2 : u.bedrooms === targetBed;
        if (!okBed) return false;
      }
    }
    return true;
  });

  // Agrupar tipologías sobre las unidades disponibles (mostrando stock real por tipología)
  const typologyMap = new Map<string, TypologyBreakdown>();
  for (const u of normalizedAvailable) {
    const key = `${u.bedrooms}-${u.bathrooms}`;
    const existing = typologyMap.get(key);
    if (existing) {
      existing.count += 1;
      existing.min_uf = Math.min(existing.min_uf, u.price_uf);
    } else {
      typologyMap.set(key, {
        label: formatTypologyLabel(u.bedrooms, u.bathrooms),
        bedrooms: u.bedrooms,
        bathrooms: u.bathrooms,
        count: 1,
        min_uf: u.price_uf,
      });
    }
  }

  const typologies = Array.from(typologyMap.values()).sort(
    (a, b) => a.bedrooms - b.bedrooms || a.bathrooms - b.bathrooms
  );

  const matchingPrices = matching.map((u) => u.price_uf);

  return {
    total_units: totalUnits,
    available_count: normalizedAvailable.length,
    matching_count: matching.length,
    min_matching_uf: matchingPrices.length ? Math.min(...matchingPrices) : null,
    max_matching_uf: matchingPrices.length ? Math.max(...matchingPrices) : null,
    typologies,
    matching_units: matching.slice(0, 40),
    fetched_live: true,
  };
}
