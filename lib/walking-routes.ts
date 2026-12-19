import { NearbyPoi } from "./chile-pois";
import { haversineKm } from "./projects";

const OSRM_FOOT_BASE = "https://routing.openstreetmap.de/routed-foot";
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 horas

export interface WalkingRouteResult {
  path: Array<{ lat: number; lng: number }>;
  distance_m: number;
  walk_min: number;
  isStreetRoute: boolean;
}

const ROUTE_CACHE = new Map<
  string,
  { expiresAt: number; data: WalkingRouteResult }
>();

const TABLE_CACHE = new Map<
  string,
  {
    expiresAt: number;
    byPoiId: Record<string, { distance_m: number; walk_min: number }>;
  }
>();

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T | null> {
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

interface OsrmTableResponse {
  distances?: Array<Array<number | null>>;
  durations?: Array<Array<number | null>>;
}

interface OsrmRouteResponse {
  routes?: Array<{
    distance?: number;
    duration?: number;
    geometry?: { coordinates?: Array<[number, number]> };
  }>;
}

/**
 * Calcula las distancias y tiempos reales caminando por calle desde un proyecto
 * hacia todos sus puntos de interés cercanos en una sola llamada OSRM Table.
 */
export async function enrichPoisWithWalkingDistances(
  originLat: number,
  originLng: number,
  pois: NearbyPoi[]
): Promise<NearbyPoi[]> {
  if (pois.length === 0) return pois;

  const cacheKey = `${originLat.toFixed(4)},${originLng.toFixed(4)}:${pois
    .map((p) => p.id)
    .sort()
    .join("|")}`;

  const cached = TABLE_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return pois
      .map((p) => {
        const hit = cached.byPoiId[p.id];
        return hit
          ? {
              ...p,
              distance_m: hit.distance_m,
              walk_min: hit.walk_min,
              is_street_distance: true,
            }
          : p;
      })
      .sort((a, b) => a.distance_m - b.distance_m);
  }

  // OSRM espera formato lon,lat separados por ;
  const coordsList = [
    `${originLng.toFixed(6)},${originLat.toFixed(6)}`,
    ...pois.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`),
  ];

  const url = `${OSRM_FOOT_BASE}/table/v1/foot/${coordsList.join(
    ";"
  )}?sources=0&annotations=distance,duration`;

  let data = await fetchJsonWithTimeout<OsrmTableResponse>(url, 4500);
  if (!data?.distances?.[0]) {
    await new Promise((r) => setTimeout(r, 350));
    data = await fetchJsonWithTimeout<OsrmTableResponse>(url, 4500);
  }
  const distances: Array<number | null> | undefined = data?.distances?.[0];
  const durations: Array<number | null> | undefined = data?.durations?.[0];

  if (!Array.isArray(distances) || distances.length !== pois.length + 1) {
    return pois;
  }

  const byPoiId: Record<string, { distance_m: number; walk_min: number }> = {};

  const updated = pois.map((poi, idx) => {
    const d = distances[idx + 1];
    const t = durations?.[idx + 1];
    if (typeof d === "number" && Number.isFinite(d) && d > 0) {
      const distance_m = Math.round(d);
      const walk_min =
        typeof t === "number" && Number.isFinite(t) && t > 0
          ? Math.max(1, Math.round(t / 60))
          : Math.max(1, Math.round(distance_m / 78));

      byPoiId[poi.id] = { distance_m, walk_min };
      return {
        ...poi,
        distance_m,
        walk_min,
        is_street_distance: true,
      };
    }
    return poi;
  });

  TABLE_CACHE.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    byPoiId,
  });

  return updated.sort((a, b) => a.distance_m - b.distance_m);
}

/**
 * Obtiene la polilínea peatonal exacta por calle entre dos coordenadas.
 */
export async function getWalkingRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): Promise<WalkingRouteResult> {
  const key = `${fromLat.toFixed(5)},${fromLng.toFixed(5)}->${toLat.toFixed(
    5
  )},${toLng.toFixed(5)}`;

  const cached = ROUTE_CACHE.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const url = `${OSRM_FOOT_BASE}/route/v1/foot/${fromLng.toFixed(
    6
  )},${fromLat.toFixed(6)};${toLng.toFixed(6)},${toLat.toFixed(
    6
  )}?overview=full&geometries=geojson`;

  const data = await fetchJsonWithTimeout<OsrmRouteResponse>(url, 5000);
  const route = data?.routes?.[0];
  const coords: Array<[number, number]> | undefined =
    route?.geometry?.coordinates;

  if (
    Array.isArray(coords) &&
    coords.length >= 2 &&
    typeof route?.distance === "number"
  ) {
    const distance_m = Math.round(route.distance);
    const walk_min =
      typeof route.duration === "number" && route.duration > 0
        ? Math.max(1, Math.round(route.duration / 60))
        : Math.max(1, Math.round(distance_m / 78));

    const result: WalkingRouteResult = {
      path: coords.map(([lng, lat]) => ({ lat, lng })),
      distance_m,
      walk_min,
      isStreetRoute: true,
    };

    ROUTE_CACHE.set(key, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: result,
    });
    return result;
  }

  // Respaldo seguro en caso de caída temporal de OSRM
  const fallbackDistM = Math.round(
    haversineKm(fromLat, fromLng, toLat, toLng) * 1000
  );
  return {
    path: [
      { lat: fromLat, lng: fromLng },
      { lat: toLat, lng: toLng },
    ],
    distance_m: fallbackDistM,
    walk_min: Math.max(1, Math.round(fallbackDistM / 78)),
    isStreetRoute: false,
  };
}
