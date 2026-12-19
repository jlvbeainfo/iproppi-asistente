"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ExternalLink,
  FileText,
  Footprints,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  TrainFront,
  X,
} from "lucide-react";
import { POI_CATEGORY_META, PoiCategory, NearbyPoi } from "@/lib/chile-pois";
import type { RecommendationItem } from "@/lib/types";

interface FocusedPoiTarget {
  poi: NearbyPoi;
  projectId: string;
  projectName: string;
  rank: number;
}

interface ActiveRouteInfo {
  poi: NearbyPoi;
  projectId: string;
  projectName: string;
  rank: number;
  distance_m: number;
  walk_min: number;
  isStreetRoute: boolean;
  loading: boolean;
}

interface GoogleRecommendationsMapProps {
  apiKey: string;
  recommendations: RecommendationItem[];
  targetCoords?: { lat: number; lng: number } | null;
  resolvedLocation?: string;
  radiusKm?: number;
  selectedProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  focusedPoi?: FocusedPoiTarget | null;
  onFocusPoi?: (target: FocusedPoiTarget) => void;
  onClearFocusedPoi?: () => void;
  onAuthFallback?: () => void;
  onMapLoaded?: () => void;
}

const RANK_COLORS: Record<number, { bg: string; ring: string; badge: string }> = {
  1: {
    bg: "#10b981",
    ring: "rgba(16,185,129,0.32)",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  },
  2: {
    bg: "#3b82f6",
    ring: "rgba(59,130,246,0.32)",
    badge: "bg-blue-500/15 text-blue-300 border-blue-500/40",
  },
  3: {
    bg: "#f59e0b",
    ring: "rgba(245,158,11,0.32)",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  },
};

const ALL_CATEGORIES: PoiCategory[] = [
  "metro",
  "salud",
  "supermercado",
  "parque",
  "educacion",
  "comercio",
];

const PRIORITY_CATS: PoiCategory[] = [
  "metro",
  "supermercado",
  "salud",
  "parque",
  "educacion",
  "comercio",
];

