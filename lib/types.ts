import type { NearbyPoi } from "./chile-pois";
import type { ProjectUnitsSummary } from "./iproppi-units";

export interface RecommendedProject {
  id: string;
  name: string;
  developer_name: string;
  location: string;
  effective_price_uf: number;
  stage_label?: string | null;
  distance_km?: number;
  image_url?: string | null;
  google_maps_url?: string | null;
  usable_area_m2: string;
  bedrooms: number;
  bathrooms: number;
  delivery_type: string;
  expected_delivery_date?: string | null;
  reservation_clp: number;
  accepts_abono?: boolean;
  lat: number | null;
  lng: number | null;
  nearby_pois?: NearbyPoi[];
  bono_pie_pct?: number | null;
  aagg_years?: number | null;
  units_summary?: ProjectUnitsSummary | null;
  presentation?: {
    title?: string;
    view_url?: string;
    download_url?: string;
  } | null;
}

export interface RecommendationItem {
  id: string;
  rank: number;
  motivo_principal: string;
  puntos_fuertes: string[];
  alerta: string | null;
  project: RecommendedProject | null;
}

export interface RecommendResponse {
  resolvedLocation?: string;
  targetCoords?: { lat: number; lng: number } | null;
  radiusKm?: number;
  recommendations: RecommendationItem[];
  whatsappMessage: string;
  totalMatches?: number;
  analysisMode?: "gemini" | "smart_local";
  poiSource?: "google" | "local";
  aiNotice?: string;
  note?: string;
}
