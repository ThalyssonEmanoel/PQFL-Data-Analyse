import { ZodError } from "zod";
import AppError from "../utils/AppError.js";
import HttpStatusCodes from "../utils/HttpStatusCodes.js";
import logger from "../config/logger.js";

const isProd = () => process.env.NODE_ENV === "production";

// 404 para rotas nao registradas (registrar ANTES do errorHandler).
export const notFound = (req, res) => {
  res.status(HttpStatusCodes.NOT_FOUND.code).json({ message: "Rota nao encontrada", requestId: req.id });
};

// Codigos SQLSTATE do PostgreSQL tratados como erro do cliente.
// https://www.postgresql.org/docs/current/errcodes-appendix.html
const PG_UNIQUE_VIOLATION = "23505";
const PG_CLIENT_DATA_ERRORS = new Set([
  "22P02", // invalid_text_representation (ex.: uuid malformado)
  "22007", // invalid_datetime_format
  "23502", // not_null_violation
  "23503", // foreign_key_violation
  "23514", // check_violation
]);

// Handler de erros central. Normaliza Zod, AppError, JWT, PostgreSQL e upstream (axios)
// num payload consistente. Nunca vaza stack/segredos em producao.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, _next) => {
  let status = HttpStatusCodes.INTERNAL_SERVER_ERROR.code;
  const body = { message: HttpStatusCodes.INTERNAL_SERVER_ERROR.message, requestId: req.id };

  if (err instanceof ZodError || err?.issues) {
    status = HttpStatusCodes.BAD_REQUEST.code;
    body.message = "Parametros invalidos";
    body.details = err.issues;
  } else if (err instanceof AppError) {
    status = err.statusCode || HttpStatusCodes.INTERNAL_SERVER_ERROR.code;
    body.message = err.message;
    if (err.code) body.code = err.code;
    if (err.details) body.details = err.details;
  } else if (
    err?.code === "TOKEN_INVALID" ||
    ["JsonWebTokenError", "TokenExpiredError", "NotBeforeError"].includes(err?.name)
  ) {
    status = HttpStatusCodes.UNAUTHORIZED.code;
    body.message = "Token invalido ou expirado";
    body.code = "TOKEN_INVALID";
  } else if (err?.code === PG_UNIQUE_VIOLATION) {
    status = HttpStatusCodes.CONFLICT.code;
    body.message = "Registro duplicado";
    // Nome da constraint (ex.: users_email_key) — nao expoe o valor conflitante.
    if (err.constraint) body.details = { constraint: err.constraint };
  } else if (PG_CLIENT_DATA_ERRORS.has(err?.code)) {
    status = HttpStatusCodes.BAD_REQUEST.code;
    body.message = "Dados invalidos";
    if (err.constraint) body.details = { constraint: err.constraint };
  } else if (err?.response) {
    // Erro de servico externo (axios) — ex.: Coletum.
    status = err.response.status || 502;
    body.message = `Erro ao consultar servico externo: ${err.response.data?.message || err.message}`;
  } else if (err?.statusCode) {
    status = err.statusCode;
    body.message = err.message || body.message;
  }

  const logPayload = {
    err: err?.message,
    code: body.code,
    status,
    requestId: req.id,
    method: req.method,
    url: req.originalUrl,
  };
  if (status >= 500) logger.error(logPayload, "Erro nao tratado");
  else logger.warn(logPayload, "Erro de requisicao");

  // Em producao, nao expor detalhes internos de erros 5xx.
  if (status >= 500 && isProd()) body.message = HttpStatusCodes.INTERNAL_SERVER_ERROR.message;

  res.status(status).json(body);
};

export default errorHandler;
