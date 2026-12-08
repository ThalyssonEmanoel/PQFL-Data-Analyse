import { z } from "zod";
import { UUID_REGEX } from "../utils/uuid.js";

const optionalTrimmedString = z.preprocess(
  (value) => {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed === "" ? undefined : trimmed;
  },
  z.string().min(1)
).optional();

const optionalUuid = z.preprocess(
  (value) => {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed === "" ? undefined : trimmed.toLowerCase();
  },
  z.string().regex(UUID_REGEX, "Id invalido (uuid esperado)")
).optional();

export const listCalculatedQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(500).default(50),
  _id: optionalUuid,
  nome: optionalTrimmedString,
  // Por padrao so o formulario mais recente de cada produtor; "true" lista todos.
  todos_formularios: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

const requiredTrimmedString = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : value),
  z.string().min(1)
);

export const producerPeriodsQuerySchema = z.object({
  producerId: requiredTrimmedString,
});

export default { listCalculatedQuerySchema, producerPeriodsQuerySchema };
