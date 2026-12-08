import {
  BPA_CATEGORIES,
  G1_EXTRA_ACTIONS,
  GROUP_THRESHOLDS,
  IMPRESCINDIVEL_MAX_GROUP_WHEN_FAILED,
  OFFICIAL_FACTOR_FIELDS,
  PAE_ACTIONS,
  PAE_CPP_LIMIT,
  PAE_CPP_UNIT,
  PAE_RESIDUE_RECENT_ANSWERS,
  PBPA_ACTIONS_BY_CATEGORY,
} from "./Categorize/constants.js";
import { buildCategoryWeights } from "./Categorize/scoring.js";

// Fonte unica das regras de negocio do PQFL para o front-end. Antes, categorias,
// pesos, acoes e o limite de CPP eram copiados a mao em front-end/src/constants/bpa.js
// e saiam de sincronia. O front agora carrega tudo daqui (GET /bpa/regras).
class BpaRulesService {
  static getRules() {
    const weights = buildCategoryWeights();
    return {
      categories: BPA_CATEGORIES.map((c, index) => ({
        key: c.key,
        label: c.label,
        number: index + 1,
        weight: Math.round(weights[c.key] * 100) / 100,
        questionCount: (OFFICIAL_FACTOR_FIELDS[c.key] ?? []).length,
        imprescindivelCount: (OFFICIAL_FACTOR_FIELDS[c.key] ?? []).filter((f) => f.imprescindivel)
          .length,
      })),
      groupThresholds: { ...GROUP_THRESHOLDS },
      imprescindivelMaxGroupWhenFailed: IMPRESCINDIVEL_MAX_GROUP_WHEN_FAILED,
      pae: {
        cppLimit: PAE_CPP_LIMIT,
        cppUnit: PAE_CPP_UNIT,
        residueRecentAnswers: [...PAE_RESIDUE_RECENT_ANSWERS],
      },
      actions: {
        pbpaByCategory: PBPA_ACTIONS_BY_CATEGORY,
        pae: PAE_ACTIONS,
        g1Extra: G1_EXTRA_ACTIONS,
      },
    };
  }
}

export default BpaRulesService;