const METRO_LEGEND = [
  { id: "L1", color: "#e11d48" },
  { id: "L2", color: "#eab308" },
  { id: "L3", color: "#92400e" },
  { id: "L4", color: "#2563eb" },
  { id: "L4A", color: "#0ea5e9" },
  { id: "L5", color: "#16a34a" },
  { id: "L6", color: "#9333ea" },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GoogleNamespace = any;

declare global {
  interface Window {
    google?: GoogleNamespace;
    gm_authFailure?: () => void;
  }
}

let googleMapsScriptPromise: Promise<GoogleNamespace> | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<GoogleNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser only"));
  }
  if (window.google?.maps?.Map && window.google?.maps?.OverlayView) {
    return Promise.resolve(window.google);
  }
  if (googleMapsScriptPromise) {
    return googleMapsScriptPromise;
  }

  googleMapsScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-google-maps-loader="true"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(window.google));
      existing.addEventListener("error", () =>
        reject(new Error("No se pudo cargar Google Maps JS"))
      );
      return;
    }

    const script = document.createElement("script");
    script.dataset.googleMapsLoader = "true";
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=weekly&language=es&region=CL`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.maps) {
        resolve(window.google);
      } else {
        reject(new Error("Google Maps no se inicializó"));
      }
    };
    script.onerror = () => {
      googleMapsScriptPromise = null;
      reject(new Error("Error cargando Google Maps JS"));
    };
    document.head.appendChild(script);
  });

  return googleMapsScriptPromise;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatDist(m: number): string {
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

function getPrioritizedPois(pois: NearbyPoi[] | undefined, max = 6): NearbyPoi[] {
  if (!pois?.length) return [];
  const picked: NearbyPoi[] = [];
  for (const cat of PRIORITY_CATS) {
    const match = pois.find((p) => p.category === cat);
    if (match) picked.push(match);
    if (picked.length >= max) break;
  }
  if (picked.length < max) {
    for (const p of pois) {
      if (!picked.some((x) => x.id === p.id)) {
        picked.push(p);
        if (picked.length >= max) break;
      }
    }
  }
  return picked;
}

function createHtmlOverlay(
  google: GoogleNamespace,
  position: { lat: number; lng: number },
  html: string,
  options: {
    zIndex: number;
    hoverZIndex?: number;
    anchorBottom?: boolean;
    onClick?: () => void;
  }
) {
  class HtmlMarkerOverlay extends google.maps.OverlayView {
    private div: HTMLDivElement | null = null;

    onAdd() {
      const div = document.createElement("div");
      div.style.position = "absolute";
      div.style.cursor = options.onClick ? "pointer" : "default";
      div.style.zIndex = String(options.zIndex);
      div.style.userSelect = "none";
      div.innerHTML = html;

      if (options.hoverZIndex) {
        div.addEventListener("mouseenter", () => {
          div.style.zIndex = String(options.hoverZIndex);
        });
        div.addEventListener("mouseleave", () => {
          div.style.zIndex = String(options.zIndex);
        });
      }

      if (options.onClick) {
        div.addEventListener("click", (e) => {
          e.stopPropagation();
          options.onClick?.();
        });
      }

      this.div = div;
      const panes = this.getPanes();
      panes?.overlayMouseTarget?.appendChild(div);
    }

    draw() {
      if (!this.div) return;
      const projection = this.getProjection();
      if (!projection) return;
      const point = projection.fromLatLngToDivPixel(
        new google.maps.LatLng(position.lat, position.lng)
      );
      if (!point) return;

      this.div.style.left = `${point.x}px`;
      this.div.style.top = `${point.y}px`;
      this.div.style.transform = options.anchorBottom
        ? "translate(-50%, -100%)"
        : "translate(-50%, -50%)";
    }

    onRemove() {
      if (this.div?.parentNode) {
        this.div.parentNode.removeChild(this.div);
      }
      this.div = null;
    }
  }

  return new HtmlMarkerOverlay();
}

export default function GoogleRecommendationsMap({
  apiKey,
  recommendations,
  targetCoords,
  resolvedLocation,
  radiusKm = 5,
  selectedProjectId,
  onSelectProject,
  focusedPoi,
  onFocusPoi,
  onClearFocusedPoi,
  onAuthFallback,
  onMapLoaded,
}: GoogleRecommendationsMapProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleNamespace>(null);
  const googleRef = useRef<GoogleNamespace>(null);
  const transitLayerRef = useRef<GoogleNamespace>(null);
  const overlaysRef = useRef<GoogleNamespace[]>([]);
  const routeAbortRef = useRef<AbortController | null>(null);

  const callbacksRef = useRef({
    onSelectProject,
    onFocusPoi,
    onClearFocusedPoi,
    onAuthFallback,
    onMapLoaded,
  });
  callbacksRef.current = {
    onSelectProject,
    onFocusPoi,
    onClearFocusedPoi,
    onAuthFallback,
    onMapLoaded,
  };

  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [streetViewActive, setStreetViewActive] = useState(false);
  const [showCustomPoiPins, setShowCustomPoiPins] = useState(false);
  const [activeRoute, setActiveRoute] = useState<ActiveRouteInfo | null>(null);
  const [showAllPanelUnits, setShowAllPanelUnits] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMetroLines, setShowMetroLines] = useState(false);

  const [enabledCategories, setEnabledCategories] = useState<
    Record<PoiCategory, boolean>
  >({
    metro: true,
    salud: true,
    supermercado: true,
    parque: true,
    educacion: true,
    comercio: true,
  });

  const mappableRecs = useMemo(
    () =>
      recommendations.filter(
        (r) => r.project && r.project.lat !== null && r.project.lng !== null
      ),
    [recommendations]
  );

  const selectedRec = useMemo(
    () =>
      selectedProjectId
        ? mappableRecs.find((r) => r.id === selectedProjectId) ?? null
        : null,
    [mappableRecs, selectedProjectId]
  );

  const visiblePois = useMemo(() => {
    const scopeRecs = selectedProjectId
      ? mappableRecs.filter((r) => r.id === selectedProjectId)
      : mappableRecs;

    const poiMap = new Map<
      string,
      {
        poi: NearbyPoi;
        projectId: string;
        projectName: string;
        rank: number;
      }
    >();

    for (const rec of scopeRecs) {
      const proj = rec.project!;
      for (const poi of proj.nearby_pois || []) {
        if (!enabledCategories[poi.category]) continue;
        if (!poiMap.has(poi.id)) {
          poiMap.set(poi.id, {
            poi,
            projectId: rec.id,
            projectName: proj.name,
            rank: rec.rank,
          });
        }
      }
    }

    return Array.from(poiMap.values());
  }, [mappableRecs, selectedProjectId, enabledCategories]);

  const categoryCounts = useMemo(() => {
    const counts: Record<PoiCategory, Set<string>> = {
      metro: new Set(),
      salud: new Set(),
      supermercado: new Set(),
      parque: new Set(),
      educacion: new Set(),
      comercio: new Set(),
    };
    const scopeRecs = selectedProjectId
      ? mappableRecs.filter((r) => r.id === selectedProjectId)
      : mappableRecs;

    for (const rec of scopeRecs) {
      for (const poi of rec.project?.nearby_pois || []) {
        counts[poi.category].add(poi.id);
      }
    }
    return {
      metro: counts.metro.size,
      salud: counts.salud.size,
      supermercado: counts.supermercado.size,
      parque: counts.parque.size,
      educacion: counts.educacion.size,
      comercio: counts.comercio.size,
    };
  }, [mappableRecs, selectedProjectId]);

  function toggleCategory(cat: PoiCategory) {
    setEnabledCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  }

  const openStreetViewAt = useCallback((lat: number, lng: number) => {
    const map = mapRef.current;
    const google = googleRef.current;
    if (!map || !google) return;

    const svService = new google.maps.StreetViewService();
    const panorama = map.getStreetView();
    svService.getPanorama(
      { location: { lat, lng }, radius: 120 },
      (data: GoogleNamespace, status: string) => {
        if (status === "OK" && data?.location?.latLng) {
          panorama.setPano(data.location.pano);
          panorama.setPov({ heading: 0, pitch: 5 });
          panorama.setVisible(true);
          setStreetViewActive(true);
        } else {
          panorama.setPosition({ lat, lng });
          panorama.setVisible(true);
          setStreetViewActive(true);
        }
      }
    );
  }, []);

  const closeStreetView = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getStreetView().setVisible(false);
    setStreetViewActive(false);
  }, []);

  // Resetear toggle de unidades al cambiar proyecto seleccionado
  useEffect(() => {
    setShowAllPanelUnits(false);
  }, [selectedProjectId]);

  // Sincronizar estado de pantalla completa (incluyendo tecla Esc)
  useEffect(() => {
    const onFsChange = () => {
      const active = document.fullscreenElement === sectionRef.current;
      setIsFullscreen(active);
      // Avisar a Google Maps que recalcule dimensiones
      if (mapRef.current && googleRef.current?.maps?.event) {
        setTimeout(() => {
          googleRef.current.maps.event.trigger(mapRef.current, "resize");
        }, 120);
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = sectionRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Silencioso si el navegador bloquea fullscreen
    }
  }, []);

  // Cargar e inicializar Google Maps una sola vez
  useEffect(() => {
    let cancelled = false;

    window.gm_authFailure = () => {
      if (!cancelled) {
        setLoadError("Google Maps rechazó la API Key.");
        callbacksRef.current.onAuthFallback?.();
      }
    };

    loadGoogleMapsScript(apiKey)
      .then((google) => {
        if (cancelled || !containerRef.current || mapRef.current) return;
        googleRef.current = google;

        const initialLat =
          targetCoords?.lat ?? mappableRecs[0]?.project?.lat ?? -33.4489;
        const initialLng =
          targetCoords?.lng ?? mappableRecs[0]?.project?.lng ?? -70.6693;

        const map = new google.maps.Map(containerRef.current, {
          center: { lat: initialLat, lng: initialLng },
          zoom: 14,
          mapTypeControl: true,
          streetViewControl: true,
          // Desactivamos el fullscreen interno de Google porque solo expande el mapa y oculta el panel derecho;
          // en su lugar usamos nuestro botón de pantalla completa sobre todo el contenedor (mapa + panel).
          fullscreenControl: false,
          zoomControl: true,
          gestureHandling: "greedy",
          clickableIcons: true,
        });

        const panorama = map.getStreetView();
        panorama.addListener("visible_changed", () => {
          setStreetViewActive(Boolean(panorama.getVisible()));
        });

        mapRef.current = map;
        transitLayerRef.current = new google.maps.TransitLayer();
        setReady(true);

        // Registrar 1 carga real de Google Maps JS (Dynamic Maps)
        fetch("/api/usage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ event: "maps_js", count: 1 }),
        })
          .then(() => callbacksRef.current.onMapLoaded?.())
          .catch(() => {});
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Error cargando Google Maps"
          );
          callbacksRef.current.onAuthFallback?.();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [apiKey]);

  // Activar o desactivar la capa oficial de líneas de Metro / transporte de Google Maps (0 costo extra)
  useEffect(() => {
    if (!ready || !mapRef.current || !transitLayerRef.current) return;
    transitLayerRef.current.setMap(showMetroLines ? mapRef.current : null);
  }, [ready, showMetroLines]);

  // Renderizar marcadores y rutas peatonales (sin tarjetas flotantes sobre el mapa)
  useEffect(() => {
    const map = mapRef.current;
    const google = googleRef.current;
    if (!ready || !map || !google) return;

    routeAbortRef.current?.abort();
    const routeController = new AbortController();
    routeAbortRef.current = routeController;

    for (const ov of overlaysRef.current) {
      ov.setMap(null);
    }
    overlaysRef.current = [];

    const bounds = new google.maps.LatLngBounds();
    let hasBounds = false;
    const addBound = (lat: number, lng: number) => {
      bounds.extend({ lat, lng });
      hasBounds = true;
    };

    // Encuadra en un solo movimiento suave sin pasarse de zoom ni rebotar hacia afuera
    const smoothFitBounds = (
      targetBounds: GoogleNamespace,
      padding = 72,
      maxZoom = 16
    ) => {
      map.setOptions({ maxZoom });
      map.fitBounds(targetBounds, padding);
      google.maps.event.addListenerOnce(map, "idle", () => {
        map.setOptions({ maxZoom: null });
      });
    };

    // 1. Punto de referencia y radio de búsqueda
    if (targetCoords) {
      const circle = new google.maps.Circle({
        map,
        center: targetCoords,
        radius: Math.min(radiusKm, 25) * 1000,
        strokeColor: "#10b981",
        strokeOpacity: 0.5,
        strokeWeight: 1.5,
        fillColor: "#10b981",
        fillOpacity: 0.04,
        clickable: false,
      });
      overlaysRef.current.push(circle);

      const refOverlay = createHtmlOverlay(
        google,
        targetCoords,
        `<div title="${escapeHtml(
          resolvedLocation || "Ubicación buscada"
        )}" style="width:24px;height:24px;border-radius:9999px;background:#0f172a;border:2px solid #34d399;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,0.45);font-size:11px;">📍</div>`,
        { zIndex: 100 }
      );
      refOverlay.setMap(map);
      overlaysRef.current.push(refOverlay);

      if (!selectedProjectId) {
        addBound(targetCoords.lat, targetCoords.lng);
      }
    }

    // 2. Rutas peatonales opcionales y pines extra si se activa "Resaltar distancias"
    if (showCustomPoiPins && selectedRec?.project?.lat && selectedRec?.project?.lng) {
      const originLat = selectedRec.project.lat;
      const originLng = selectedRec.project.lng;
      const highlightedByCat = new Map<PoiCategory, NearbyPoi>();
      for (const { poi } of visiblePois) {
        if (!highlightedByCat.has(poi.category)) {
          highlightedByCat.set(poi.category, poi);
        }
      }

      highlightedByCat.forEach((poi) => {
        const meta = POI_CATEGORY_META[poi.category];
        fetch(
          `/api/route?fromLat=${originLat}&fromLng=${originLng}&toLat=${poi.lat}&toLng=${poi.lng}`,
          { signal: routeController.signal }
        )
          .then((r) =>
            r.ok
              ? (r.json() as Promise<{
                  path?: Array<{ lat: number; lng: number }>;
                }>)
              : null
          )
          .then((routeData) => {
            if (routeController.signal.aborted || !routeData?.path?.length) return;
            const outline = new google.maps.Polyline({
              map,
              path: routeData.path,
              strokeColor: "#ffffff",
              strokeOpacity: 0.8,
              strokeWeight: 5,
              clickable: false,
            });
            const streetLine = new google.maps.Polyline({
              map,
              path: routeData.path,
              strokeColor: meta.color,
              strokeOpacity: 0.9,
              strokeWeight: 3,
              clickable: false,
            });
            overlaysRef.current.push(outline, streetLine);
          })
          .catch(() => {});
      });
    }

    if (showCustomPoiPins) {
      for (const item of visiblePois) {
        const { poi } = item;
        const meta = POI_CATEGORY_META[poi.category];
        const poiOverlay = createHtmlOverlay(
          google,
          { lat: poi.lat, lng: poi.lng },
          `<div title="${escapeHtml(poi.name)}" style="width:26px;height:26px;border-radius:9999px;background:#ffffff;border:2px solid ${meta.color};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(15,23,42,0.35);font-size:13px;line-height:1;">${meta.emoji}</div>`,
          {
            zIndex: 250,
            hoverZIndex: 1300,
            onClick: () => {
              callbacksRef.current.onFocusPoi?.({
                poi,
                projectId: item.projectId,
                projectName: item.projectName,
                rank: item.rank,
              });
            },
          }
        );
        poiOverlay.setMap(map);
        overlaysRef.current.push(poiOverlay);

        if (selectedProjectId) {
          addBound(poi.lat, poi.lng);
        }
      }
    }

    // 3. Pines de los 3 proyectos recomendados (al hacer clic actualizan el panel lateral)
    for (const rec of mappableRecs) {
      const proj = rec.project!;
      const lat = proj.lat!;
      const lng = proj.lng!;
      const isSelected = selectedProjectId === rec.id;
      const style = RANK_COLORS[rec.rank] || RANK_COLORS[1];

      const pinHtml = `
        <div style="display:flex;flex-direction:column;align-items:center;">
          <div style="
            background:${style.bg};
            color:#ffffff;
            font-weight:800;
            font-size:12px;
            padding:5px 10px;
            border-radius:9999px;
            border:2.5px solid #ffffff;
            box-shadow:0 0 0 ${isSelected ? "6px" : "2px"} ${style.ring}, 0 6px 14px rgba(0,0,0,0.4);
            white-space:nowrap;
            transform:${isSelected ? "scale(1.1)" : "scale(1)"};
            transition:transform 0.15s ease;
            font-family:system-ui,sans-serif;
          ">
            #${rec.rank} · ${Math.round(proj.effective_price_uf).toLocaleString("es-CL")} UF
          </div>
          <div style="
            width:0;height:0;
            border-left:6px solid transparent;
            border-right:6px solid transparent;
            border-top:7px solid ${style.bg};
            margin-top:-1px;
          "></div>
        </div>
      `;

      const overlay = createHtmlOverlay(google, { lat, lng }, pinHtml, {
        zIndex: isSelected ? 1000 : 700 - rec.rank * 10,
        hoverZIndex: 1500,
        anchorBottom: true,
        onClick: () => {
          closeStreetView();
          callbacksRef.current.onClearFocusedPoi?.();
          callbacksRef.current.onSelectProject(rec.id);
        },
      });
      overlay.setMap(map);
      overlaysRef.current.push(overlay);
      addBound(lat, lng);
    }

    // 4. Si hay un POI enfocado, dibujar la ruta peatonal real por calle y actualizar el panel derecho
    if (focusedPoi) {
      closeStreetView();
      const { poi, projectId, projectName, rank } = focusedPoi;
      const meta = POI_CATEGORY_META[poi.category];
      const recForPoi = mappableRecs.find((r) => r.id === projectId || r.rank === rank);

      setActiveRoute({
        poi,
        projectId,
        projectName,
        rank,
        distance_m: poi.distance_m,
        walk_min: poi.walk_min,
        isStreetRoute: Boolean(poi.is_street_distance),
        loading: Boolean(recForPoi?.project?.lat),
      });

      const pairBounds = new google.maps.LatLngBounds();
      pairBounds.extend({ lat: poi.lat, lng: poi.lng });
      if (recForPoi?.project?.lat && recForPoi?.project?.lng) {
        pairBounds.extend({ lat: recForPoi.project.lat, lng: recForPoi.project.lng });
      }

      // Pin destacado con etiqueta pequeña y limpia sobre el destino (sin tarjeta flotante grande)
      const destPin = createHtmlOverlay(
        google,
        { lat: poi.lat, lng: poi.lng },
        `
          <div style="display:flex;flex-direction:column;align-items:center;">
            <div style="background:#0f172a;color:#f8fafc;font-size:11px;font-weight:700;padding:3px 8px;border-radius:9999px;border:1.5px solid ${meta.color};white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.45);margin-bottom:4px;font-family:system-ui,sans-serif;">
              ${meta.emoji} ${escapeHtml(poi.name)}
            </div>
            <div style="width:14px;height:14px;border-radius:9999px;background:${meta.color};border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.45);"></div>
          </div>
        `,
        { zIndex: 1150, anchorBottom: true }
      );
      destPin.setMap(map);
      overlaysRef.current.push(destPin);

      if (recForPoi?.project?.lat && recForPoi?.project?.lng) {
        fetch(
          `/api/route?fromLat=${recForPoi.project.lat}&fromLng=${recForPoi.project.lng}&toLat=${poi.lat}&toLng=${poi.lng}`,
          { signal: routeController.signal }
        )
          .then((r) =>
            r.ok
              ? (r.json() as Promise<{
                  path?: Array<{ lat: number; lng: number }>;
                  distance_m: number;
                  walk_min: number;
                  isStreetRoute?: boolean;
                }>)
              : null
          )
          .then((routeData) => {
            if (routeController.signal.aborted || !routeData?.path?.length) return;

            const haloLine = new google.maps.Polyline({
              map,
              path: routeData.path,
              strokeColor: "#ffffff",
              strokeOpacity: 0.92,
              strokeWeight: 7,
              zIndex: 490,
              clickable: false,
            });
            const streetLine = new google.maps.Polyline({
              map,
              path: routeData.path,
              strokeColor: meta.color,
              strokeOpacity: 0.95,
              strokeWeight: 4,
              zIndex: 500,
              clickable: false,
            });
            overlaysRef.current.push(haloLine, streetLine);

            const routeBounds = new google.maps.LatLngBounds();
            for (const pt of routeData.path) {
              routeBounds.extend(pt);
            }
            // Un solo encuadre suave con tope maxZoom=16 (sin zoom-in y luego zoom-out)
            smoothFitBounds(routeBounds, 80, 16);

            setActiveRoute({
              poi,
              projectId,
              projectName,
              rank,
              distance_m: routeData.distance_m,
              walk_min: routeData.walk_min,
              isStreetRoute: Boolean(routeData.isStreetRoute),
              loading: false,
            });
          })
          .catch(() => {
            if (!routeController.signal.aborted) {
              smoothFitBounds(pairBounds, 80, 16);
              setActiveRoute((prev) => (prev ? { ...prev, loading: false } : null));
            }
          });
      } else {
        smoothFitBounds(pairBounds, 80, 16);
      }
      return;
    } else {
      setActiveRoute(null);
    }

    // 5. Encuadre normal del mapa
    if (hasBounds) {
      if (
        selectedRec?.project?.lat &&
        selectedRec?.project?.lng &&
        !showCustomPoiPins
      ) {
        map.panTo({ lat: selectedRec.project.lat, lng: selectedRec.project.lng });
        map.setZoom(16);
      } else {
        smoothFitBounds(bounds, 56, 16);
      }
    }
  }, [
    ready,
    mappableRecs,
    visiblePois,
    targetCoords,
    resolvedLocation,
    radiusKm,
    selectedProjectId,
    selectedRec,
    showCustomPoiPins,
    focusedPoi,
    closeStreetView,
  ]);

  if (mappableRecs.length === 0) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
        Los proyectos recomendados no cuentan con coordenadas disponibles para renderizar en el mapa.
      </div>
    );
  }

  const panelPois = selectedRec
    ? getPrioritizedPois(selectedRec.project?.nearby_pois, 6)
    : [];

  return (
    <section
      ref={sectionRef}
      className={`bg-slate-900 border border-slate-800 overflow-hidden shadow-xl ${
        isFullscreen
          ? "h-screen w-screen flex flex-col rounded-none border-0"
          : "rounded-2xl"
      }`}
    >
      {/* Barra superior del mapa */}
      <div className="p-4 border-b border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              Google Maps interactivo: Top {mappableRecs.length} opciones
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Google Maps + Street View
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              Selecciona una opción en el mapa o en el panel derecho para inspeccionar su entorno, stock en vivo y rutas a pie por calle.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                closeStreetView();
                onClearFocusedPoi?.();
                onSelectProject(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                selectedProjectId === null
                  ? "bg-emerald-500 text-slate-950 font-semibold"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              Ver los {mappableRecs.length}
            </button>
            {mappableRecs.map((rec) => {
              const color = RANK_COLORS[rec.rank]?.bg || "#10b981";
              const active = selectedProjectId === rec.id;
              return (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => {
                    closeStreetView();
                    onClearFocusedPoi?.();
                    onSelectProject(active ? null : rec.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition inline-flex items-center gap-1.5 cursor-pointer border ${
                    active
                      ? "bg-slate-100 text-slate-950 border-white font-semibold"
                      : "bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500"
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: color }}
                  />
                  #{rec.rank} {rec.project?.name}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowMetroLines((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition inline-flex items-center gap-1.5 cursor-pointer border ${
                showMetroLines
                  ? "bg-red-500/20 text-red-200 border-red-500/50 font-semibold"
                  : "bg-slate-950 text-slate-200 border-slate-700 hover:border-slate-500"
              }`}
              title="Muestra u oculta las líneas oficiales del Metro de Santiago en Google Maps"
            >
              <TrainFront className="w-3.5 h-3.5" />
              {showMetroLines ? "Ocultar líneas Metro" : "Líneas de Metro"}
            </button>

            <button
              type="button"
              onClick={() => setShowCustomPoiPins((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer border ${
                showCustomPoiPins
                  ? "bg-amber-500/20 text-amber-200 border-amber-500/40"
                  : "bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500"
              }`}
              title="Activa o desactiva pines extra sobre los íconos nativos de Google Maps"
            >
              {showCustomPoiPins ? "Ocultar pines extra" : "Resaltar distancias"}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition inline-flex items-center gap-1.5 cursor-pointer border ${
                isFullscreen
                  ? "bg-emerald-500 text-slate-950 border-emerald-400 font-semibold"
                  : "bg-slate-950 text-slate-200 border-slate-700 hover:border-slate-500"
              }`}
              title={
                isFullscreen
                  ? "Salir de pantalla completa (Esc)"
                  : "Abrir mapa y panel de información en pantalla completa"
              }
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  Salir
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  Pantalla completa
                </>
              )}
            </button>
          </div>
        </div>

        {/* Leyenda de líneas de Metro cuando la capa de transporte está activa */}
        {showMetroLines && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mr-1">
              Red de Metro activa:
            </span>
            {METRO_LEGEND.map((line) => (
              <span
                key={line.id}
                className="inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full bg-slate-950 border border-slate-800 text-slate-200 font-medium"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: line.color }}
                />
                {line.id}
              </span>
            ))}
          </div>
        )}

        {/* Filtros de capas POI (solo visibles cuando se activa "Resaltar distancias") */}
        {showCustomPoiPins && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Puntos de interés:
            </span>
            {ALL_CATEGORIES.map((cat) => {
              const meta = POI_CATEGORY_META[cat];
              const active = enabledCategories[cat];
              const count = categoryCounts[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCategory(cat)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition cursor-pointer ${
                    active
                      ? "bg-slate-800 text-slate-100 border-slate-600"
                      : "bg-slate-950/60 text-slate-500 border-slate-800 opacity-60 hover:opacity-90"
                  }`}
                >
                  <span>{meta.emoji}</span>
                  <span>{meta.shortLabel}</span>
                  <span
                    className="text-[10px] px-1.5 py-0.2 rounded-full font-semibold"
                    style={{
                      backgroundColor: active ? `${meta.color}25` : "transparent",
                      color: active ? meta.color : "#64748b",
                    }}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Layout Split: Mapa a la izquierda + Panel de información al costado derecho */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-12 ${
          isFullscreen ? "flex-1 min-h-0" : ""
        }`}
      >
        {/* Mapa Google */}
        <div
          className={`lg:col-span-8 relative w-full bg-slate-950 ${
            isFullscreen ? "h-full min-h-[360px]" : "h-[460px] lg:h-[600px]"
          }`}
        >
          {!ready && !loadError && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/80 text-sm text-slate-300">
              Cargando Google Maps...
            </div>
          )}
          <div ref={containerRef} className="h-full w-full" />
        </div>

        {/* Panel lateral derecho */}
        <aside
          className={`lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-950/95 overflow-y-auto flex flex-col ${
            isFullscreen ? "h-full" : "lg:h-[600px]"
          }`}
        >
          {/* Bloque de ruta peatonal activa si el usuario seleccionó un POI */}
          {activeRoute && (
            <div className="p-3.5 bg-emerald-950/50 border-b border-emerald-500/30 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  <Footprints className="w-3.5 h-3.5" />
                  Ruta peatonal activa
                </div>
                <button
                  type="button"
                  onClick={() => onClearFocusedPoi?.()}
                  className="text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                  title="Quitar ruta"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-sm font-semibold text-white">
                {POI_CATEGORY_META[activeRoute.poi.category].emoji}{" "}
                {activeRoute.poi.name}
              </div>
              {activeRoute.poi.address && (
                <div className="text-[11px] text-slate-400">
                  {activeRoute.poi.address}
                </div>
              )}
              <div className="text-xs text-emerald-200 font-medium">
                Desde <strong>#{activeRoute.rank} {activeRoute.projectName}</strong>:{" "}
                {activeRoute.loading
                  ? "Calculando recorrido por calle..."
                  : `${formatDist(activeRoute.distance_m)} (~${activeRoute.walk_min} min caminando${
                      activeRoute.isStreetRoute ? " por calle" : ""
                    })`}
              </div>
            </div>
          )}

          {selectedRec && selectedRec.project ? (
            /* Vista detallada del proyecto seleccionado */
            <div className="p-4 space-y-4 flex-1">
              {/* Mini imagen + título */}
              <div className="space-y-2.5">
                {selectedRec.project.image_url && (
                  <div className="relative rounded-xl overflow-hidden border border-slate-800">
                    <img
                      src={selectedRec.project.image_url}
                      alt={selectedRec.project.name}
                      className="w-full h-36 object-cover"
                    />
                    <span
                      className={`absolute top-2.5 left-2.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border backdrop-blur-md bg-slate-950/80 ${
                        RANK_COLORS[selectedRec.rank]?.badge || RANK_COLORS[1].badge
                      }`}
                    >
                      OPCIÓN #{selectedRec.rank}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        closeStreetView();
                        onClearFocusedPoi?.();
                        onSelectProject(null);
                      }}
                      className="absolute top-2.5 right-2.5 text-[11px] bg-slate-950/80 hover:bg-slate-900 text-slate-200 px-2 py-0.5 rounded-full border border-slate-700 cursor-pointer"
                    >
                      ← Ver las {mappableRecs.length}
                    </button>
                  </div>
                )}

                <div>
                  <h3 className="text-base font-bold text-slate-100">
                    {selectedRec.project.name}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {selectedRec.project.developer_name} · {selectedRec.project.location}
                    {selectedRec.project.distance_km !== undefined
                      ? ` · a ${selectedRec.project.distance_km} km`
                      : ""}
                  </p>
                </div>

                {/* Precio + condiciones */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-bold text-emerald-300">
                      Desde {selectedRec.project.effective_price_uf.toLocaleString("es-CL")} UF
                    </span>
                    {selectedRec.project.units_summary && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        {selectedRec.project.units_summary.matching_count} disp.
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-300">
                    {selectedRec.project.bedrooms === 0
                      ? "Studio"
                      : `${selectedRec.project.bedrooms}D / ${selectedRec.project.bathrooms}B`}{" "}
                    · {selectedRec.project.usable_area_m2} m² ·{" "}
                    {selectedRec.project.delivery_type === "immediate"
                      ? "Entrega inmediata"
                      : selectedRec.project.expected_delivery_date
                      ? `Entrega ${selectedRec.project.expected_delivery_date.slice(0, 7)}`
                      : "Entrega futura"}
                  </div>
                  {selectedRec.project.stage_label && (
                    <div className="text-xs text-emerald-400 font-medium">
                      {selectedRec.project.stage_label}
                    </div>
                  )}
                </div>

                {/* Acciones rápidas: Street View, Google Maps, PDF */}
                <div className="flex flex-wrap gap-2">
                  {selectedRec.project.lat !== null &&
                    selectedRec.project.lng !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          streetViewActive
                            ? closeStreetView()
                            : openStreetViewAt(
                                selectedRec.project!.lat!,
                                selectedRec.project!.lng!
                              )
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30 transition"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        {streetViewActive ? "Volver al mapa" : "Street View"}
                      </button>
                    )}

                  {selectedRec.project.google_maps_url && (
                    <a
                      href={selectedRec.project.google_maps_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
                    >
                      Maps <ExternalLink className="w-3 h-3" />
                    </a>
                  )}

                  {selectedRec.project.presentation?.view_url && (
                    <a
                      href={selectedRec.project.presentation.view_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
                    >
                      <FileText className="w-3 h-3" /> PDF
                    </a>
                  )}
                </div>
              </div>

              {/* Entorno cercano clicable (traza ruta por calle en el mapa) */}
              {panelPois.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Entorno cercano · clic para trazar ruta por calle
                  </div>
                  <div className="space-y-1.5">
                    {panelPois.map((poi) => {
                      const meta = POI_CATEGORY_META[poi.category];
                      const isPoiFocused = activeRoute?.poi.id === poi.id;
                      return (
                        <button
                          key={poi.id}
                          type="button"
                          onClick={() =>
                            onFocusPoi?.({
                              poi,
                              projectId: selectedRec.id,
                              projectName: selectedRec.project!.name,
                              rank: selectedRec.rank,
                            })
                          }
                          className={`w-full flex items-center justify-between gap-2 text-left px-3 py-2 rounded-xl border text-xs transition cursor-pointer ${
                            isPoiFocused
                              ? "bg-emerald-500/15 border-emerald-500/60 text-white"
                              : "bg-slate-900 hover:bg-slate-800/90 border-slate-800 hover:border-slate-600 text-slate-200"
                          }`}
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="text-sm shrink-0">{meta.emoji}</span>
                            <div className="min-w-0">
                              <div className="font-medium truncate">{poi.name}</div>
                              <div className="text-[10px] text-slate-400">
                                {meta.shortLabel} · ~{poi.walk_min} min a pie
                              </div>
                            </div>
                          </div>
                          <span className="text-emerald-400 font-semibold shrink-0">
                            {formatDist(poi.distance_m)} →
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Stock real en vivo dentro del panel */}
              {selectedRec.project.units_summary &&
                selectedRec.project.units_summary.matching_units.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                        Unidades disponibles ({selectedRec.project.units_summary.matching_count})
                      </span>
                      {selectedRec.project.units_summary.matching_units.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setShowAllPanelUnits((v) => !v)}
                          className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                        >
                          {showAllPanelUnits ? "Ver menos" : "Ver todas"}
                        </button>
                      )}
                    </div>
                    <div className="space-y-1">
                      {(showAllPanelUnits
                        ? selectedRec.project.units_summary.matching_units
                        : selectedRec.project.units_summary.matching_units.slice(0, 4)
                      ).map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-2 text-[11px] bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5"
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
                                ? ` + ${u.terrace_area_m2.toFixed(1)}`
                                : ""}{" "}
                              · {u.orientation}
                            </div>
                          </div>
                          <span className="font-bold text-emerald-300 shrink-0">
                            {u.price_uf.toLocaleString("es-CL")} UF
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Motivo de recomendación */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Por qué conviene
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {selectedRec.motivo_principal}
                </p>
              </div>
            </div>
          ) : (
            /* Vista resumen cuando están visibles los 3 proyectos */
            <div className="p-4 space-y-3 flex-1">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                  Top {mappableRecs.length} opciones en el mapa
                </div>
                <p className="text-[11px] text-slate-400">
                  Haz clic en cualquiera de las opciones (aquí o en el mapa) para ver su ficha completa, stock en vivo y rutas a pie por calle.
                </p>
              </div>

              <div className="space-y-2.5">
                {mappableRecs.map((rec) => {
                  const proj = rec.project!;
                  const rankStyle = RANK_COLORS[rec.rank] || RANK_COLORS[1];
                  const metro = proj.nearby_pois?.find((p) => p.category === "metro");
                  const superm = proj.nearby_pois?.find(
                    (p) => p.category === "supermercado"
                  );

                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => {
                        closeStreetView();
                        onClearFocusedPoi?.();
                        onSelectProject(rec.id);
                      }}
                      className="w-full text-left bg-slate-900 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-600 rounded-xl p-3 space-y-2 transition cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5">
                        {proj.image_url && (
                          <img
                            src={proj.image_url}
                            alt={proj.name}
                            className="w-16 h-16 rounded-lg object-cover shrink-0 border border-slate-800"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${rankStyle.badge}`}
                            >
                              #{rec.rank}
                            </span>
                            {proj.units_summary && (
                              <span className="text-[10px] text-emerald-300 font-medium">
                                {proj.units_summary.matching_count} disp.
                              </span>
                            )}
                          </div>
                          <div className="font-semibold text-sm text-slate-100 truncate mt-1">
                            {proj.name}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {proj.developer_name} · {proj.location}
                          </div>
                          <div className="text-xs font-bold text-emerald-300 mt-0.5">
                            Desde {proj.effective_price_uf.toLocaleString("es-CL")} UF
                          </div>
                        </div>
                      </div>

                      {proj.stage_label && (
                        <div className="text-[11px] text-emerald-400/90 truncate">
                          {proj.stage_label}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {metro && (
                          <span className="text-[10px] bg-slate-950 border border-slate-800 text-slate-300 px-2 py-0.5 rounded-md">
                            🚇 {metro.name} ({formatDist(metro.distance_m)})
                          </span>
                        )}
                        {superm && (
                          <span className="text-[10px] bg-slate-950 border border-slate-800 text-slate-300 px-2 py-0.5 rounded-md">
                            🛒 {superm.name} ({formatDist(superm.distance_m)})
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
