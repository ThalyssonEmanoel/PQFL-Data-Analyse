import {
  BPA_CATEGORIES,
  DEFAULT_CATEGORY_FIELD_HINTS,
  DEFAULT_CPP_FIELD_HINTS,
  DEFAULT_ID_FIELD_HINTS,
  DEFAULT_NAME_FIELD_HINTS,
  DEFAULT_RESIDUE_FIELD_HINTS,
  GROUP_THRESHOLDS,
  IMPRESCINDIVEL_MAX_GROUP_WHEN_FAILED,
  NOT_APPLICABLE_ANSWERS,
  OFFICIAL_FACTOR_FIELDS,
  PAE_ACTIONS,
  PAE_CPP_LIMIT,
  PAE_CPP_UNIT,
  PAE_RESIDUE_RECENT_ANSWERS,
  PBPA_ACTIONS_BY_CATEGORY,
} from "./constants.js";
import { pseudonymizeProducerId } from "../../utils/pseudonymize.js";

const POSITIVE_ANSWERS = new Set([
  "sim",
  "yes",
  "true",
  "conforme",
  "adequado",
  "ok",
  "atende",
]);

const PARTIAL_ANSWERS = new Set([
  "parcial",
  "parcialmente",
  "emparte",
  "medio",
  "moderado",
]);

const NEGATIVE_ANSWERS = new Set([
  "nao",
  "no",
  "false",
  "naoconforme",
  "inadequado",
  "naoatende",
]);

const RESIDUE_POSITIVE_ANSWERS = new Set([
  "sim",
  "positivo",
  "presente",
  "detectado",
  "contaminado",
  "reprovado",
]);

const RESIDUE_NEGATIVE_ANSWERS = new Set([
  "nao",
  "negativo",
  "ausente",
  "naodetectado",
  "conforme",
  "inexistente",
]);

const COMMON_IDENTITY_WORDS_RE = /(id|codigo|cpf|friendly|user)/i;
const PRODUCER_NAME_WORDS_RE = /(nome|nomeprodutor|produtor|fornecedor)/i;
const PROPERTY_WORDS_RE = /(nomedapropriedade|propriedade|fazenda|sitio|chacara)/i;
const PRIMARY_PRODUCER_NAME_FIELDS = ["nome350925"];

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function round(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function normalizeToken(value) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function stripQuestionIdSuffix(fieldName) {
  return fieldName.replace(/\d+$/g, "");
}

function flattenPayload(payload, parentKey = "", acc = {}) {
  if (Array.isArray(payload)) {
    payload.forEach((value, index) => {
      const nextKey = parentKey ? `${parentKey}.${index}` : `${index}`;
      flattenPayload(value, nextKey, acc);
    });
    return acc;
  }

  if (!isRecord(payload)) {
    if (parentKey) {
      acc[parentKey] = payload;
    }
    return acc;
  }

  for (const [key, value] of Object.entries(payload)) {
    const nextKey = parentKey ? `${parentKey}.${key}` : key;
    if (isRecord(value) || Array.isArray(value)) {
      flattenPayload(value, nextKey, acc);
    } else {
      acc[nextKey] = value;
    }
  }

  return acc;
}

function toNumericValue(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value.trim().replace(",", ".");
    if (!normalized) {
      return null;
    }

    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return null;
}

function normalizeAnswerToScore(value) {
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }

  const numericValue = toNumericValue(value);
  if (numericValue !== null) {
    if (numericValue >= 0 && numericValue <= 1) {
      return numericValue;
    }

    if (numericValue >= 0 && numericValue <= 100) {
      return clamp(numericValue / 100, 0, 1);
    }

    return null;
  }

  if (typeof value === "string") {
    const token = normalizeToken(value);
    if (POSITIVE_ANSWERS.has(token)) {
      return 1;
    }

    if (PARTIAL_ANSWERS.has(token)) {
      return 0.5;
    }

    if (NEGATIVE_ANSWERS.has(token)) {
      return 0;
    }
  }

  return null;
}

