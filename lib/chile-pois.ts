export type PoiCategory =
  | "metro"
  | "salud"
  | "supermercado"
  | "parque"
  | "educacion"
  | "comercio";

export interface PoiBase {
  id: string;
  name: string;
  category: PoiCategory;
  lat: number;
  lng: number;
  subtitle?: string;
}

export interface NearbyPoi extends PoiBase {
  distance_m: number;
  walk_min: number;
  is_street_distance?: boolean;
  rating?: number;
  userRatingCount?: number;
  address?: string;
  source?: "google" | "local";
}

export const POI_CATEGORY_META: Record<
  PoiCategory,
  { label: string; shortLabel: string; color: string; emoji: string }
> = {
  metro: { label: "Metro / Transporte", shortLabel: "Metro", color: "#ef4444", emoji: "🚇" },
  salud: { label: "Hospitales y Clínicas", shortLabel: "Salud", color: "#06b6d4", emoji: "🏥" },
  supermercado: { label: "Supermercados", shortLabel: "Supermercados", color: "#f59e0b", emoji: "🛒" },
  parque: { label: "Parques y Áreas Verdes", shortLabel: "Parques", color: "#22c55e", emoji: "🌳" },
  educacion: { label: "Universidades / Institutos", shortLabel: "Educación", color: "#8b5cf6", emoji: "🎓" },
  comercio: { label: "Malls y Comercio", shortLabel: "Comercio", color: "#ec4899", emoji: "🛍️" },
};

