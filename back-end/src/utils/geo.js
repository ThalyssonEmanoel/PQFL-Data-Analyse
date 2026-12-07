// Extrai a localizacao (GeoJSON Point) de uma resposta do Coletum.
// O nome do campo varia por formulario (ex.: "localizacao350929"), entao
// procuramos qualquer valor no formato { type: "Point", coordinates: [lng, lat] }.
export function extractLocationPoint(answer) {
  if (!answer || typeof answer !== "object") return null;

  for (const value of Object.values(answer)) {
    const point = normalizePoint(value);
    if (point) return point;
  }
  return null;
}

// Normaliza um valor para { lat, lng } quando for um GeoJSON Point valido.
function normalizePoint(value) {
  if (!value || typeof value !== "object") return null;
  if (value.type !== "Point" || !Array.isArray(value.coordinates)) return null;

  const [lng, lat] = value.coordinates;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  // Coordenadas geograficas validas.
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  return { lat, lng };
}