function normalizeBooleanAnswer(value) {
  if (typeof value === "boolean") {
    return value;
  }

  const numericValue = toNumericValue(value);
  if (numericValue !== null) {
    return numericValue > 0;
  }

  if (typeof value === "string") {
    const token = normalizeToken(value);
    if (POSITIVE_ANSWERS.has(token)) {
      return true;
    }

    if (NEGATIVE_ANSWERS.has(token)) {
      return false;
    }
  }

  return false;
}

const NOT_APPLICABLE_TOKENS = new Set(NOT_APPLICABLE_ANSWERS.map((a) => normalizeToken(a)));
const RESIDUE_RECENT_TOKENS = new Set(PAE_RESIDUE_RECENT_ANSWERS.map((a) => normalizeToken(a)));

// Classifica a resposta de uma pergunta S/N/NA do checklist:
//   "conforme" | "nao_conforme" | "nao_se_aplica"
// Resposta vazia/nula numa pergunta que existe no formulario = NA (perguntas
// condicionais que o entrevistador pulou). "Parcialmente" continua nao conforme
// (o checklist oficial nao tem resposta parcial).
function classifyChecklistAnswer(value) {
  if (value === null || value === undefined) return "nao_se_aplica";
  if (typeof value === "string") {
    const token = normalizeToken(value);
    if (!token || NOT_APPLICABLE_TOKENS.has(token)) return "nao_se_aplica";
  }
  return normalizeBooleanAnswer(value) ? "conforme" : "nao_conforme";
}

function getLeafFieldName(fieldPath) {
  const segments = fieldPath.split(".");
  return segments[segments.length - 1] ?? fieldPath;
}

function normalizeFieldName(fieldPath) {
  return normalizeToken(stripQuestionIdSuffix(getLeafFieldName(fieldPath)));
}

function buildNormalizedFieldIndex(flatPayload) {
  const index = new Map();
  for (const [key, value] of Object.entries(flatPayload)) {
    const normalizedKey = normalizeFieldName(key);
    const entry = { originalKey: key, value };
    const existing = index.get(normalizedKey);
    if (existing) {
      existing.push(entry);
    } else {
      index.set(normalizedKey, [entry]);
    }
  }
  return index;
}

function findFieldByCandidate(flatPayload, normalizedIndex, candidate) {
  if (candidate in flatPayload) {
    return { fieldName: candidate, value: flatPayload[candidate] };
  }

  const normalizedCandidate = normalizeToken(stripQuestionIdSuffix(candidate));
  if (!normalizedCandidate) {
    return null;
  }

  const entries = normalizedIndex.get(normalizedCandidate);
  if (!entries) {
    return null;
  }

  const leafMatch = entries.find((e) => getLeafFieldName(e.originalKey) === candidate);
  if (leafMatch) {
    return { fieldName: leafMatch.originalKey, value: leafMatch.value };
  }

  return { fieldName: entries[0].originalKey, value: entries[0].value };
}

function findFieldByCandidates(flatPayload, normalizedIndex, candidates) {
  for (const candidate of candidates) {
    const match = findFieldByCandidate(flatPayload, normalizedIndex, candidate);
    if (match) {
      return match;
    }
  }

  return null;
}

