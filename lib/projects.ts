import {
    CHILE_LOCATIONS_INDEX,
    CHILE_POIS,
    NearbyPoi,
    PoiCategory,
} from "./chile-pois";
import { geocodeWithGoogleChile } from "./google-maps";
import { recordUsage } from "./usage-tracker";
import { getAppKv, getServerSecret } from "./cf-env";
import type { ProjectUnitsSummary } from "./iproppi-units";
import bundledProjects from "../data/proyectos.json";

export interface RawProject {
    id: string;
    name: string;
    developer_name: string;
    location: string;
    google_maps_url?: string | null;
    image_url?: string | null;
    price_from_uf: string;
    promotion_price_from_uf?: string | null;
    delivery_type: string;
    expected_delivery_date?: string | null;
    stage_label?: string | null;
    bedrooms: number;
    bathrooms: number;
    usable_area_m2: string;
    reservation_clp: number;
    is_published: boolean;
    accepts_abono?: boolean;
    presentation?: {
        title?: string;
        view_url?: string;
        download_url?: string;
    } | null;
    extra_files?: Array<{
        id: string;
        title?: string;
        file_name?: string;
        view_url?: string;
        download_url?: string;
    }>;
}

export interface ProjectWithCoords extends RawProject {
    lat: number | null;
    lng: number | null;
    effective_price_uf: number;
    distance_km?: number;
    nearby_pois?: NearbyPoi[];
    bono_pie_pct?: number | null;
    aagg_years?: number | null;
    units_summary?: ProjectUnitsSummary | null;
}