// Catálogo verificado de puntos de interés clave en Chile (Gran Santiago, Temuco y Villarrica)
export const CHILE_POIS: PoiBase[] = [
  // ==================== METRO DE SANTIAGO ====================
  // Línea 1
  { id: "m-pajaritos", name: "Metro Pajaritos", category: "metro", lat: -33.4573, lng: -70.7160, subtitle: "Línea 1" },
  { id: "m-las-rejas", name: "Metro Las Rejas", category: "metro", lat: -33.4571, lng: -70.7061, subtitle: "Línea 1" },
  { id: "m-ecuador", name: "Metro Ecuador", category: "metro", lat: -33.4561, lng: -70.6997, subtitle: "Línea 1" },
  { id: "m-san-alberto", name: "Metro San Alberto Hurtado", category: "metro", lat: -33.4543, lng: -70.6924, subtitle: "Línea 1" },
  { id: "m-usach", name: "Metro Universidad de Santiago", category: "metro", lat: -33.4523, lng: -70.6860, subtitle: "Línea 1" },
  { id: "m-estacion-central", name: "Metro Estación Central", category: "metro", lat: -33.4508, lng: -70.6789, subtitle: "Línea 1 · Tren Nos" },
  { id: "m-ula", name: "Metro Unión Latinoamericana", category: "metro", lat: -33.4494, lng: -70.6736, subtitle: "Línea 1" },
  { id: "m-republica", name: "Metro República", category: "metro", lat: -33.4479, lng: -70.6679, subtitle: "Línea 1" },
  { id: "m-los-heroes", name: "Metro Los Héroes", category: "metro", lat: -33.4463, lng: -70.6606, subtitle: "Línea 1 · Línea 2" },
  { id: "m-la-moneda", name: "Metro La Moneda", category: "metro", lat: -33.4437, lng: -70.6548, subtitle: "Línea 1" },
  { id: "m-u-de-chile", name: "Metro Universidad de Chile", category: "metro", lat: -33.4428, lng: -70.6502, subtitle: "Línea 1 · Línea 3" },
  { id: "m-santa-lucia", name: "Metro Santa Lucía", category: "metro", lat: -33.4426, lng: -70.6453, subtitle: "Línea 1" },
  { id: "m-u-catolica", name: "Metro Universidad Católica", category: "metro", lat: -33.4404, lng: -70.6403, subtitle: "Línea 1" },
  { id: "m-baquedano", name: "Metro Baquedano", category: "metro", lat: -33.4373, lng: -70.6341, subtitle: "Línea 1 · Línea 5" },
  { id: "m-salvador", name: "Metro Salvador", category: "metro", lat: -33.4334, lng: -70.6263, subtitle: "Línea 1" },

  // Línea 2
  { id: "m-vespucio-norte", name: "Metro Vespucio Norte", category: "metro", lat: -33.3806, lng: -70.6448, subtitle: "Línea 2" },
  { id: "m-zapadores", name: "Metro Zapadores", category: "metro", lat: -33.3924, lng: -70.6442, subtitle: "Línea 2" },
  { id: "m-dorsal", name: "Metro Dorsal", category: "metro", lat: -33.4017, lng: -70.6435, subtitle: "Línea 2" },
  { id: "m-einstein", name: "Metro Einstein", category: "metro", lat: -33.4066, lng: -70.6430, subtitle: "Línea 2" },
  { id: "m-cementerios", name: "Metro Cementerios", category: "metro", lat: -33.4143, lng: -70.6434, subtitle: "Línea 2" },
  { id: "m-cerro-blanco", name: "Metro Cerro Blanco", category: "metro", lat: -33.4216, lng: -70.6446, subtitle: "Línea 2" },
  { id: "m-patronato", name: "Metro Patronato", category: "metro", lat: -33.4288, lng: -70.6475, subtitle: "Línea 2" },
  { id: "m-cal-y-canto", name: "Metro Puente Cal y Canto", category: "metro", lat: -33.4331, lng: -70.6519, subtitle: "Línea 2 · Línea 3" },
  { id: "m-santa-ana", name: "Metro Santa Ana", category: "metro", lat: -33.4381, lng: -70.6598, subtitle: "Línea 2 · Línea 5" },
  { id: "m-toesca", name: "Metro Toesca", category: "metro", lat: -33.4526, lng: -70.6587, subtitle: "Línea 2" },
  { id: "m-parque-ohiggins", name: "Metro Parque O'Higgins", category: "metro", lat: -33.4607, lng: -70.6570, subtitle: "Línea 2" },
  { id: "m-rondizzoni", name: "Metro Rondizzoni", category: "metro", lat: -33.4685, lng: -70.6553, subtitle: "Línea 2" },
  { id: "m-franklin", name: "Metro Franklin", category: "metro", lat: -33.4765, lng: -70.6494, subtitle: "Línea 2 · Línea 6" },
  { id: "m-el-llano", name: "Metro El Llano", category: "metro", lat: -33.4852, lng: -70.6500, subtitle: "Línea 2" },
  { id: "m-san-miguel", name: "Metro San Miguel", category: "metro", lat: -33.4926, lng: -70.6512, subtitle: "Línea 2" },
  { id: "m-lo-vial", name: "Metro Lo Vial", category: "metro", lat: -33.5005, lng: -70.6531, subtitle: "Línea 2" },
  { id: "m-departamental", name: "Metro Departamental", category: "metro", lat: -33.5059, lng: -70.6549, subtitle: "Línea 2" },
  { id: "m-ciudad-nino", name: "Metro Ciudad del Niño", category: "metro", lat: -33.5125, lng: -70.6572, subtitle: "Línea 2" },
  { id: "m-lo-ovalle", name: "Metro Lo Ovalle", category: "metro", lat: -33.5180, lng: -70.6590, subtitle: "Línea 2" },
  { id: "m-el-parron", name: "Metro El Parrón", category: "metro", lat: -33.5266, lng: -70.6615, subtitle: "Línea 2" },
  { id: "m-la-cisterna", name: "Metro La Cisterna", category: "metro", lat: -33.5376, lng: -70.6643, subtitle: "Línea 2 · Línea 4A" },

  // Línea 3
  { id: "m-cardenal-caro", name: "Metro Cardenal Caro", category: "metro", lat: -33.3765, lng: -70.6788, subtitle: "Línea 3" },
  { id: "m-vivaceta", name: "Metro Vivaceta", category: "metro", lat: -33.3849, lng: -70.6766, subtitle: "Línea 3" },
  { id: "m-conchali", name: "Metro Conchalí", category: "metro", lat: -33.3941, lng: -70.6700, subtitle: "Línea 3" },
  { id: "m-plaza-chacabuco", name: "Metro Plaza Chacabuco", category: "metro", lat: -33.4090, lng: -70.6560, subtitle: "Línea 3" },
  { id: "m-hospitales", name: "Metro Hospitales", category: "metro", lat: -33.4216, lng: -70.6540, subtitle: "Línea 3" },
  { id: "m-plaza-armas", name: "Metro Plaza de Armas", category: "metro", lat: -33.4375, lng: -70.6504, subtitle: "Línea 3 · Línea 5" },
  { id: "m-parque-almagro", name: "Metro Parque Almagro", category: "metro", lat: -33.4508, lng: -70.6507, subtitle: "Línea 3" },
  { id: "m-matta", name: "Metro Matta", category: "metro", lat: -33.4576, lng: -70.6373, subtitle: "Línea 3" },
  { id: "m-irarrazaval", name: "Metro Irarrázaval", category: "metro", lat: -33.4529, lng: -70.6282, subtitle: "Línea 3 · Línea 5" },
  { id: "m-monsenor-eyzaguirre", name: "Metro Monseñor Eyzaguirre", category: "metro", lat: -33.4545, lng: -70.6168, subtitle: "Línea 3" },
  { id: "m-nunoa", name: "Metro Ñuñoa", category: "metro", lat: -33.4544, lng: -70.6054, subtitle: "Línea 3 · Línea 6" },
  { id: "m-chile-espana", name: "Metro Chile España", category: "metro", lat: -33.4545, lng: -70.5948, subtitle: "Línea 3" },
  { id: "m-villa-frei", name: "Metro Villa Frei", category: "metro", lat: -33.4538, lng: -70.5819, subtitle: "Línea 3" },
  { id: "m-plaza-egana", name: "Metro Plaza Egaña", category: "metro", lat: -33.4526, lng: -70.5707, subtitle: "Línea 3 · Línea 4" },

  // Línea 4 & 4A
  { id: "m-macul", name: "Metro Macul", category: "metro", lat: -33.5082, lng: -70.5900, subtitle: "Línea 4" },
  { id: "m-vicuna-mackenna", name: "Metro Vicuña Mackenna", category: "metro", lat: -33.5204, lng: -70.5964, subtitle: "Línea 4 · Línea 4A" },
  { id: "m-vicente-valdes", name: "Metro Vicente Valdés", category: "metro", lat: -33.5266, lng: -70.5965, subtitle: "Línea 4 · Línea 5" },
  { id: "m-rojas-magallanes", name: "Metro Rojas Magallanes", category: "metro", lat: -33.5356, lng: -70.5941, subtitle: "Línea 4" },
  { id: "m-santa-julia", name: "Metro Santa Julia", category: "metro", lat: -33.5261, lng: -70.6085, subtitle: "Línea 4A" },
  { id: "m-la-granja", name: "Metro La Granja", category: "metro", lat: -33.5327, lng: -70.6184, subtitle: "Línea 4A" },

  // Línea 5
  { id: "m-blanqueado", name: "Metro Blanqueado", category: "metro", lat: -33.4408, lng: -70.7064, subtitle: "Línea 5" },
  { id: "m-gruta-lourdes", name: "Metro Gruta de Lourdes", category: "metro", lat: -33.4379, lng: -70.6914, subtitle: "Línea 5" },
  { id: "m-quinta-normal", name: "Metro Quinta Normal", category: "metro", lat: -33.4407, lng: -70.6808, subtitle: "Línea 5" },
  { id: "m-cumming", name: "Metro Cumming", category: "metro", lat: -33.4391, lng: -70.6687, subtitle: "Línea 5" },
  { id: "m-bellas-artes", name: "Metro Bellas Artes", category: "metro", lat: -33.4372, lng: -70.6442, subtitle: "Línea 5" },
  { id: "m-parque-bustamante", name: "Metro Parque Bustamante", category: "metro", lat: -33.4426, lng: -70.6317, subtitle: "Línea 5" },
  { id: "m-santa-isabel", name: "Metro Santa Isabel", category: "metro", lat: -33.4470, lng: -70.6310, subtitle: "Línea 5" },
  { id: "m-nuble", name: "Metro Ñuble", category: "metro", lat: -33.4671, lng: -70.6251, subtitle: "Línea 5 · Línea 6" },
  { id: "m-rodrigo-araya", name: "Metro Rodrigo de Araya", category: "metro", lat: -33.4777, lng: -70.6227, subtitle: "Línea 5" },
  { id: "m-carlos-valdovinos", name: "Metro Carlos Valdovinos", category: "metro", lat: -33.4864, lng: -70.6208, subtitle: "Línea 5" },
  { id: "m-camino-agricola", name: "Metro Camino Agrícola", category: "metro", lat: -33.4920, lng: -70.6184, subtitle: "Línea 5" },
  { id: "m-san-joaquin", name: "Metro San Joaquín", category: "metro", lat: -33.5008, lng: -70.6157, subtitle: "Línea 5" },
  { id: "m-pedrero", name: "Metro Pedrero", category: "metro", lat: -33.5082, lng: -70.6122, subtitle: "Línea 5" },
  { id: "m-mirador", name: "Metro Mirador", category: "metro", lat: -33.5137, lng: -70.6062, subtitle: "Línea 5" },
  { id: "m-bellavista-florida", name: "Metro Bellavista de La Florida", category: "metro", lat: -33.5209, lng: -70.6012, subtitle: "Línea 5" },

  // Línea 6
  { id: "m-cerrillos", name: "Metro Cerrillos", category: "metro", lat: -33.4832, lng: -70.6957, subtitle: "Línea 6" },
  { id: "m-lo-valledor", name: "Metro Lo Valledor", category: "metro", lat: -33.4781, lng: -70.6805, subtitle: "Línea 6 · Tren Nos" },
  { id: "m-pac", name: "Metro Presidente Pedro Aguirre Cerda", category: "metro", lat: -33.4754, lng: -70.6657, subtitle: "Línea 6" },
  { id: "m-biobio", name: "Metro Bío Bío", category: "metro", lat: -33.4765, lng: -70.6416, subtitle: "Línea 6" },
  { id: "m-estadio-nacional", name: "Metro Estadio Nacional", category: "metro", lat: -33.4628, lng: -70.6095, subtitle: "Línea 6" },
  { id: "m-ines-suarez", name: "Metro Inés de Suárez", category: "metro", lat: -33.4437, lng: -70.6048, subtitle: "Línea 6" },

  // ==================== SALUD (HOSPITALES Y CLÍNICAS) ====================
  { id: "s-posta-central", name: "Posta Central (HUAP)", category: "salud", lat: -33.4452, lng: -70.6376, subtitle: "Hospital de Urgencia" },
  { id: "s-uc-christus", name: "Hospital Clínico UC Christus", category: "salud", lat: -33.4422, lng: -70.6396, subtitle: "Hospital universitario" },
  { id: "s-san-borja", name: "Hospital Clínico San Borja Arriarán", category: "salud", lat: -33.4578, lng: -70.6442, subtitle: "Hospital público" },
  { id: "s-clinica-central", name: "Clínica Central", category: "salud", lat: -33.4461, lng: -70.6499, subtitle: "Clínica privada" },
  { id: "s-san-juan-dios", name: "Hospital San Juan de Dios", category: "salud", lat: -33.4429, lng: -70.6776, subtitle: "Hospital público" },
  { id: "s-felix-bulnes", name: "Hospital Félix Bulnes", category: "salud", lat: -33.4342, lng: -70.7130, subtitle: "Hospital público" },
  { id: "s-redsalud-santiago", name: "Clínica RedSalud Santiago", category: "salud", lat: -33.4547, lng: -70.6908, subtitle: "Clínica privada" },
  { id: "s-mutual-estacion", name: "Hospital del Trabajador / Mutual", category: "salud", lat: -33.4533, lng: -70.6889, subtitle: "Centro de salud" },
  { id: "s-h-trabajador", name: "Hospital del Trabajador ACHS", category: "salud", lat: -33.4422, lng: -70.6311, subtitle: "Hospital" },
  { id: "s-jj-aguirre", name: "Hospital Clínico U. de Chile", category: "salud", lat: -33.4200, lng: -70.6531, subtitle: "Hospital universitario" },
  { id: "s-san-jose", name: "Hospital San José", category: "salud", lat: -33.4146, lng: -70.6532, subtitle: "Hospital público" },
  { id: "s-davila", name: "Clínica Dávila Recoleta", category: "salud", lat: -33.4258, lng: -70.6462, subtitle: "Clínica privada" },
  { id: "s-roberto-rio", name: "Hospital Roberto del Río", category: "salud", lat: -33.4165, lng: -70.6553, subtitle: "Hospital pediátrico" },
  { id: "s-santa-maria", name: "Clínica Santa María", category: "salud", lat: -33.4316, lng: -70.6290, subtitle: "Clínica privada" },
  { id: "s-salvador", name: "Hospital del Salvador", category: "salud", lat: -33.4357, lng: -70.6227, subtitle: "Hospital público" },
  { id: "s-calvo-mackenna", name: "Hospital Luis Calvo Mackenna", category: "salud", lat: -33.4384, lng: -70.6199, subtitle: "Hospital pediátrico" },
  { id: "s-davila-vespucio", name: "Clínica Dávila Vespucio", category: "salud", lat: -33.5162, lng: -70.6003, subtitle: "Clínica privada" },
  { id: "s-bupa-santiago", name: "Clínica Bupa Santiago", category: "salud", lat: -33.5055, lng: -70.6061, subtitle: "Clínica privada" },
  { id: "s-hospital-florida", name: "Hospital Dra. Eloísa Díaz (La Florida)", category: "salud", lat: -33.5180, lng: -70.5917, subtitle: "Hospital público" },
  { id: "s-barros-luco", name: "Hospital Barros Luco", category: "salud", lat: -33.4847, lng: -70.6468, subtitle: "Hospital público" },
  { id: "s-cesfam-cisterna", name: "CESFAM Eduardo Frei / Santa Anselma", category: "salud", lat: -33.5208, lng: -70.6602, subtitle: "Centro de salud" },
  { id: "s-integramedica-centro", name: "IntegraMédica Huérfanos", category: "salud", lat: -33.4394, lng: -70.6531, subtitle: "Centro médico" },
  { id: "s-integramedica-plaza-vespucio", name: "IntegraMédica Plaza Vespucio", category: "salud", lat: -33.5179, lng: -70.5988, subtitle: "Centro médico" },
  { id: "s-integramedica-san-miguel", name: "IntegraMédica San Miguel", category: "salud", lat: -33.4955, lng: -70.6524, subtitle: "Centro médico" },
  { id: "s-temuco-regional", name: "Hospital Regional de Temuco", category: "salud", lat: -38.7385, lng: -72.6008, subtitle: "Hospital público" },
  { id: "s-temuco-alemana", name: "Clínica Alemana de Temuco", category: "salud", lat: -38.7368, lng: -72.6083, subtitle: "Clínica privada" },
  { id: "s-villarrica-hosp", name: "Hospital de Villarrica", category: "salud", lat: -39.2869, lng: -72.2266, subtitle: "Hospital público" },

  // ==================== SUPERMERCADOS ====================
  { id: "sup-lider-amunategui", name: "Líder Express Amunátegui / Catedral", category: "supermercado", lat: -33.4371, lng: -70.6578, subtitle: "Supermercado" },
  { id: "sup-santa-isabel-teatinos", name: "Santa Isabel Teatinos", category: "supermercado", lat: -33.4362, lng: -70.6552, subtitle: "Supermercado" },
  { id: "sup-unimarc-san-pablo", name: "Unimarc San Pablo", category: "supermercado", lat: -33.4335, lng: -70.6609, subtitle: "Supermercado" },
  { id: "sup-tottus-catedral", name: "Tottus Catedral", category: "supermercado", lat: -33.4383, lng: -70.6540, subtitle: "Supermercado" },
  { id: "sup-lider-puente", name: "Líder Express Paseo Puente", category: "supermercado", lat: -33.4352, lng: -70.6508, subtitle: "Supermercado" },
  { id: "sup-santa-isabel-monjitas", name: "Santa Isabel Monjitas / Mac-Iver", category: "supermercado", lat: -33.4379, lng: -70.6462, subtitle: "Supermercado" },
  { id: "sup-lider-santa-rosa", name: "Líder Express Santa Rosa", category: "supermercado", lat: -33.4488, lng: -70.6464, subtitle: "Supermercado" },
  { id: "sup-santa-isabel-prat", name: "Santa Isabel Arturo Prat", category: "supermercado", lat: -33.4519, lng: -70.6498, subtitle: "Supermercado" },
  { id: "sup-lider-portugal", name: "Líder Express Portugal / Argomedo", category: "supermercado", lat: -33.4511, lng: -70.6349, subtitle: "Supermercado" },
  { id: "sup-unimarc-carmen", name: "Unimarc Carmen / Santa Isabel", category: "supermercado", lat: -33.4494, lng: -70.6416, subtitle: "Supermercado" },
  { id: "sup-lider-alameda-republica", name: "Líder Express Alameda / República", category: "supermercado", lat: -33.4481, lng: -70.6666, subtitle: "Supermercado" },
  { id: "sup-unimarc-toesca", name: "Unimarc Toesca / Dieciocho", category: "supermercado", lat: -33.4535, lng: -70.6598, subtitle: "Supermercado" },
  { id: "sup-lider-matta", name: "Líder Matta / Vicuña Mackenna", category: "supermercado", lat: -33.4628, lng: -70.6291, subtitle: "Hipermercado" },
  { id: "sup-jumbo-nunoa", name: "Jumbo Portal Ñuñoa", category: "supermercado", lat: -33.4673, lng: -70.5988, subtitle: "Hipermercado" },
  { id: "sup-lider-irarrazaval", name: "Líder Express Irarrázaval / Seminario", category: "supermercado", lat: -33.4532, lng: -70.6269, subtitle: "Supermercado" },
  { id: "sup-unimarc-irarrazaval", name: "Unimarc Irarrázaval / Pedro de Valdivia", category: "supermercado", lat: -33.4547, lng: -70.6061, subtitle: "Supermercado" },
  { id: "sup-santa-isabel-nunoa", name: "Santa Isabel Irarrázaval / Suecia", category: "supermercado", lat: -33.4541, lng: -70.6152, subtitle: "Supermercado" },
  { id: "sup-lider-grecia", name: "Líder Av. Grecia / Marathon", category: "supermercado", lat: -33.4694, lng: -70.6155, subtitle: "Hipermercado" },
  { id: "sup-santa-isabel-rodrigo", name: "Santa Isabel Guillermo Mann / Vicuña", category: "supermercado", lat: -33.4735, lng: -70.6226, subtitle: "Supermercado" },
  { id: "sup-jumbo-florida-center", name: "Jumbo Florida Center", category: "supermercado", lat: -33.5112, lng: -70.6075, subtitle: "Hipermercado" },
  { id: "sup-lider-vespucio", name: "Líder Mall Plaza Vespucio", category: "supermercado", lat: -33.5194, lng: -70.5979, subtitle: "Hipermercado" },
  { id: "sup-tottus-florida", name: "Tottus Froilán Roa / Plaza Vespucio", category: "supermercado", lat: -33.5162, lng: -70.5982, subtitle: "Supermercado" },
  { id: "sup-unimarc-vicente-valdes", name: "Unimarc Vicente Valdés", category: "supermercado", lat: -33.5269, lng: -70.5955, subtitle: "Supermercado" },
  { id: "sup-santa-isabel-la-florida", name: "Santa Isabel Walker Martínez", category: "supermercado", lat: -33.5218, lng: -70.5931, subtitle: "Supermercado" },
  { id: "sup-jumbo-independencia", name: "Jumbo Mall Barrio Independencia", category: "supermercado", lat: -33.4214, lng: -70.6562, subtitle: "Hipermercado" },
  { id: "sup-lider-independencia", name: "Líder Av. Independencia / Vivaceta", category: "supermercado", lat: -33.4018, lng: -70.6710, subtitle: "Hipermercado" },
  { id: "sup-tottus-conchali", name: "Tottus Vivaceta / Conchalí", category: "supermercado", lat: -33.3886, lng: -70.6778, subtitle: "Supermercado" },
  { id: "sup-unimarc-mapocho", name: "Unimarc Mapocho / Quinta Normal", category: "supermercado", lat: -33.4335, lng: -70.6844, subtitle: "Supermercado" },
  { id: "sup-lider-san-pablo-qn", name: "Líder Express San Pablo / Lourdes", category: "supermercado", lat: -33.4384, lng: -70.6889, subtitle: "Supermercado" },
  { id: "sup-lider-estacion-central", name: "Líder Alameda / Estación Central", category: "supermercado", lat: -33.4527, lng: -70.6885, subtitle: "Hipermercado" },
  { id: "sup-tottus-alameda", name: "Tottus Alameda / Las Rejas", category: "supermercado", lat: -33.4557, lng: -70.7019, subtitle: "Supermercado" },
  { id: "sup-lider-cerrillos", name: "Líder Cerrillos / Departamental", category: "supermercado", lat: -33.4852, lng: -70.6929, subtitle: "Hipermercado" },
  { id: "sup-jumbo-lo-ovalle", name: "Jumbo / Santa Isabel Gran Avenida", category: "supermercado", lat: -33.5169, lng: -70.6584, subtitle: "Supermercado" },
  { id: "sup-lider-gran-av", name: "Líder Express Gran Avenida / La Cisterna", category: "supermercado", lat: -33.5222, lng: -70.6601, subtitle: "Supermercado" },
  { id: "sup-lider-san-joaquin", name: "Líder Vicuña Mackenna / Carlos Valdovinos", category: "supermercado", lat: -33.4867, lng: -70.6203, subtitle: "Hipermercado" },
  { id: "sup-jumbo-san-miguel", name: "Jumbo El Llano / San Miguel", category: "supermercado", lat: -33.4854, lng: -70.6486, subtitle: "Hipermercado" },
  { id: "sup-lider-franklin", name: "Líder Express Franklin", category: "supermercado", lat: -33.4754, lng: -70.6499, subtitle: "Supermercado" },
  { id: "sup-lider-temuco", name: "Líder Prieto Norte / Temuco", category: "supermercado", lat: -38.7380, lng: -72.5934, subtitle: "Hipermercado" },
  { id: "sup-jumbo-temuco", name: "Jumbo Portal Temuco", category: "supermercado", lat: -38.7351, lng: -72.6138, subtitle: "Hipermercado" },
  { id: "sup-unimarc-temuco", name: "Unimarc Centro Temuco", category: "supermercado", lat: -38.7402, lng: -72.5906, subtitle: "Supermercado" },
  { id: "sup-lider-villarrica", name: "Líder Villarrica", category: "supermercado", lat: -39.2889, lng: -72.2248, subtitle: "Supermercado" },
  { id: "sup-eltit-villarrica", name: "Supermercado Eltit Villarrica", category: "supermercado", lat: -39.2856, lng: -72.2279, subtitle: "Supermercado" },

  // ==================== PARQUES Y ÁREAS VERDES ====================
  { id: "p-los-reyes", name: "Parque de los Reyes", category: "parque", lat: -33.4281, lng: -70.6649, subtitle: "Área verde" },
  { id: "p-forestal", name: "Parque Forestal", category: "parque", lat: -33.4355, lng: -70.6437, subtitle: "Área verde" },
  { id: "p-santa-lucia", name: "Cerro Santa Lucía", category: "parque", lat: -33.4402, lng: -70.6435, subtitle: "Parque urbano" },
  { id: "p-almagro", name: "Parque Almagro", category: "parque", lat: -33.4517, lng: -70.6518, subtitle: "Área verde" },
  { id: "p-ohiggins", name: "Parque O'Higgins", category: "parque", lat: -33.4642, lng: -70.6599, subtitle: "Gran parque urbano" },
  { id: "p-san-borja", name: "Parque San Borja", category: "parque", lat: -33.4455, lng: -70.6352, subtitle: "Área verde" },
  { id: "p-bustamante", name: "Parque Bustamante", category: "parque", lat: -33.4446, lng: -70.6317, subtitle: "Parque lineal" },
  { id: "p-quinta-normal", name: "Parque Quinta Normal", category: "parque", lat: -33.4423, lng: -70.6828, subtitle: "Gran parque urbano" },
  { id: "p-estadio-nacional", name: "Parque Estadio Nacional", category: "parque", lat: -33.4654, lng: -70.6105, subtitle: "Parque deportivo" },
  { id: "p-juan-xxiii", name: "Parque Juan XXIII", category: "parque", lat: -33.4622, lng: -70.5947, subtitle: "Área verde" },
  { id: "p-bicentenario-cerrillos", name: "Parque Bicentenario Cerrillos", category: "parque", lat: -33.4894, lng: -70.6952, subtitle: "Gran parque urbano" },
  { id: "p-la-castrina", name: "Parque La Castrina", category: "parque", lat: -33.4945, lng: -70.6258, subtitle: "Área verde" },
  { id: "p-metropolitano", name: "Parque Metropolitano (San Cristóbal)", category: "parque", lat: -33.4254, lng: -70.6334, subtitle: "Parque metropolitano" },
  { id: "p-isla-cautin", name: "Parque Urbano Isla Cautín", category: "parque", lat: -38.7468, lng: -72.5920, subtitle: "Gran parque urbano" },
  { id: "p-costanera-villarrica", name: "Costanera Lago Villarrica", category: "parque", lat: -39.2815, lng: -72.2242, subtitle: "Paseo costero" },

  // ==================== EDUCACIÓN (UNIVERSIDADES E INSTITUTOS) ====================
  { id: "e-uchile-casa", name: "Universidad de Chile (Casa Central)", category: "educacion", lat: -33.4444, lng: -70.6509, subtitle: "Universidad" },
  { id: "e-uchile-beauchef", name: "U. de Chile – Campus Beauchef (FCFM)", category: "educacion", lat: -33.4578, lng: -70.6639, subtitle: "Facultad de Ingeniería" },
  { id: "e-uchile-medicina", name: "U. de Chile – Facultad de Medicina", category: "educacion", lat: -33.4189, lng: -70.6542, subtitle: "Campus Norte" },
  { id: "e-puc-casa", name: "Pontificia U. Católica (Casa Central)", category: "educacion", lat: -33.4408, lng: -70.6409, subtitle: "Universidad" },
  { id: "e-puc-san-joaquin", name: "PUC – Campus San Joaquín", category: "educacion", lat: -33.4986, lng: -70.6132, subtitle: "Campus universitario" },
  { id: "e-usach", name: "Universidad de Santiago (USACH)", category: "educacion", lat: -33.4496, lng: -70.6828, subtitle: "Campus universitario" },
  { id: "e-udp", name: "Universidad Diego Portales (Barrio República)", category: "educacion", lat: -33.4498, lng: -70.6648, subtitle: "Universidad" },
  { id: "e-ucen", name: "Universidad Central", category: "educacion", lat: -33.4524, lng: -70.6524, subtitle: "Universidad" },
  { id: "e-uah", name: "Universidad Alberto Hurtado", category: "educacion", lat: -33.4467, lng: -70.6594, subtitle: "Universidad" },
  { id: "e-duoc-vespucio", name: "Duoc UC Plaza Vespucio", category: "educacion", lat: -33.5162, lng: -70.5989, subtitle: "Instituto profesional" },
  { id: "e-duoc-san-joaquin", name: "Duoc UC San Joaquín", category: "educacion", lat: -33.5003, lng: -70.6164, subtitle: "Instituto profesional" },
  { id: "e-inacap-sur", name: "INACAP Santiago Sur", category: "educacion", lat: -33.4910, lng: -70.6194, subtitle: "Instituto / Universidad" },
  { id: "e-utem-macul", name: "UTEM Campus Macul", category: "educacion", lat: -33.4666, lng: -70.5980, subtitle: "Universidad" },
  { id: "e-umce", name: "UMCE (Pedagógico)", category: "educacion", lat: -33.4637, lng: -70.5984, subtitle: "Universidad" },
  { id: "e-ufro", name: "Universidad de La Frontera (UFRO)", category: "educacion", lat: -38.7470, lng: -72.6172, subtitle: "Universidad" },
  { id: "e-uc-villarrica", name: "Campus Villarrica UC", category: "educacion", lat: -39.2828, lng: -72.2267, subtitle: "Universidad" },

  // ==================== COMERCIO Y MALLS ====================
  { id: "c-vivo-imperio", name: "Mall Vivo Imperio", category: "comercio", lat: -33.4396, lng: -70.6512, subtitle: "Centro comercial" },
  { id: "c-vivo-centro", name: "Mall Vivo El Centro", category: "comercio", lat: -33.4357, lng: -70.6502, subtitle: "Centro comercial" },
  { id: "c-barrio-indep", name: "Mall Barrio Independencia", category: "comercio", lat: -33.4215, lng: -70.6556, subtitle: "Centro comercial" },
  { id: "c-plaza-alameda", name: "Mall Plaza Alameda", category: "comercio", lat: -33.4524, lng: -70.6820, subtitle: "Centro comercial" },
  { id: "c-plaza-vespucio", name: "Mall Plaza Vespucio", category: "comercio", lat: -33.5177, lng: -70.5985, subtitle: "Centro comercial" },
  { id: "c-florida-center", name: "Mall Florida Center", category: "comercio", lat: -33.5117, lng: -70.6079, subtitle: "Centro comercial" },
  { id: "c-portal-nunoa", name: "Mall Portal Ñuñoa", category: "comercio", lat: -33.4671, lng: -70.5984, subtitle: "Centro comercial" },
  { id: "c-plaza-oeste", name: "Mall Plaza Oeste", category: "comercio", lat: -33.5162, lng: -70.7155, subtitle: "Centro comercial" },
  { id: "c-espacio-urbano-cisterna", name: "Intermodal La Cisterna / Comercio", category: "comercio", lat: -33.5372, lng: -70.6641, subtitle: "Centro comercial y transporte" },
  { id: "c-vivo-piedra-roja-san-miguel", name: "Mall Espacio Urbano Gran Avenida", category: "comercio", lat: -33.5048, lng: -70.6542, subtitle: "Centro comercial" },
  { id: "c-portal-temuco", name: "Mall Portal Temuco", category: "comercio", lat: -38.7351, lng: -72.6130, subtitle: "Centro comercial" },
];

