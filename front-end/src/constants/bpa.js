import { reactive } from "vue";
import http from "@/services/http.js";

// Regras de negocio do PQFL no front-end.
//
// A FONTE UNICA e o back-end (GET /bpa/regras, que le
// back-end/src/services/Categorize/constants.js). Este arquivo so guarda o que e
// de apresentacao (cores e nomes dos grupos) e containers reativos que
// loadBpaRules() preenche. Como os objetos sao reativos e preenchidos "in place",
// os componentes que importam BPA_CATEGORIES, CATEGORY_NUMBER etc. re-renderizam
// sozinhos quando as regras chegam.

// --- Conteudo de dominio (preenchido por loadBpaRules) ----------------------

// [{ key, label, number, weight, questionCount, imprescindivelCount }]
export const BPA_CATEGORIES = reactive([]);

// key -> label
export const CATEGORY_LABELS = reactive({});

// key -> { index (1-based), roman }
export const CATEGORY_NUMBER = reactive({});

// key -> [acoes]
export const PBPA_ACTIONS_BY_CATEGORY = reactive({});

// { cpp: [...], residuos: [...] }
export const PAE_ACTIONS = reactive({ cpp: [], residuos: [] });

export const G1_EXTRA_ACTIONS = reactive([]);

// Limites e regras do PAE / classificacao.
export const BPA_RULES = reactive({
  loaded: false,
  groupThresholds: { G1: 80, G2: 50 },
  imprescindivelMaxGroupWhenFailed: "G2",
  pae: { cppLimit: null, cppUnit: "", residueRecentAnswers: [] },
});

// --- Apresentacao ------------------------------------------------------------

export const GROUPS = reactive({
  G1: {
    key: "G1",
    label: "G1 — Excelência",
    short: "G1",
    description: "",
    color: "#16a34a",
    soft: "rgba(22, 163, 74, 0.12)",
  },
  G2: {
    key: "G2",
    label: "G2 — Em evolução",
    short: "G2",
    description: "",
    color: "#f59e0b",
    soft: "rgba(245, 158, 11, 0.14)",
  },
  G3: {
    key: "G3",
    label: "G3 — Atenção",
    short: "G3",
    description: "",
    color: "#ef4444",
    soft: "rgba(239, 68, 68, 0.12)",
  },
});

export const GROUP_ORDER = ["G1", "G2", "G3"];

function updateGroupDescriptions() {
  const { G1, G2 } = BPA_RULES.groupThresholds;
  GROUPS.G1.description = `Pontuação ≥ ${G1} e nenhum item imprescindível não conforme. Fornecedor consolidado nas boas práticas.`;
  GROUPS.G2.description = `Pontuação entre ${G2} e ${G1 - 1}. Em desenvolvimento, requer acompanhamento.`;
  GROUPS.G3.description = `Pontuação < ${G2}. Prioridade de intervenção técnica.`;
}
updateGroupDescriptions();

// Retorna metadados do grupo com fallback seguro.
export function groupMeta(group) {
  return GROUPS[group] || {
    key: group || "—",
    label: group || "Sem grupo",
    short: group || "—",
    description: "",
    color: "#94a3b8",
    soft: "rgba(148, 163, 184, 0.12)",
  };
}

