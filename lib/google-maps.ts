import { NearbyPoi, PoiCategory } from "./chile-pois";
import { haversineKm } from "./projects";
import { recordUsage } from "./usage-tracker";
import { getServerSecret } from "./cf-env";

interface GooglePlaceItem {
  id?: string;
  displayName?: { text?: string };
  location?: { latitude?: number; longitude?: number };
  primaryTypeDisplayName?: { text?: string };
  primaryType?: string;
  shortFormattedAddress?: string;
}

const PLACES_CACHE = new Map<string, { expiresAt: number; pois: NearbyPoi[] }>();
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 horas en memoria

export function getGoogleMapsServerKey(): string | null {
  const key =
    getServerSecret("GOOGLE_MAPS_API_KEY") ||
    getServerSecret("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY");
  if (!key) return null;
  return key.length >= 20 ? key : null;
}

export async function geocodeWithGoogleChile(
  query: string
): Promise<{ lat: number; lng: number; displayName: string } | null> {
  const apiKey = getGoogleMapsServerKey();
  if (!apiKey) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
      query
    )}&components=country:CL&language=es&key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);
    await recordUsage("geocoding", 1);

    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: string;
      results?: Array<{
        formatted_address?: string;
        geometry?: { location?: { lat?: number; lng?: number } };
      }>;
    };
    if (data.status !== "OK" || !data.results?.length) return null;

    const top = data.results[0];
    const loc = top.geometry?.location;
    if (typeof loc?.lat !== "number" || typeof loc?.lng !== "number") return null;

    return {
      lat: loc.lat,
      lng: loc.lng,
      displayName: top.formatted_address || query,
    };
  } catch {
    return null;
  }
}

const CATEGORY_QUERIES: Array<{
  category: PoiCategory;
  useIncludedTypes?: boolean;
  types: string[];
  radiusM: number;
  maxResults: number;
  rankPreference: "DISTANCE" | "POPULARITY";
}> = [
  {
    category: "metro",
    useIncludedTypes: true,
    types: ["subway_station", "train_station"],
    radiusM: 2200,
    maxResults: 5,
    rankPreference: "DISTANCE",
  },
  {
    category: "salud",
    types: ["hospital"],
    radiusM: 2500,
    maxResults: 3,
    rankPreference: "POPULARITY",
  },
  {
    category: "supermercado",
    types: ["supermarket"],
    radiusM: 1100,
    maxResults: 3,
    rankPreference: "POPULARITY",
  },
  {
    category: "parque",
    types: ["park"],
    radiusM: 1400,
    maxResults: 3,
    rankPreference: "POPULARITY",
  },
  {
    category: "educacion",
    types: ["university"],
    radiusM: 2000,
    maxResults: 2,
    rankPreference: "POPULARITY",
  },
  {
    category: "comercio",
    types: ["shopping_mall"],
    radiusM: 2200,
    maxResults: 2,
    rankPreference: "POPULARITY",
  },
];