// Diccionario de geocodificación instantánea para comunas, sectores y metros frecuentes en Chile
export const CHILE_LOCATIONS_INDEX: Array<{
  keys: string[];
  lat: number;
  lng: number;
  displayName: string;
}> = [
  { keys: ["santiago", "santiago centro", "centro", "plaza de armas"], lat: -33.4429, lng: -70.6539, displayName: "Santiago Centro, Región Metropolitana" },
  { keys: ["nunoa", "ñuñoa", "plaza nunoa", "plaza ñuñoa"], lat: -33.4569, lng: -70.6038, displayName: "Ñuñoa, Región Metropolitana" },
  { keys: ["la florida", "florida", "bellavista de la florida"], lat: -33.5227, lng: -70.5985, displayName: "La Florida, Región Metropolitana" },
  { keys: ["independencia", "hospitales", "plaza chacabuco"], lat: -33.4150, lng: -70.6620, displayName: "Independencia, Región Metropolitana" },
  { keys: ["la cisterna", "cisterna", "lo ovalle"], lat: -33.5280, lng: -70.6610, displayName: "La Cisterna, Región Metropolitana" },
  { keys: ["quinta normal", "parque quinta normal", "gruta de lourdes"], lat: -33.4380, lng: -70.6860, displayName: "Quinta Normal, Región Metropolitana" },
  { keys: ["estacion central", "estación central", "alameda", "las rejas"], lat: -33.4555, lng: -70.6920, displayName: "Estación Central, Región Metropolitana" },
  { keys: ["cerrillos", "metro cerrillos", "parque bicentenario cerrillos"], lat: -33.4900, lng: -70.6950, displayName: "Cerrillos, Región Metropolitana" },
  { keys: ["san joaquin", "san joaquín", "carlos valdovinos"], lat: -33.4920, lng: -70.6200, displayName: "San Joaquín, Región Metropolitana" },
  { keys: ["conchali", "conchalí", "vivaceta"], lat: -33.3880, lng: -70.6750, displayName: "Conchalí, Región Metropolitana" },
  { keys: ["temuco"], lat: -38.7397, lng: -72.5984, displayName: "Temuco, Región de La Araucanía" },
  { keys: ["villarrica"], lat: -39.2857, lng: -72.2279, displayName: "Villarrica, Región de La Araucanía" },
  { keys: ["providencia", "baquedano", "plaza italia"], lat: -33.4320, lng: -70.6150, displayName: "Providencia, Región Metropolitana" },
  { keys: ["san miguel", "el llano"], lat: -33.4960, lng: -70.6520, displayName: "San Miguel, Región Metropolitana" },
  { keys: ["macul"], lat: -33.4900, lng: -70.5980, displayName: "Macul, Región Metropolitana" },
  { keys: ["las condes"], lat: -33.4160, lng: -70.5830, displayName: "Las Condes, Región Metropolitana" },
  { keys: ["recoleta", "patronato"], lat: -33.4100, lng: -70.6410, displayName: "Recoleta, Región Metropolitana" },
  { keys: ["barrio republica", "barrio república", "republica", "república"], lat: -33.4480, lng: -70.6680, displayName: "Barrio República, Santiago" },
  { keys: ["barrio brasil", "cumming"], lat: -33.4400, lng: -70.6670, displayName: "Barrio Brasil, Santiago" },
  { keys: ["santa isabel", "metro santa isabel"], lat: -33.4470, lng: -70.6310, displayName: "Sector Metro Santa Isabel, Santiago" },
  { keys: ["irarrazaval", "irarrázaval", "metro irarrazaval", "metro irarrázaval"], lat: -33.4529, lng: -70.6282, displayName: "Metro Irarrázaval, Ñuñoa" },
  { keys: ["vicente valdes", "vicente valdés", "metro vicente valdes"], lat: -33.5266, lng: -70.5965, displayName: "Metro Vicente Valdés, La Florida" },
  { keys: ["plaza vespucio", "mall plaza vespucio"], lat: -33.5177, lng: -70.5985, displayName: "Mall Plaza Vespucio, La Florida" },
  { keys: ["santa ana", "metro santa ana"], lat: -33.4381, lng: -70.6598, displayName: "Metro Santa Ana, Santiago" },
  { keys: ["toesca", "metro toesca"], lat: -33.4526, lng: -70.6587, displayName: "Metro Toesca, Santiago" },
  { keys: ["parque almagro", "metro parque almagro"], lat: -33.4508, lng: -70.6507, displayName: "Metro Parque Almagro, Santiago" },
  { keys: ["nuble", "ñuble", "metro nuble", "metro ñuble"], lat: -33.4671, lng: -70.6251, displayName: "Metro Ñuble, Ñuñoa / Santiago" },
  { keys: ["franklin", "metro franklin"], lat: -33.4765, lng: -70.6494, displayName: "Metro Franklin, Santiago" },
  { keys: ["cal y canto", "metro cal y canto"], lat: -33.4331, lng: -70.6519, displayName: "Metro Puente Cal y Canto, Santiago" },
  { keys: ["estadio nacional", "metro estadio nacional"], lat: -33.4628, lng: -70.6095, displayName: "Metro Estadio Nacional, Ñuñoa" },
  { keys: ["vicuna mackenna", "vicuña mackenna"], lat: -33.4650, lng: -70.6260, displayName: "Eje Vicuña Mackenna, Santiago / Ñuñoa" },
];
