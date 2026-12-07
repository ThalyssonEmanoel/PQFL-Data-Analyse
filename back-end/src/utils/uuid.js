// Formato canonico 8-4-4-4-12. Nao exige bits de versao/variante (RFC 9562) de proposito:
// os ids migrados do Mongo (ObjectId -> uuid) sao validos no Postgres, mas nao sao "v4".
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value) => typeof value === "string" && UUID_REGEX.test(value);

export default isUuid;