export function normalizeText(text: string): string {
    return text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

export function extractCoordsFromMapsUrl(
    url?: string | null
): { lat: number; lng: number } | null {
    if (!url) return null;

    // Prioridad 1: Pin exacto del lugar (...!3d-33.4350716!4d-70.6571432)
    const bangMatch = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (bangMatch) {
        return { lat: parseFloat(bangMatch[1]), lng: parseFloat(bangMatch[2]) };
    }

    // Prioridad 2: Centro de cámara (.../@-33.4350671,-70.6597181,17z)
    const atMatch = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (atMatch) {
        return { lat: parseFloat(atMatch[1]), lng: parseFloat(atMatch[2]) };
    }

    return null;
}

export function haversineKm(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) ** 2;
    return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function parseStageConditions(stageLabel?: string | null): {
    bonoPiePct: number | null;
    aaggYears: number | null;
} {
    if (!stageLabel) return { bonoPiePct: null, aaggYears: null };
    const bpMatch = stageLabel.match(/bp\s*(\d+(?:[.,]\d+)?)/i);
    const aaggMatch = stageLabel.match(/aagg\s*(\d+)/i);
    return {
        bonoPiePct: bpMatch ? parseFloat(bpMatch[1].replace(",", ".")) : null,
        aaggYears: aaggMatch ? parseInt(aaggMatch[1], 10) : null,
    };
}

const IPROPPI_PROJECTS_URL =
    "https://soybroker-api-iproppi.onrender.com/apartments/projects/";
const LIVE_CATALOG_TTL_MS = 1000 * 60 * 30; // 30 minutos en memoria

export interface LiveProjectsResult {
    projects: ProjectWithCoords[];
    source: "iproppi_live" | "local_backup";
    syncedAt: string;
}

let liveCatalogCache: {
    expiresAt: number;
    result: LiveProjectsResult;
} | null = null;

function mapRawProjects(rawData: RawProject[]): ProjectWithCoords[] {
    return rawData
        .filter((p) => p.is_published)
        .map((p) => {
            const coords = extractCoordsFromMapsUrl(p.google_maps_url);
            const promo = p.promotion_price_from_uf
                ? parseFloat(p.promotion_price_from_uf)
                : null;
            const base = parseFloat(p.price_from_uf || "0");
            const { bonoPiePct, aaggYears } = parseStageConditions(p.stage_label);

            return {
                ...p,
                lat: coords?.lat ?? null,
                lng: coords?.lng ?? null,
                effective_price_uf: promo && promo > 0 ? promo : base,
                bono_pie_pct: bonoPiePct,
                aagg_years: aaggYears,
            };
        });
}

export function loadProjects(): ProjectWithCoords[] {
    return mapRawProjects(bundledProjects as unknown as RawProject[]);
}

const KV_CATALOG_KEY = "iproppi:projects:v1";

async function fetchAllProjectsFromIproppi(): Promise<RawProject[] | null> {
    try {
        const headers: Record<string, string> = {
            Accept: "application/json",
            "User-Agent": "iProppi-Broker-Assistant/1.0",
        };
        const token = getServerSecret("IPROPPI_API_TOKEN");
        if (token) {
            headers.Authorization = token.startsWith("Bearer ")
                ? token
                : `Bearer ${token}`;
        }

        const collected: RawProject[] = [];
        let nextUrl: string | null = IPROPPI_PROJECTS_URL;
        let safetyPages = 0;

        while (nextUrl && safetyPages < 10) {
            safetyPages += 1;
            const res = await fetchWithTimeout(
                nextUrl,
                { headers, cache: "no-store" },
                9000
            );
            if (!res.ok) return null;
            const data = (await res.json()) as
                | RawProject[]
                | { results?: RawProject[]; next?: string | null };
            if (Array.isArray(data)) {
                collected.push(...data);
                nextUrl = null;
            } else if (Array.isArray(data?.results)) {
                collected.push(...data.results);
                nextUrl = typeof data.next === "string" ? data.next : null;
            } else {
                return null;
            }
        }

        return collected.length > 0 ? collected : null;
    } catch {
        return null;
    }
}

export async function loadProjectsLive(options?: {
    forceRefresh?: boolean;
}): Promise<LiveProjectsResult> {
    if (
        !options?.forceRefresh &&
        liveCatalogCache &&
        liveCatalogCache.expiresAt > Date.now()
    ) {
        return liveCatalogCache.result;
    }

    const kv = getAppKv();
    const liveRaw = await fetchAllProjectsFromIproppi();
    const nowIso = new Date().toISOString();

    if (liveRaw && liveRaw.length > 0) {
        // Persistir respaldo actualizado en Cloudflare KV
        if (kv) {
            try {
                await kv.put(
                    KV_CATALOG_KEY,
                    JSON.stringify({ projects: liveRaw, syncedAt: nowIso })
                );
            } catch (err) {
                console.warn("No se pudo guardar catálogo en KV:", err);
            }
        }

        const result: LiveProjectsResult = {
            projects: mapRawProjects(liveRaw),
            source: "iproppi_live",
            syncedAt: nowIso,
        };
        liveCatalogCache = {
            expiresAt: Date.now() + LIVE_CATALOG_TTL_MS,
            result,
        };
        return result;
    }

    // Respaldo 1: último snapshot guardado en Cloudflare KV
    if (kv) {
        try {
            const rawKv = await kv.get(KV_CATALOG_KEY);
            if (rawKv) {
                const parsed = JSON.parse(rawKv);
                if (Array.isArray(parsed?.projects) && parsed.projects.length > 0) {
                    return {
                        projects: mapRawProjects(parsed.projects as RawProject[]),
                        source: "local_backup",
                        syncedAt: parsed.syncedAt || nowIso,
                    };
                }
            }
        } catch {
            // Continuar con respaldo estático empaquetado
        }
    }

    return {
        projects: loadProjects(),
        source: "local_backup",
        syncedAt: nowIso,
    };
}

async function fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number
): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...init, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