function buildFactorDiagnostics(flatPayload, normalizedIndex) {
  const diagnostics = [];

  for (const category of BPA_CATEGORIES) {
    const fields = OFFICIAL_FACTOR_FIELDS[category.key] ?? [];
    const checkedFields = [];
    const failedFields = [];
    const failedFieldLabels = [];
    const missingFields = [];
    // Detalhamento por campo: usado pelo front para listar os itens de cada categoria
    // e indicar quais estao conformes.
    const fieldsDetail = [];
    const failedImprescindiveis = [];
    let conformingItems = 0;
    let applicableItems = 0;
    let notApplicableItems = 0;
    let foundItems = 0;

    for (const fieldDef of fields) {
      const matchedField = findFieldByCandidates(flatPayload, normalizedIndex, fieldDef.keys);
      const fieldName = matchedField?.fieldName ?? fieldDef.keys[0] ?? fieldDef.label;
      checkedFields.push(fieldName);

      // Registra se a pergunta oficial foi de fato encontrada no payload do Coletum.
      const found = Boolean(matchedField);
      if (found) {
        foundItems += 1;
      } else {
        missingFields.push(fieldDef.label);
      }

      // Campo ausente do payload continua contando como nao conforme (formulario
      // incompleto); campo presente mas sem resposta/NA sai do denominador.
      const status = found ? classifyChecklistAnswer(matchedField.value) : "nao_conforme";
      const isConforming = status === "conforme";
      const notApplicable = status === "nao_se_aplica";

      if (notApplicable) {
        notApplicableItems += 1;
      } else {
        applicableItems += 1;
        if (isConforming) {
          conformingItems += 1;
        } else {
          failedFields.push(fieldName);
          failedFieldLabels.push(fieldDef.label);
          if (fieldDef.imprescindivel) failedImprescindiveis.push(fieldDef.label);
        }
      }

      fieldsDetail.push({
        questionId: fieldDef.questionId ?? null,
        label: fieldDef.label,
        fieldName,
        imprescindivel: Boolean(fieldDef.imprescindivel),
        found,
        status,
        conforming: isConforming,
        notApplicable,
      });
    }

    // Conformidade = conformes / aplicaveis. Sem itens aplicaveis a categoria
    // fica sem nota (null) e o peso dela e redistribuido no total.
    const conformity = applicableItems ? conformingItems / applicableItems : null;
    diagnostics.push({
      key: category.key,
      label: category.label,
      conformity: conformity === null ? null : round(conformity, 4),
      gap: conformity === null ? null : round(1 - conformity, 4),
      checkedFields,
      failedFields,
      failedFieldLabels,
      failedImprescindiveis,
      definedCount: fields.length,
      applicableCount: applicableItems,
      notApplicableCount: notApplicableItems,
      foundCount: foundItems,
      missingFields,
      fields: fieldsDetail,
    });
  }

  // Piores primeiro; categorias sem nota (todas NA) vao para o fim.
  diagnostics.sort((a, b) => (a.conformity ?? 2) - (b.conformity ?? 2));
  return diagnostics;
}

function uniqueStrings(values) {
  return Array.from(new Set(values));
}

function mapPayloadKeyToCategory(normalizedFieldName, categoryFieldHints) {
  let selectedCategory = null;
  let bestHintLength = 0;

  for (const category of BPA_CATEGORIES) {
    const hints = categoryFieldHints[category.key] ?? [];

    for (const hint of hints) {
      const normalizedHint = normalizeToken(hint);
      if (!normalizedHint) {
        continue;
      }

      if (normalizedFieldName.includes(normalizedHint) && normalizedHint.length > bestHintLength) {
        selectedCategory = category.key;
        bestHintLength = normalizedHint.length;
      }
    }
  }

  return selectedCategory;
}

function isMatchingHint(fieldName, hints) {
  const normalizedFieldName = normalizeToken(stripQuestionIdSuffix(fieldName));
  return hints.some((hint) => normalizedFieldName.includes(normalizeToken(hint)));
}

function hasAlphaNumeric(value) {
  return /[a-z0-9]/i.test(value);
}

