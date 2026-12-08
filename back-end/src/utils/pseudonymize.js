import { createHmac } from "node:crypto";
import logger from "../config/logger.js";

// LGPD (art. 13, §4 / art. 46): o CPF do produtor nao deve aparecer na tela, na
// URL nem nos logs. Este modulo transforma o identificador natural (CPF) em um
// pseudonimo estavel e nao reversivel sem o segredo.
//
// Por que HMAC e nao um hash simples: existem so ~10^9 CPFs possiveis, entao um
// SHA-256 puro do CPF e revertido por forca bruta em minutos. Com HMAC + segredo
// guardado fora do banco, o pseudonimo so pode ser recalculado por quem tem a chave.
//
// ATENCAO: trocar PRODUCER_ID_SECRET muda todos os IDs — rode o recalculo
// (POST /suppliers-calculated/calculate) logo em seguida.

const DEV_FALLBACK_SECRET = "pqfl-dev-only-producer-id-secret";
let warned = false;

function getSecret() {
  const secret = process.env.PRODUCER_ID_SECRET;
  if (secret && secret.length >= 32) return secret;

  if (process.env.NODE_ENV === "production") {
    throw new Error("PRODUCER_ID_SECRET ausente ou curto (minimo 32 caracteres).");
  }
  if (!warned) {
    warned = true;
    logger.warn("PRODUCER_ID_SECRET nao definido — usando segredo de desenvolvimento.");
  }
  return DEV_FALLBACK_SECRET;
}

// Normaliza o identificador (so digitos quando parecer CPF/CNPJ) para que
// "123.456.789-00" e "12345678900" gerem o mesmo pseudonimo.
function canonical(value) {
  const text = String(value).trim();
  const digits = text.replace(/\D/g, "");
  return digits.length === 11 || digits.length === 14 ? digits : text.toLowerCase();
}

export function pseudonymizeProducerId(value) {
  const digest = createHmac("sha256", getSecret()).update(canonical(value)).digest("hex");
  return `p-${digest.slice(0, 16)}`;
}

// Mascara um CPF para exibicao (ex.: ***.456.789-**). Para outros valores, mantem
// so os 3 ultimos caracteres.
export function maskDocument(value) {
  if (value === null || value === undefined || value === "") return value;
  const text = String(value);
  const digits = text.replace(/\D/g, "");
  if (digits.length === 11) return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  if (text.length <= 3) return "***";
  return `${"*".repeat(Math.max(3, text.length - 3))}${text.slice(-3)}`;
}
