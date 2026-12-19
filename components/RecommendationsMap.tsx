"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { POI_CATEGORY_META, PoiCategory, NearbyPoi } from "@/lib/chile-pois";
import type { RecommendationItem } from "@/lib/types";

interface RecommendationsMapProps {
  recommendations: RecommendationItem[];
  targetCoords?: { lat: number; lng: number } | null;
  resolvedLocation?: string;
  radiusKm?: number;
  selectedProjectId: string | null;
  onSelectProject: (id: string | null) => void;
}

const RANK_COLORS: Record<number, { bg: string; border: string; ring: string; label: string }> = {
  1: { bg: "#10b981", border: "#065f46", ring: "rgba(16,185,129,0.28)", label: "Opción #1" },
  2: { bg: "#3b82f6", border: "#1e3a8a", ring: "rgba(59,130,246,0.28)", label: "Opción #2" },
  3: { bg: "#f59e0b", border: "#78350f", ring: "rgba(245,158,11,0.28)", label: "Opción #3" },
};

const ALL_CATEGORIES: PoiCategory[] = [
  "metro",
  "salud",
  "supermercado",
  "parque",
  "educacion",
  "comercio",
];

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

export default function RecommendationsMap({
  recommendations,
  targetCoords,
  resolvedLocation,
  radiusKm = 5,
  selectedProjectId,
  onSelectProject,
}: RecommendationsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);

  const [enabledCategories, setEnabledCategories] = useState<Record<PoiCategory, boolean>>({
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

  // Deduplicar POIs visibles según si hay un proyecto enfocado o se ven los 3
  const visiblePois = useMemo(() => {
    const scopeRecs = selectedProjectId
      ? mappableRecs.filter((r) => r.id === selectedProjectId)
      : mappableRecs;

    const poiMap = new Map<
      string,
      {
        poi: NearbyPoi;
        relations: Array<{ rank: number; projectName: string; distance_m: number; walk_min: number }>;
      }
    >();

    for (const rec of scopeRecs) {
      const proj = rec.project!;
      for (const poi of proj.nearby_pois || []) {
        if (!enabledCategories[poi.category]) continue;
        const existing = poiMap.get(poi.id);
        const rel = {
          rank: rec.rank,
          projectName: proj.name,
          distance_m: poi.distance_m,
          walk_min: poi.walk_min,
        };
        if (existing) {
          existing.relations.push(rel);
        } else {
          poiMap.set(poi.id, { poi, relations: [rel] });
        }
      }
    }

    return Array.from(poiMap.values());
  }, [mappableRecs, selectedProjectId, enabledCategories]);

  // Contar POIs por categoría dentro del alcance actual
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

  // Inicializar mapa Leaflet una sola vez
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = targetCoords?.lat ?? mappableRecs[0]?.project?.lat ?? -33.4489;
    const initialLng = targetCoords?.lng ?? mappableRecs[0]?.project?.lng ?? -70.6693;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: 14,
      scrollWheelZoom: true,
    });

    const osmLayer = L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }
    );

    const esriStreetLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri",
        maxZoom: 19,
      }
    );

    const esriSatelliteLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri",
        maxZoom: 19,
      }
    );

    osmLayer.addTo(map);
    L.control
      .layers(
        {
          "Calles (OSM)": osmLayer,
          "Mapa Limpio": esriStreetLayer,
          "Satélite": esriSatelliteLayer,
        },
        undefined,
        { position: "topright" }
      )
      .addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layersRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  // Renderizar marcadores, POIs, líneas de cercanía y encuadre
  useEffect(() => {
    const map = mapRef.current;
    const group = layersRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    // 1. Punto de referencia buscado + círculo sutil del radio
    if (targetCoords) {
      L.circle([targetCoords.lat, targetCoords.lng], {
        radius: Math.min(radiusKm, 25) * 1000,
        color: "#10b981",
        weight: 1.5,
        dashArray: "6 6",
        fillColor: "#10b981",
        fillOpacity: 0.04,
        interactive: false,
      }).addTo(group);

      const refIcon = L.divIcon({
        className: "custom-leaflet-icon",
        html: `<div style="width:26px;height:26px;border-radius:9999px;background:#0f172a;border:2.5px solid #34d399;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,0.45);font-size:12px;">📍</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      L.marker([targetCoords.lat, targetCoords.lng], { icon: refIcon, zIndexOffset: 100 })
        .bindPopup(
          `<div style="font-family:system-ui,sans-serif;min-width:160px;">
            <div style="font-size:11px;font-weight:700;color:#059669;text-transform:uppercase;">Ubicación buscada</div>
            <div style="font-size:13px;font-weight:600;color:#0f172a;margin-top:2px;">${escapeHtml(
              resolvedLocation || "Referencia"
            )}</div>
            <div style="font-size:11px;color:#475569;margin-top:2px;">Radio: ${radiusKm} km</div>
          </div>`
        )
        .addTo(group);

      if (!selectedProjectId) {
        boundsPoints.push([targetCoords.lat, targetCoords.lng]);
      }
    }

    // 2. Líneas punteadas entre proyecto enfocado y sus POIs cercanos
    const focusedRec = selectedProjectId
      ? mappableRecs.find((r) => r.id === selectedProjectId)
      : null;

    if (focusedRec && focusedRec.project?.lat && focusedRec.project?.lng) {
      for (const { poi } of visiblePois) {
        const meta = POI_CATEGORY_META[poi.category];
        L.polyline(
          [
            [focusedRec.project.lat, focusedRec.project.lng],
            [poi.lat, poi.lng],
          ],
          {
            color: meta.color,
            weight: 1.5,
            opacity: 0.45,
            dashArray: "4 6",
            interactive: false,
          }
        ).addTo(group);
      }
    }

    // 3. Marcadores de POIs cercanos
    for (const { poi, relations } of visiblePois) {
      const meta = POI_CATEGORY_META[poi.category];
      const poiIcon = L.divIcon({
        className: "custom-leaflet-icon",
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#ffffff;border:2.5px solid ${meta.color};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(15,23,42,0.35);font-size:14px;line-height:1;">${meta.emoji}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const relHtml = relations
        .sort((a, b) => a.distance_m - b.distance_m)
        .map(
          (r) =>
            `<div style="font-size:11px;color:#334155;margin-top:2px;">• <strong>#${r.rank} ${escapeHtml(
              r.projectName
            )}</strong>: ${formatDist(r.distance_m)} (~${r.walk_min} min)</div>`
        )
        .join("");

      L.marker([poi.lat, poi.lng], { icon: poiIcon, zIndexOffset: 200 })
        .bindPopup(
          `<div style="font-family:system-ui,sans-serif;min-width:190px;">
            <div style="font-size:10px;font-weight:700;color:${meta.color};text-transform:uppercase;letter-spacing:0.04em;">${meta.emoji} ${escapeHtml(
            meta.label
          )}</div>
            <div style="font-size:13px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(
              poi.name
            )}</div>
            ${
              poi.subtitle
                ? `<div style="font-size:11px;color:#64748b;">${escapeHtml(poi.subtitle)}</div>`
                : ""
            }
            <div style="margin-top:6px;padding-top:5px;border-top:1px solid #e2e8f0;">
              ${relHtml}
            </div>
          </div>`
        )
        .addTo(group);

      if (selectedProjectId) {
        boundsPoints.push([poi.lat, poi.lng]);
      }
    }

    // 4. Marcadores de los 3 proyectos recomendados (siempre por encima de POIs)
    for (const rec of mappableRecs) {
      const proj = rec.project!;
      const lat = proj.lat!;
      const lng = proj.lng!;
      const isSelected = selectedProjectId === rec.id;
      const style = RANK_COLORS[rec.rank] || RANK_COLORS[1];

      const projectIcon = L.divIcon({
        className: "custom-leaflet-icon",
        html: `
          <div style="position:relative;display:flex;flex-direction:column;align-items:center;">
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
        `,
        iconSize: [110, 38],
        iconAnchor: [55, 36],
      });

      const tipologia =
        proj.bedrooms === 0 ? "Studio" : `${proj.bedrooms}D / ${proj.bathrooms}B`;
      const priorityCats: PoiCategory[] = [
        "metro",
        "supermercado",
        "salud",
        "parque",
        "educacion",
        "comercio",
      ];
      const prioritizedPois = priorityCats
        .map((cat) => (proj.nearby_pois || []).find((p) => p.category === cat))
        .filter((p): p is NearbyPoi => Boolean(p))
        .slice(0, 4);

      const topPoisHtml = prioritizedPois
        .map((p) => {
          const m = POI_CATEGORY_META[p.category];
          return `<div style="font-size:11px;color:#334155;">${m.emoji} ${escapeHtml(
            p.name
          )} <strong>(${formatDist(p.distance_m)})</strong></div>`;
        })
        .join("");

      const popupHtml = `
        <div style="font-family:system-ui,sans-serif;width:240px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span style="font-size:10px;font-weight:800;background:${style.bg};color:#fff;padding:2px 7px;border-radius:9999px;">OPCIÓN #${rec.rank}</span>
            ${
              proj.distance_km !== undefined
                ? `<span style="font-size:11px;color:#475569;">a ${proj.distance_km} km</span>`
                : ""
            }
          </div>
          <div style="font-size:14px;font-weight:700;color:#0f172a;margin-top:5px;">${escapeHtml(
            proj.name
          )}</div>
          <div style="font-size:11px;color:#64748b;">${escapeHtml(
            proj.developer_name
          )} · ${escapeHtml(proj.location)}</div>
          <div style="font-size:13px;font-weight:700;color:#047857;margin-top:6px;">
            Desde ${proj.effective_price_uf.toLocaleString("es-CL")} UF
            <span style="font-weight:400;color:#475569;font-size:11px;"> · ${tipologia} · ${escapeHtml(
        proj.usable_area_m2
      )} m²</span>
          </div>
          ${
            proj.stage_label
              ? `<div style="font-size:11px;background:#f1f5f9;color:#0f172a;padding:4px 6px;border-radius:6px;margin-top:5px;">${escapeHtml(
                  proj.stage_label
                )}</div>`
              : ""
          }
          ${
            topPoisHtml
              ? `<div style="margin-top:7px;padding-top:6px;border-top:1px solid #e2e8f0;">
                  <div style="font-size:10px;font-weight:700;color:#475569;text-transform:uppercase;margin-bottom:3px;">Entorno cercano</div>
                  ${topPoisHtml}
                </div>`
              : ""
          }
          ${
            proj.google_maps_url
              ? `<a href="${escapeHtml(
                  proj.google_maps_url
                )}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:8px;font-size:11px;font-weight:600;color:#059669;text-decoration:underline;">Abrir en Google Maps ↗</a>`
              : ""
          }
        </div>
      `;

      const baseZ = isSelected ? 1000 : 700 - rec.rank * 10;
      const marker = L.marker([lat, lng], {
        icon: projectIcon,
        zIndexOffset: baseZ,
      })
        .bindPopup(popupHtml, { maxWidth: 270 })
        .on("mouseover", function (this: L.Marker) {
          this.setZIndexOffset(1400);
        })
        .on("mouseout", function (this: L.Marker) {
          this.setZIndexOffset(baseZ);
        })
        .on("click", () => {
          onSelectProject(rec.id);
        })
        .addTo(group);

      if (isSelected) {
        marker.openPopup();
      }

      boundsPoints.push([lat, lng]);
    }

    // 5. Ajustar encuadre automáticamente
    if (boundsPoints.length > 0) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, {
        padding: [56, 56],
        maxZoom: 15,
      });
    }
  }, [mappableRecs, visiblePois, targetCoords, resolvedLocation, radiusKm, selectedProjectId, onSelectProject]);

  if (mappableRecs.length === 0) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
        Los proyectos recomendados no cuentan con coordenadas disponibles para renderizar en el mapa.
      </div>
    );
  }

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
      {/* Barra superior: selector de proyecto + filtros de puntos de interés */}
      <div className="p-4 border-b border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Mapa interactivo: Top {mappableRecs.length} opciones y entorno cercano
            </h2>
            <p className="text-xs text-slate-400">
              Haz clic en una opción o marcador para inspeccionar Metro, salud, supermercados y servicios a pie.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectProject(null)}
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
                  onClick={() => onSelectProject(active ? null : rec.id)}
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
          </div>
        </div>

        {/* Filtros de capas POI */}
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
      </div>

      {/* Contenedor del mapa */}
      <div className="relative h-[470px] w-full bg-slate-950">
        <div ref={containerRef} className="h-full w-full z-0" />
      </div>
    </section>
  );
}