function getTextValue(value) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function scoreIdentityField(fieldName, value, hints, identityType) {
  const leafFieldName = getLeafFieldName(fieldName);
  const rawNormalizedField = normalizeToken(leafFieldName);
  const normalizedField = normalizeFieldName(fieldName);
  const textValue = getTextValue(value);
  if (!textValue) {
    return Number.NEGATIVE_INFINITY;
  }

  const normalizedValue = normalizeToken(textValue);
  if (!normalizedValue || !hasAlphaNumeric(normalizedValue)) {
    return Number.NEGATIVE_INFINITY;
  }

  let bestHintScore = 0;
  for (const hint of hints) {
    const rawNormalizedHint = normalizeToken(hint);
    const normalizedHint = normalizeToken(stripQuestionIdSuffix(hint));
    if (!normalizedHint) {
      continue;
    }

    if (rawNormalizedHint && rawNormalizedField === rawNormalizedHint) {
      bestHintScore = Math.max(bestHintScore, normalizedHint.length + 260);
      continue;
    }

    if (normalizedField === normalizedHint) {
      bestHintScore = Math.max(bestHintScore, normalizedHint.length + 140);
      continue;
    }

    if (normalizedField.includes(normalizedHint)) {
      bestHintScore = Math.max(bestHintScore, normalizedHint.length + 50);
    }
  }

  if (!bestHintScore) {
    return Number.NEGATIVE_INFINITY;
  }

  const answerLikeTokens = new Set([
    ...POSITIVE_ANSWERS,
    ...NEGATIVE_ANSWERS,
    ...PARTIAL_ANSWERS,
    ...RESIDUE_POSITIVE_ANSWERS,
    ...RESIDUE_NEGATIVE_ANSWERS,
  ]);
  if (answerLikeTokens.has(normalizedValue)) {
    return Number.NEGATIVE_INFINITY;
  }

  let score = bestHintScore;

  if (identityType === "id") {
    if (COMMON_IDENTITY_WORDS_RE.test(fieldName)) {
      score += 30;
    }
    if (/^[a-z0-9._-]{2,40}$/i.test(textValue)) {
      score += 35;
    }
    if (/^\d{6,14}$/.test(textValue.replace(/\D/g, ""))) {
      score += 15;
    }
    if (textValue.length > 60) {
      score -= 40;
    }
  } else {
    if (PRODUCER_NAME_WORDS_RE.test(normalizedField)) {
      score += 30;
    }
    if (/^nome\d*$/.test(normalizedField)) {
      score += 90;
    }
    if (PROPERTY_WORDS_RE.test(normalizedField)) {
      score -= 65;
    }
    if (/\b(sim|nao|parcial|true|false)\b/i.test(textValue)) {
      score -= 70;
    }
    if (/[a-zA-Z]/.test(textValue)) {
      score += 30;
    }
    if (textValue.length >= 3 && textValue.length <= 120) {
      score += 20;
    }
  }

  return score;
}

function getBestIdentityValueByHint(flatPayload, hints, identityType) {
  let bestValue = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const [fieldName, value] of Object.entries(flatPayload)) {
    const score = scoreIdentityField(fieldName, value, hints, identityType);
    if (score > bestScore) {
      bestScore = score;
      bestValue = value;
    }
  }

  return Number.isFinite(bestScore) ? bestValue : null;
}

function buildFallbackProducerId(rawPayload) {
  const seed = JSON.stringify(rawPayload);
  let hash = 0;

  for (let index = 0; index < seed.length; index += 1) {
    const charCode = seed.charCodeAt(index);
    hash = (hash << 5) - hash + charCode;
    hash |= 0;
  }

  return `sem-id-${Math.abs(hash).toString(36).slice(0, 8) || "00000000"}`;
}

function normalizeProducerId(value) {
  const text = getTextValue(value);
  if (!text) {
    return null;
  }

  const compact = text.replace(/\s+/g, " ").trim();
  if (!compact || compact.length > 80) {
    return null;
  }

  const normalized = normalizeToken(compact);
  if (!normalized || POSITIVE_ANSWERS.has(normalized) || NEGATIVE_ANSWERS.has(normalized)) {
    return null;
  }

  return compact;
}

function normalizeProducerName(value) {
  const text = getTextValue(value);
  if (!text) {
    return null;
  }

  const compact = text.replace(/\s+/g, " ").trim();
  if (!compact || compact.length > 160) {
    return null;
  }

  const normalized = normalizeToken(compact);
  if (!normalized || POSITIVE_ANSWERS.has(normalized) || NEGATIVE_ANSWERS.has(normalized)) {
    return null;
  }

  return compact;
}

function getPrimaryProducerNameValue(flatPayload, normalizedIndex) {
  const primaryMatch = findFieldByCandidates(
    flatPayload,
    normalizedIndex,
    PRIMARY_PRODUCER_NAME_FIELDS,
  );

  return primaryMatch?.value ?? null;
}

