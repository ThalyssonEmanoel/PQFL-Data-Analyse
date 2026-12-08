// Extrai a localizacao (GeoJSON Point) de uma resposta do Coletum.
// O nome do campo varia por formulario (ex.: "localizacao350929"), entao
// procuramos qualquer valor no formato { type: "Point", coordinates: [lng, lat] }.
//
// O Coletum grava a maior parte das localizacoes SEM o "type" (so
// { coordinates: [lng, lat] }) — na base atual, 610 de 817 envios. Antes esses
// pontos eram descartados e o mapa mostrava ~1/4 dos produtores.
export function extractLocationPoint(answer) {
  if (!answer || typeof answer !== "object") return null;

  for (const value of Object.values(answer)) {
    const point = normalizePoint(value);
    if (point) return point;
  }
  return null;
}

// Retangulo envolvente do Brasil (inclui Fernando de Noronha e Trindade). O PQFL e
// um programa nacional: ponto fora daqui e erro de coleta (ex.: lat 9, lng 10, na
// Africa) e, se entrasse no mapa, o enquadramento iria parar no Atlantico.
const BRAZIL_BOUNDS = { minLat: -34, maxLat: 6, minLng: -74, maxLng: -28 };

// Normaliza um valor para { lat, lng } quando for um ponto valido.
function normalizePoint(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (value.type !== undefined && value.type !== "Point") return null;
  if (!Array.isArray(value.coordinates) || value.coordinates.length < 2) return null;

  const [lng, lat] = value.coordinates;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (
    lat < BRAZIL_BOUNDS.minLat ||
    lat > BRAZIL_BOUNDS.maxLat ||
    lng < BRAZIL_BOUNDS.minLng ||
    lng > BRAZIL_BOUNDS.maxLng
  ) {
    return null;
  }

  return { lat, lng };
}