export async function geocodeLocationChile(
    query: string
): Promise<{ lat: number; lng: number; displayName: string } | null> {
    const normalized = normalizeText(query);
    if (!normalized) return null;

    // 1. Búsqueda instantánea en diccionario chileno local (comunas, sectores y metros)
    for (const entry of CHILE_LOCATIONS_INDEX) {
        if (entry.keys.some((k) => normalizeText(k) === normalized)) {
            await recordUsage("geocoding_local_hit", 1);
            return {
                lat: entry.lat,
                lng: entry.lng,
                displayName: entry.displayName,
            };
        }
    }

    // Coincidencia directa con estaciones de Metro de Santiago
    const cleanedMetro = normalized.replace(/^estacion\s+/, "").replace(/^metro\s+/, "");
    const metroMatch = CHILE_POIS.find(
        (p) =>
            p.category === "metro" &&
            (normalizeText(p.name) === normalized ||
                normalizeText(p.name).replace(/^metro\s+/, "") === cleanedMetro)
    );
    if (metroMatch) {
        await recordUsage("geocoding_local_hit", 1);
        return {
            lat: metroMatch.lat,
            lng: metroMatch.lng,
            displayName: `${metroMatch.name} (${metroMatch.subtitle || "Santiago"})`,
        };
    }

    // 1.5 Google Geocoding API (precisión exacta para calles, intersecciones y landmarks en Chile)
    const googleGeo = await geocodeWithGoogleChile(query);
    if (googleGeo) {
        return googleGeo;
    }

    // 2. Photon (Komoot/OSM) acotado a Chile — rápido y confiable
    try {
        const qWithChile = normalized.includes("chile") ? query : `${query}, Chile`;
        const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
            qWithChile
        )}&bbox=-75.7,-56.0,-66.4,-17.5&limit=1`;
        const res = await fetchWithTimeout(
            photonUrl,
            {
                headers: { "User-Agent": "iProppi-Broker-Assistant/1.0" },
                cache: "no-store",
            },
            4500
        );
        if (res.ok) {
            const data = (await res.json()) as {
                features?: Array<{
                    geometry?: { coordinates?: number[] };
                    properties?: {
                        name?: string;
                        street?: string;
                        district?: string;
                        city?: string;
                        state?: string;
                    };
                }>;
            };
            const feat = data?.features?.[0];
            if (feat?.geometry?.coordinates && feat.geometry.coordinates.length >= 2) {
                const [lng, lat] = feat.geometry.coordinates;
                const props = feat.properties || {};
                const parts = [props.name, props.street, props.district, props.city, props.state]
                    .filter(Boolean)
                    .filter((v, i, arr) => arr.indexOf(v) === i);
                return {
                    lat: Number(lat),
                    lng: Number(lng),
                    displayName: parts.join(", ") || query,
                };
            }
        }
    } catch {
        // Continuar con respaldo Nominatim
    }

    // 3. Respaldo Nominatim
    try {
        const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=cl&limit=1&q=${encodeURIComponent(
            query
        )}`;
        const res = await fetchWithTimeout(
            nomUrl,
            {
                headers: { "User-Agent": "iProppi-Broker-Assistant/1.0" },
                cache: "no-store",
            },
            4500
        );
        if (res.ok) {
            const results = (await res.json()) as Array<{
                lat: string;
                lon: string;
                display_name: string;
            }>;
            if (Array.isArray(results) && results.length > 0) {
                return {
                    lat: parseFloat(results[0].lat),
                    lng: parseFloat(results[0].lon),
                    displayName: results[0].display_name,
                };
            }
        }
    } catch {
        // Continuar con coincidencia parcial local
    }

    // 4. Respaldo por coincidencia parcial en comunas chilenas
    for (const entry of CHILE_LOCATIONS_INDEX) {
        if (
            entry.keys.some(
                (k) => normalized.includes(normalizeText(k)) || normalizeText(k).includes(normalized)
            )
        ) {
            return {
                lat: entry.lat,
                lng: entry.lng,
                displayName: entry.displayName,
            };
        }
    }

    return null;
}

const MAX_PER_CATEGORY: Record<PoiCategory, number> = {
    metro: 3,
    salud: 2,
    supermercado: 3,
    parque: 2,
    educacion: 2,
    comercio: 2,
};

const MAX_RADIUS_BY_CATEGORY_M: Record<PoiCategory, number> = {
    metro: 1800,
    salud: 2200,
    supermercado: 1600,
    parque: 1800,
    educacion: 2200,
    comercio: 2200,
};

export function findNearbyPois(lat: number, lng: number): NearbyPoi[] {
    const byCategory: Record<PoiCategory, NearbyPoi[]> = {
        metro: [],
        salud: [],
        supermercado: [],
        parque: [],
        educacion: [],
        comercio: [],
    };

    for (const poi of CHILE_POIS) {
        const distM = Math.round(haversineKm(lat, lng, poi.lat, poi.lng) * 1000);
        if (distM <= MAX_RADIUS_BY_CATEGORY_M[poi.category]) {
            byCategory[poi.category].push({
                ...poi,
                distance_m: distM,
                walk_min: Math.max(1, Math.round(distM / 80)),
            });
        }
    }

    const result: NearbyPoi[] = [];
    (Object.keys(byCategory) as PoiCategory[]).forEach((cat) => {
        const sorted = byCategory[cat].sort((a, b) => a.distance_m - b.distance_m);
        result.push(...sorted.slice(0, MAX_PER_CATEGORY[cat]));
    });

    return result.sort((a, b) => a.distance_m - b.distance_m);
}