async function searchPlacesCategory(
  apiKey: string,
  lat: number,
  lng: number,
  cfg: (typeof CATEGORY_QUERIES)[number]
): Promise<NearbyPoi[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(
      "https://places.googleapis.com/v1/places:searchNearby",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          // Solo campos Pro (sin rating/userRatingCount) => 5.000 consultas gratis/mes
          "X-Goog-FieldMask":
            "places.id,places.displayName,places.location,places.primaryType,places.primaryTypeDisplayName,places.shortFormattedAddress",
        },
        body: JSON.stringify({
          ...(cfg.useIncludedTypes
            ? { includedTypes: cfg.types }
            : { includedPrimaryTypes: cfg.types }),
          maxResultCount: cfg.maxResults,
          rankPreference: cfg.rankPreference,
          languageCode: "es",
          locationRestriction: {
            circle: {
              center: { latitude: lat, longitude: lng },
              radius: cfg.radiusM,
            },
          },
        }),
        cache: "no-store",
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    await recordUsage("places", 1);

    if (!res.ok) return [];
    const data = (await res.json()) as { places?: GooglePlaceItem[] };
    const places: GooglePlaceItem[] = data.places || [];

    return places
      .filter((p) => {
        const name = p.displayName?.text;
        if (!name) return false;
        if (
          typeof p.location?.latitude !== "number" ||
          typeof p.location?.longitude !== "number"
        ) {
          return false;
        }
        // Excluir cocheras / talleres de metro que no son estaciones de pasajeros
        if (cfg.category === "metro" && /\btalleres?\b/i.test(name)) {
          return false;
        }
        return true;
      })
      .map((p) => {
        const pLat = p.location!.latitude!;
        const pLng = p.location!.longitude!;
        const distM = Math.round(haversineKm(lat, lng, pLat, pLng) * 1000);
        const rawName = p.displayName!.text!.trim();
        const displayName =
          cfg.category === "metro" &&
          !/^(metro|estaci[oó]n|tren)\b/i.test(rawName)
            ? `Metro ${rawName}`
            : rawName;
        return {
          id: `g-${cfg.category}-${p.id || `${pLat.toFixed(4)}-${pLng.toFixed(4)}`}`,
          name: displayName,
          category: cfg.category,
          lat: pLat,
          lng: pLng,
          subtitle: p.primaryTypeDisplayName?.text || undefined,
          distance_m: distM,
          walk_min: Math.max(1, Math.round(distM / 80)),
          address: p.shortFormattedAddress,
          source: "google" as const,
        };
      });
  } catch {
    return [];
  }
}

export async function fetchGoogleNearbyPois(
  lat: number,
  lng: number,
  fallbackLocalPois: NearbyPoi[] = []
): Promise<{ pois: NearbyPoi[]; usedGoogle: boolean }> {
  const apiKey = getGoogleMapsServerKey();
  if (!apiKey) {
    return { pois: fallbackLocalPois, usedGoogle: false };
  }

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = PLACES_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    await recordUsage("places_cache_hit", CATEGORY_QUERIES.length);
    return { pois: cached.pois, usedGoogle: true };
  }

  const resultsPerCategory = await Promise.all(
    CATEGORY_QUERIES.map((cfg) => searchPlacesCategory(apiKey, lat, lng, cfg))
  );

  const googlePois = resultsPerCategory.flat();
  if (googlePois.length === 0) {
    return { pois: fallbackLocalPois, usedGoogle: false };
  }

  // Deduplicar por nombre/cercanía y complementar con estaciones de Metro locales si faltan o están más cerca
  const merged: NearbyPoi[] = [];
  const seen = new Set<string>();

  const normalizePoiKey = (cat: PoiCategory, name: string) =>
    `${cat}:${name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/^metro\s+/, "")
      .replace(/\bl[1-6]a?\b/g, "")
      .replace(/\s+/g, " ")
      .trim()}`;

  for (const poi of googlePois) {
    const key = normalizePoiKey(poi.category, poi.name);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(poi);
    }
  }

  // Asegurar que ninguna estación de Metro cercana del catálogo chileno se pierda
  const localMetros = fallbackLocalPois.filter((p) => p.category === "metro");
  for (const localMetro of localMetros) {
    const key = normalizePoiKey("metro", localMetro.name);
    const tooCloseToExisting = merged.some(
      (m) =>
        m.category === "metro" &&
        haversineKm(m.lat, m.lng, localMetro.lat, localMetro.lng) < 0.18
    );
    if (!seen.has(key) && !tooCloseToExisting) {
      seen.add(key);
      merged.push({ ...localMetro, source: "local" });
    }
  }

  const googleCatsPresent = new Set(merged.map((p) => p.category));
  for (const localPoi of fallbackLocalPois) {
    if (!googleCatsPresent.has(localPoi.category)) {
      merged.push({ ...localPoi, source: "local" });
    }
  }

  merged.sort((a, b) => a.distance_m - b.distance_m);
  PLACES_CACHE.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    pois: merged,
  });

  return { pois: merged, usedGoogle: true };
}