function getHighestNumericValueByHint(normalizedIndex, hints) {
  const normalizedHints = hints.map((hint) => normalizeToken(hint));
  const values = [];

  for (const [normalizedKey, entries] of normalizedIndex) {
    if (!normalizedHints.some((hint) => normalizedKey.includes(hint))) {
      continue;
    }

    for (const { value } of entries) {
      const numericValue = toNumericValue(value);
      if (numericValue !== null) {
        values.push(numericValue);
      }
    }
  }

  if (!values.length) {
    return null;
  }

  return Math.max(...values);
}

// Retorna { detected, answer }: `answer` e a resposta textual que disparou (ou a
// ultima resposta de tempo encontrada), exibida no front como contexto.
function detectResidue(normalizedIndex, residueHints) {
  const normalizedHints = residueHints.map((hint) => normalizeToken(hint));
  let lastTextAnswer = null;

  for (const [normalizedKey, entries] of normalizedIndex) {
    if (!normalizedHints.some((hint) => normalizedKey.includes(hint))) {
      continue;
    }

    for (const { value } of entries) {
      if (typeof value === "boolean") {
        if (value) {
          return { detected: true, answer: null };
        }
        continue;
      }

      const numericValue = toNumericValue(value);
      if (numericValue !== null) {
        if (numericValue > 0) {
          return { detected: true, answer: null };
        }
        continue;
      }

      if (typeof value === "string" && value.trim()) {
        const token = normalizeToken(value);
        lastTextAnswer = value.trim();
        // Pergunta de tempo ("Menos de 3 meses"...): problema recente dispara.
        if (RESIDUE_RECENT_TOKENS.has(token) || RESIDUE_POSITIVE_ANSWERS.has(token)) {
          return { detected: true, answer: value.trim() };
        }
      }
    }
  }

  return { detected: false, answer: lastTextAnswer };
}

function buildCategoryHintMap(customHints) {
  const hintMap = {};

  for (const category of BPA_CATEGORIES) {
    hintMap[category.key] = [
      ...(DEFAULT_CATEGORY_FIELD_HINTS[category.key] ?? []),
      ...(customHints?.[category.key] ?? []),
    ];
  }

  return hintMap;
}

function classifyProducer(totalScore) {
  if (totalScore >= GROUP_THRESHOLDS.G1) {
    return "G1";
  }

  if (totalScore >= GROUP_THRESHOLDS.G2) {
    return "G2";
  }

  return "G3";
}

// Deriva o peso de cada categoria proporcionalmente ao numero de campos oficiais
// (perguntas S/N com campo no Coletum) mapeados nela, normalizando para somar 100.
// Mantem o calculo consistente mesmo quando o mapeamento de OFFICIAL_FACTOR_FIELDS
// muda, sem depender dos pesos informativos de BPA_CATEGORIES.
export function buildCategoryWeights() {
  const counts = {};
  let total = 0;
  for (const category of BPA_CATEGORIES) {
    const count = (OFFICIAL_FACTOR_FIELDS[category.key] ?? []).length;
    counts[category.key] = count;
    total += count;
  }

  const weights = {};
  for (const category of BPA_CATEGORIES) {
    // Sem arredondar: arredondar aqui fazia 50,00 virar 49,99 (G2 -> G3).
    weights[category.key] = total > 0 ? (counts[category.key] / total) * 100 : category.weight;
  }

  return weights;
}