// Converte um numero inteiro (1..14) em algarismo romano. As 14 categorias BPA
// correspondem aos itens I a XIV do checklist oficial do MAPA.
export function toRoman(num) {
  const table = [
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let n = Number(num) || 0;
  let out = "";
  for (const [value, symbol] of table) {
    while (n >= value) {
      out += symbol;
      n -= value;
    }
  }
  return out;
}

// Formata a CPP com a unidade do formulario (ex.: "1.455 mil UFC/mL").
export function formatCpp(value, unit = BPA_RULES.pae.cppUnit) {
  if (value === null || value === undefined) return "—";
  const n = Number(value).toLocaleString("pt-BR");
  return unit ? `${n} ${unit}` : n;
}

// --- Carga das regras ----------------------------------------------------------

function replaceObject(target, source) {
  for (const key of Object.keys(target)) delete target[key];
  Object.assign(target, source);
}

let loading = null;

// Busca as regras uma vez por sessao (chamadas concorrentes compartilham a promessa).
export function loadBpaRules({ force = false } = {}) {
  if (BPA_RULES.loaded && !force) return Promise.resolve(BPA_RULES);
  if (loading && !force) return loading;

  loading = http
    .get("/bpa/regras")
    .then(({ data }) => {
      BPA_CATEGORIES.splice(0, BPA_CATEGORIES.length, ...data.categories);

      replaceObject(
        CATEGORY_LABELS,
        Object.fromEntries(data.categories.map((c) => [c.key, c.label])),
      );
      replaceObject(
        CATEGORY_NUMBER,
        Object.fromEntries(
          data.categories.map((c) => [c.key, { index: c.number, roman: toRoman(c.number) }]),
        ),
      );
      replaceObject(PBPA_ACTIONS_BY_CATEGORY, data.actions.pbpaByCategory || {});
      PAE_ACTIONS.cpp = data.actions.pae?.cpp || [];
      PAE_ACTIONS.residuos = data.actions.pae?.residuos || [];
      G1_EXTRA_ACTIONS.splice(0, G1_EXTRA_ACTIONS.length, ...(data.actions.g1Extra || []));

      BPA_RULES.groupThresholds = data.groupThresholds;
      BPA_RULES.imprescindivelMaxGroupWhenFailed = data.imprescindivelMaxGroupWhenFailed;
      BPA_RULES.pae = data.pae;
      BPA_RULES.loaded = true;
      updateGroupDescriptions();
      return BPA_RULES;
    })
    .catch((err) => {
      loading = null; // permite nova tentativa
      throw err;
    });

  return loading;
}

// Monta o catalogo de acoes padrao de um grupo, agrupado por categoria.
// Mesma regra de back-end/src/services/Categorize/period-dataset.js (buildGroupActionCatalog):
//  - G3: todas as categorias BPA.
//  - G1/G2: categorias que aparecem nos PBPA dos produtores do grupo (uniao);
//           sem produtores carregados, cai no fallback de todas as categorias.
//  - Acoes PAE entram quando o grupo nao e G1 ou ha algum produtor em PAE no grupo.
//  - G1 recebe as acoes extras preventivas.
//
// `items` sao os fornecedores calculados ja carregados no dashboard
// (cada um com actions.pbpaCategories e actions.inPAE).
export function buildGroupActionCatalog(group, items = []) {
  const inGroup = items.filter((it) => it.group === group);

  const categorySet = new Set();
  if (group === "G3") {
    BPA_CATEGORIES.forEach((c) => categorySet.add(c.key));
  } else {
    inGroup.forEach((it) => {
      (it.actions?.pbpaCategories || []).forEach((k) => categorySet.add(k));
    });
  }
  if (categorySet.size === 0) {
    BPA_CATEGORIES.forEach((c) => categorySet.add(c.key));
  }

  const categories = BPA_CATEGORIES.filter((c) => categorySet.has(c.key)).map((c) => ({
    key: c.key,
    label: c.label,
    actions: PBPA_ACTIONS_BY_CATEGORY[c.key] || [],
  }));

  const hasPaeInGroup = inGroup.some((it) => it.actions?.inPAE);
  const includePae = group !== "G1" || hasPaeInGroup;
  const paeActions = includePae ? [...PAE_ACTIONS.cpp, ...PAE_ACTIONS.residuos] : [];

  const extraActions = group === "G1" ? [...G1_EXTRA_ACTIONS] : [];

  const totalActions =
    categories.reduce((sum, c) => sum + c.actions.length, 0) + paeActions.length + extraActions.length;

  return { categories, paeActions, extraActions, totalActions };
}