export function mapAndScoreProducer(rawPayload, customOptions = {}) {
  const options = {
    lowScoreThreshold: customOptions.lowScoreThreshold ?? 0.5,
    categoryFieldHints: customOptions.categoryFieldHints ?? {},
    cppFieldHints: customOptions.cppFieldHints ?? DEFAULT_CPP_FIELD_HINTS,
    residueFieldHints: customOptions.residueFieldHints ?? DEFAULT_RESIDUE_FIELD_HINTS,
    idFieldHints: customOptions.idFieldHints ?? DEFAULT_ID_FIELD_HINTS,
    nameFieldHints: customOptions.nameFieldHints ?? DEFAULT_NAME_FIELD_HINTS,
  };

  const categoryHintMap = buildCategoryHintMap(options.categoryFieldHints);
  const flatPayload = flattenPayload(rawPayload);
  const normalizedIndex = buildNormalizedFieldIndex(flatPayload);
  const factorDiagnostics = buildFactorDiagnostics(flatPayload, normalizedIndex);

  const scoreBuckets = {};
  const fieldBuckets = {};
  const unmappedScoredFields = [];

  for (const category of BPA_CATEGORIES) {
    scoreBuckets[category.key] = [];
    fieldBuckets[category.key] = [];
  }

  for (const [fieldName, value] of Object.entries(flatPayload)) {
    const answerScore = normalizeAnswerToScore(value);
    if (answerScore === null) {
      continue;
    }

    const normalizedFieldName = normalizeToken(stripQuestionIdSuffix(fieldName));
    const categoryKey = mapPayloadKeyToCategory(normalizedFieldName, categoryHintMap);

    if (!categoryKey) {
      unmappedScoredFields.push(fieldName);
      continue;
    }

    scoreBuckets[categoryKey].push(answerScore);
    fieldBuckets[categoryKey].push(fieldName);
  }

  const categoryScores = {};
  const categoryWeights = buildCategoryWeights();
  let totalScore = 0;

  // Peso das categorias que tem ao menos um item aplicavel. Categorias 100% NA
  // saem do calculo e o peso delas e redistribuido proporcionalmente.
  let applicableWeight = 0;

  for (const category of BPA_CATEGORIES) {
    const officialDiagnostic = factorDiagnostics.find((item) => item.key === category.key);
    const fallbackValues = scoreBuckets[category.key];
    const fallbackRawScore = fallbackValues.length
      ? fallbackValues.reduce((sum, current) => sum + current, 0) / fallbackValues.length
      : 0;

    const hasOfficialFields = Boolean(officialDiagnostic?.checkedFields.length);
    // null = categoria sem itens aplicaveis (todas NA).
    const rawScore = hasOfficialFields ? officialDiagnostic.conformity : fallbackRawScore;
    const questionCount = hasOfficialFields
      ? officialDiagnostic?.checkedFields.length ?? 0
      : fallbackValues.length;
    const matchedFields = hasOfficialFields
      ? officialDiagnostic?.checkedFields ?? []
      : fieldBuckets[category.key];

    const weight = categoryWeights[category.key];
    const applicable = rawScore !== null;
    const weightedScore = applicable ? rawScore * weight : 0;

    if (applicable) {
      totalScore += weightedScore;
      applicableWeight += weight;
    }

    categoryScores[category.key] = {
      key: category.key,
      label: category.label,
      weight: round(weight, 2),
      rawScore: applicable ? round(rawScore, 4) : null,
      weightedScore: round(weightedScore, 2),
      questionCount,
      applicableCount: officialDiagnostic?.applicableCount ?? questionCount,
      notApplicableCount: officialDiagnostic?.notApplicableCount ?? 0,
      matchedFields,
    };
  }

  // Normaliza para 0-100 considerando apenas o peso aplicavel.
  const finalScore = applicableWeight > 0 ? round((totalScore / applicableWeight) * 100, 2) : 0;

  // Imprescindiveis nao conformes impedem o G1.
  const failedImprescindiveis = factorDiagnostics.flatMap((d) =>
    d.failedImprescindiveis.map((label) => ({ categoryKey: d.key, label })),
  );
  const scoreGroup = classifyProducer(finalScore);
  const cappedByImprescindivel =
    failedImprescindiveis.length > 0 &&
    scoreGroup === "G1" &&
    IMPRESCINDIVEL_MAX_GROUP_WHEN_FAILED !== "G1";
  const group = cappedByImprescindivel ? IMPRESCINDIVEL_MAX_GROUP_WHEN_FAILED : scoreGroup;

  const producerIdValue = getBestIdentityValueByHint(flatPayload, options.idFieldHints, "id");
  const producerNameValue =
    getPrimaryProducerNameValue(flatPayload, normalizedIndex) ??
    getBestIdentityValueByHint(flatPayload, options.nameFieldHints, "name");

  const normalizedProducerId = normalizeProducerId(producerIdValue);
  const normalizedProducerName = normalizeProducerName(producerNameValue);

  // LGPD: o identificador natural do produtor e o CPF. Ele nunca sai daqui em
  // claro — vira um pseudonimo estavel (HMAC) usado na tela, na URL e nos logs.
  const producerId =
    normalizedProducerId
      ? pseudonymizeProducerId(normalizedProducerId)
      : normalizedProducerName
        ? `prod-${normalizeToken(normalizedProducerName).slice(0, 24)}`
        : buildFallbackProducerId(rawPayload);
  const producerName = normalizedProducerName ?? `Produtor ${producerId}`;

  const cpp = getHighestNumericValueByHint(normalizedIndex, options.cppFieldHints);
  const residue = detectResidue(normalizedIndex, options.residueFieldHints);
  const hasResidue = residue.detected;
  const cppAboveLimit = cpp !== null && cpp > PAE_CPP_LIMIT;

  const paeReasons = [];
  if (cppAboveLimit) {
    paeReasons.push(
      `PAE Grupo 1: CPP acima do limite (${PAE_CPP_LIMIT.toLocaleString("pt-BR")} ${PAE_CPP_UNIT}): ${cpp.toLocaleString("pt-BR")} ${PAE_CPP_UNIT}`,
    );
  }
  if (hasResidue) {
    paeReasons.push(
      residue.answer
        ? `PAE Grupo 2: Problema recente com resíduos de medicamentos no leite (${residue.answer})`
        : "PAE Grupo 2: Presença de resíduos ou substâncias estranhas detectada",
    );
  }

  let pbpaCategories = factorDiagnostics
    .filter(
      (diagnostic) =>
        diagnostic.conformity !== null && diagnostic.conformity <= options.lowScoreThreshold,
    )
    .map((diagnostic) => diagnostic.key);

  if (!pbpaCategories.length) {
    pbpaCategories = BPA_CATEGORIES.filter((category) => {
      const score = categoryScores[category.key];
      return (
        score.questionCount > 0 &&
        score.rawScore !== null &&
        score.rawScore <= options.lowScoreThreshold
      );
    }).map((category) => category.key);
  }

  // Categorias com item imprescindivel nao conforme entram sempre no PBPA.
  pbpaCategories = uniqueStrings([
    ...pbpaCategories,
    ...failedImprescindiveis.map((item) => item.categoryKey),
  ]);

  const pbpaActions = uniqueStrings(
    pbpaCategories.flatMap((categoryKey) => PBPA_ACTIONS_BY_CATEGORY[categoryKey] ?? []),
  );

  const paeActions = uniqueStrings([
    ...(cppAboveLimit ? PAE_ACTIONS.cpp : []),
    ...(hasResidue ? PAE_ACTIONS.residuos : []),
  ]);

  // Cobertura de campos oficiais por categoria: quantos campos S/N esperados
  // foram realmente encontrados no payload do Coletum (comparacao campo x Coletum).
  const officialFieldsCoverage = factorDiagnostics.map((diagnostic) => ({
    key: diagnostic.key,
    label: diagnostic.label,
    definedCount: diagnostic.definedCount,
    foundCount: diagnostic.foundCount,
    missingFields: diagnostic.missingFields,
  }));

  return {
    producerId,
    producerName,
    totalScore: finalScore,
    group,
    categoryScores,
    actions: {
      inPAE: paeReasons.length > 0,
      paeReasons,
      pbpaCategories,
      pbpaActions,
      paeActions,
      factorDiagnostics,
      // Imprescindiveis nao conformes e o efeito deles na classificacao.
      failedImprescindiveis,
      groupByScore: scoreGroup,
      cappedByImprescindivel,
    },
    metrics: {
      cpp,
      cppUnit: PAE_CPP_UNIT,
      cppLimit: PAE_CPP_LIMIT,
      cppAboveLimit,
      hasResidue,
      residueAnswer: residue.answer,
      // Nenhuma pergunta do checklist respondida: nota 0 nao reflete o produtor.
      incompleteForm: applicableWeight === 0,
    },
    officialFieldsCoverage,
    unmappedScoredFields,
    rawPayload,
  };
}

export function mapAndScoreProducers(rawPayloads, customOptions = {}) {
  return rawPayloads.map((payload) => mapAndScoreProducer(payload, customOptions));
}
