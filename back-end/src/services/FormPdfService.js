import {
  BPA_CATEGORIES,
  G1_EXTRA_ACTIONS,
  GROUP_THRESHOLDS,
  PAE_CPP_LIMIT,
  PAE_CPP_UNIT,
  PBPA_ACTIONS_BY_CATEGORY,
} from "./Categorize/constants.js";
import { buildAnswerSections } from "./pdf/answerCatalog.js";
import {
  COLORS,
  FONTS,
  GROUP_FILL,
  GROUP_TEXT,
  area,
  bulletList,
  callout,
  createReportDocument,
  decoratePages,
  drawLabel,
  drawTable,
  drawText,
  ensureSpace,
  hLine,
  keyValueRows,
  kpiGrid,
  labelWidth,
  paragraph,
  pill,
  progressBar,
  sectionTitle,
  statusIcon,
  subheading,
  textHeight,
} from "./pdf/layout.js";

// ---------------------------------------------------------------------------
// Relatorio em PDF de um formulario/produtor (GET /suppliers/:id/pdf).
//
// Secoes opcionais (?secoes=resumo,pae,...); sem o parametro saem todas.
// "identificacao" controla os dados pessoais: sem ela o relatorio usa so o
// pseudonimo do produtor (minimizacao, LGPD art. 6o, III).
// ---------------------------------------------------------------------------

export const REPORT_SECTIONS = [
  { key: "resumo", label: "Resumo da avaliação" },
  { key: "pae", label: "Plano de Ação Emergencial (PAE)" },
  { key: "imprescindiveis", label: "Itens imprescindíveis" },
  { key: "categorias", label: "Pontuação por categoria" },
  { key: "pbpa", label: "Plano de Boas Práticas Agropecuárias (PBPA)" },
  { key: "checklist", label: "Checklist detalhado" },
  { key: "historico", label: "Histórico por período" },
  { key: "respostas", label: "Demais respostas do formulário" },
  { key: "identificacao", label: "Dados de identificação" },
];
export const REPORT_SECTION_KEYS = REPORT_SECTIONS.map((s) => s.key);

// "resumo,pae" -> ["resumo", "pae"] (na ordem do relatorio). Ausente -> todas.
// Nenhuma secao valida -> null (o controller responde 400).
export function parseReportSections(raw) {
  if (raw === undefined || raw === null) return [...REPORT_SECTION_KEYS];
  const requested = [raw]
    .flat()
    .join(",")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const valid = REPORT_SECTION_KEYS.filter((key) => requested.includes(key));
  return valid.length ? valid : null;
}

// ---- Formatacao -----------------------------------------------------------
// Fuso das datas do relatorio: o do usuario (o front envia o do navegador em
// `fuso_horario`, igual ao PDF da Visao Geral), senao REPORT_TIMEZONE, senao o de
// Rondonia, onde ficam os produtores do PQFL.
export const DEFAULT_TIME_ZONE = "America/Porto_Velho";

function isTimeZone(zone) {
  if (typeof zone !== "string" || !zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimeZone(requested) {
  if (isTimeZone(requested)) return requested;
  if (isTimeZone(process.env.REPORT_TIMEZONE)) return process.env.REPORT_TIMEZONE;
  return DEFAULT_TIME_ZONE;
}

function dateFormatters(timeZone) {
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone, day: "2-digit", month: "2-digit", year: "numeric" });
  const dateTime = new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return {
    date: (value) => (toDate(value) ? date.format(toDate(value)) : "—"),
    dateTime: (value) => (toDate(value) ? dateTime.format(toDate(value)).replace(",", " às") : "—"),
  };
}

const ONE =new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const TWO = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const INT = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

const toDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const formatScore = (value) => (Number.isFinite(Number(value)) && value !== null ? ONE.format(Number(value)) : "—");
const formatPercent = (ratio) => (ratio === null || ratio === undefined ? "N/A" : `${Math.round(Number(ratio) * 100)}%`);
const formatCpp = (value, unit) =>
  value === null || value === undefined || !Number.isFinite(Number(value)) ? "Sem registro" : `${INT.format(Number(value))} ${unit}`;
const formatDelta = (delta) => (delta === null ? "—" : `${delta > 0 ? "+" : ""}${ONE.format(delta)}`);

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI"];
const CATEGORY_INFO = new Map(BPA_CATEGORIES.map((c, i) => [c.key, { ...c, roman: ROMAN[i] ?? String(i + 1) }]));

const GROUP_RANGE = {
  G1: `${GROUP_THRESHOLDS.G1} pontos ou mais`,
  G2: `de ${GROUP_THRESHOLDS.G2} a menos de ${GROUP_THRESHOLDS.G1} pontos`,
  G3: `menos de ${GROUP_THRESHOLDS.G2} pontos`,
};

const conformityColor = (ratio) =>
  ratio === null || ratio === undefined ? COLORS.na : ratio >= 0.8 ? GROUP_FILL.G1 : ratio >= 0.5 ? GROUP_FILL.G2 : GROUP_FILL.G3;

const STATUS_LABEL = { conforme: "Conforme", nao_conforme: "Não conforme", nao_se_aplica: "Não se aplica" };
const STATUS_COLOR = { conforme: COLORS.ok, nao_conforme: COLORS.bad, nao_se_aplica: COLORS.soft };

function fieldStatus(field) {
  if (STATUS_LABEL[field?.status]) return field.status;
  if (field?.notApplicable) return "nao_se_aplica";
  return field?.conforming ? "conforme" : "nao_conforme";
}

function situationOf(actions = {}, metrics = {}) {
  if (actions.inPAE) return { value: "Em PAE", short: "PAE", tone: "danger", color: COLORS.bad };
  if (metrics.incompleteForm) return { value: "Sem avaliação", short: "Sem avaliação", tone: "info", color: COLORS.soft };
  if (actions.pbpaCategories?.length) return { value: "Em PBPA", short: "PBPA", tone: "warning", color: "#b45309" };
  return { value: "Regular", short: "Regular", tone: "success", color: COLORS.ok };
}

const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

// ---- Relatorio --------------------------------------------------------------
// Monta o documento inteiro (o controller so faz pipe + end). Gerar tudo antes de
// enviar os headers permite responder erro em JSON se algo falhar no meio.
export function createProducerReport({
  supplier,
  calculated,
  history = null,
  sections = REPORT_SECTION_KEYS,
  generatedAt = new Date(),
  timeZone,
}) {
  const include = new Set(sections);
  const fmt = dateFormatters(resolveTimeZone(timeZone));
  const answer = supplier?.answer ?? {};
  const showIdentity = include.has("identificacao");
  const rawName = typeof answer._nome350925 === "string" ? answer._nome350925.trim() : "";
  const producerName = calculated?.producerName || rawName || null;
  const pseudonym = calculated?.producerId || null;
  const displayName = showIdentity && producerName ? producerName : pseudonym ? `Produtor ${pseudonym}` : "Produtor";

  const doc = createReportDocument({
    title: `Relatório do produtor — ${displayName}`,
    subject: "Avaliação de Boas Práticas Agropecuárias (BPA) — PQFL",
  });

  const ctx = {
    doc,
    supplier,
    calculated,
    history,
    include,
    displayName,
    pseudonym,
    showIdentity,
    generatedAt,
    fmt,
    actions: calculated?.actions ?? {},
    metrics: calculated?.metrics ?? {},
    diagnostics: new Map((calculated?.actions?.factorDiagnostics ?? []).map((d) => [d.key, d])),
    answers: buildAnswerSections(answer, {
      includeIdentification: showIdentity,
      skipOfficial: include.has("checklist") && Boolean(calculated),
      submittedBy: supplier?.meta_data?.created_by_user_name ?? null,
    }),
  };

  drawCover(ctx);
  if (!calculated) {
    callout(doc, {
      tone: "warning",
      title: "Formulário ainda não calculado",
      blocks: [
        {
          text: "Este envio ainda não tem pontuação. Rode o recálculo (Administração) para incluir a avaliação BPA; o relatório traz apenas as respostas do formulário.",
        },
      ],
    });
  }
  if (showIdentity) drawIdentification(ctx);
  if (calculated) {
    if (include.has("resumo")) drawSummary(ctx);
    if (include.has("pae")) drawPae(ctx);
    if (include.has("imprescindiveis")) drawImprescindiveis(ctx);
    if (include.has("categorias")) drawCategories(ctx);
    if (include.has("pbpa")) drawPbpa(ctx);
    if (include.has("checklist")) drawChecklist(ctx);
    if (include.has("historico")) drawHistory(ctx);
  }
  if (include.has("respostas")) drawAnswers(ctx);

  const stamp = `gerado em ${fmt.dateTime(generatedAt)}`;
  decoratePages(doc, {
    headerLeft: `Relatório do produtor — ${truncate(displayName, 60)}`,
    headerRight: calculated ? `${calculated.group} · ${formatScore(calculated.totalScore)} pontos` : "",
    footerLeft: showIdentity
      ? `PQFL Dashboard · ${stamp} · Uso restrito: contém dados pessoais (LGPD)`
      : `PQFL Dashboard · ${stamp} · Dados pessoais omitidos`,
  });
  return doc;
}

// ---- Capa ---------------------------------------------------------------------
function drawCover(ctx) {
  const { doc, calculated, supplier, displayName, pseudonym, generatedAt, fmt } = ctx;
  const { left, width } = area(doc);
  const badgeWidth = calculated ? 92 : 0;
  const nameWidth = width - badgeWidth - (badgeWidth ? 18 : 0);
  const nameHeight = textHeight(doc, displayName, { font: FONTS.bold, size: 19, width: nameWidth, lineGap: 1 });
  const bandHeight = Math.max(114, 46 + nameHeight + 34);

  doc.rect(0, 0, doc.page.width, bandHeight).fill(COLORS.brand);
  drawLabel(doc, "PQFL · RELATÓRIO DE AVALIAÇÃO DE BOAS PRÁTICAS (BPA)", left, 28, {
    font: FONTS.bold,
    size: 7.5,
    color: "#cfe3d3",
    characterSpacing: 0.5,
  });
  drawText(doc, displayName, left, 44, { font: FONTS.bold, size: 19, color: COLORS.white, width: nameWidth, lineGap: 1 });
  const meta = [
    pseudonym && !displayName.includes(pseudonym) ? `ID do produtor: ${pseudonym}` : null,
    supplier?.coletumId ? `Formulário Coletum nº ${supplier.coletumId}` : null,
  ]
    .filter(Boolean)
    .join("    ·    ");
  drawLabel(doc, meta, left, 44 + nameHeight + 8, { size: 8.5, color: "#dcebdf" });

  if (calculated) {
    const x = left + width - badgeWidth;
    const y = 26;
    const height = bandHeight - 52;
    const group = calculated.group;
    const middle = x + badgeWidth / 2;
    doc.roundedRect(x, y, badgeWidth, height, 8).fill(COLORS.white);
    doc.roundedRect(x, y, badgeWidth, 5, 2).fill(GROUP_FILL[group] ?? COLORS.muted);
    drawLabel(doc, "GRUPO", middle, y + 12, { font: FONTS.bold, size: 6.5, color: COLORS.soft, align: "center", characterSpacing: 0.6 });
    drawLabel(doc, group ?? "—", middle, y + 22, { font: FONTS.bold, size: 20, color: GROUP_TEXT[group] ?? COLORS.text, align: "center" });
    drawLabel(doc, `${formatScore(calculated.totalScore)} pontos`, middle, y + height - 14, {
      font: FONTS.bold,
      size: 8.5,
      color: COLORS.soft,
      align: "center",
    });
  }

  // Faixa de datas logo abaixo da capa.
  const items = [
    ["Envio do formulário", fmt.dateTime(supplier?.meta_data?.created_at)],
    ["Cálculo da pontuação", fmt.dateTime(calculated?.calculatedAt)],
    ["Relatório gerado em", fmt.dateTime(generatedAt)],
  ];
  const y = bandHeight + 14;
  const columnWidth = width / items.length;
  items.forEach(([label, value], i) => {
    const x = left + i * columnWidth;
    drawLabel(doc, label.toUpperCase(), x, y, { font: FONTS.bold, size: 6.8, color: COLORS.soft, characterSpacing: 0.3 });
    drawLabel(doc, value, x, y + 11, { font: FONTS.bold, size: 9.5, color: COLORS.text });
  });
  hLine(doc, left, left + width, y + 30);
  doc.x = left;
  doc.y = y + 34;
}

// ---- Identificacao ----------------------------------------------------------
function drawIdentification(ctx) {
  const { doc, answers } = ctx;
  sectionTitle(doc, "Identificação", {
    subtitle: "Dados pessoais do produtor e da propriedade. CPF e RG saem mascarados (LGPD).",
  });
  if (!answers.identification.length) {
    paragraph(doc, "O formulário não traz dados de identificação.");
    return;
  }
  keyValueRows(doc, answers.identification, { labelRatio: 0.34 });
}

// ---- Resumo -----------------------------------------------------------------
function checklistTotals(diagnostics) {
  let conforming = 0;
  let applicable = 0;
  let notApplicable = 0;
  for (const diag of diagnostics.values()) {
    for (const field of diag.fields ?? []) {
      const status = fieldStatus(field);
      if (status === "nao_se_aplica") notApplicable += 1;
      else {
        applicable += 1;
        if (status === "conforme") conforming += 1;
      }
    }
  }
  return { conforming, applicable, notApplicable };
}

function drawSummary(ctx) {
  const { doc, calculated, actions, metrics, diagnostics } = ctx;
  sectionTitle(doc, "Resumo da avaliação", {
    subtitle: "Pontuação BPA, classificação do produtor e indicadores críticos de qualidade do leite",
  });

  const group = calculated.group;
  const capped = Boolean(actions.cappedByImprescindivel && actions.groupByScore && actions.groupByScore !== group);
  const situation = situationOf(actions, metrics);
  const cppUnit = metrics.cppUnit ?? PAE_CPP_UNIT;
  const cppLimit = metrics.cppLimit ?? PAE_CPP_LIMIT;
  const cppHigh = metrics.cppAboveLimit ?? (metrics.cpp !== null && metrics.cpp !== undefined && metrics.cpp > cppLimit);
  const totals = checklistTotals(diagnostics);
  const pbpaCount = actions.pbpaCategories?.length ?? 0;

  kpiGrid(doc, [
    {
      label: "Pontuação BPA",
      value: `${formatScore(calculated.totalScore)} / 100`,
      color: GROUP_TEXT[group] ?? COLORS.text,
      hint: "Média ponderada das 14 categorias do checklist",
    },
    {
      label: "Grupo",
      value: group ?? "—",
      color: GROUP_TEXT[group] ?? COLORS.text,
      hint: capped
        ? `A pontuação levaria ao ${actions.groupByScore}; limitado por item imprescindível`
        : GROUP_RANGE[group] ?? "",
    },
    {
      label: "Situação",
      value: situation.value,
      color: situation.color,
      tone: situation.tone,
      hint: actions.inPAE
        ? "Plano de Ação Emergencial vigente"
        : metrics.incompleteForm
          ? "Checklist BPA não respondido"
          : pbpaCount
          ? `${pbpaCount} categoria(s) com ações de melhoria`
          : "Sem plano de ação pendente",
    },
    {
      label: "CPP (última análise)",
      value: formatCpp(metrics.cpp, cppUnit),
      valueSize: 13,
      color: cppHigh ? COLORS.bad : COLORS.text,
      tone: cppHigh ? "danger" : null,
      hint: cppHigh ? `Acima do limite PAE de ${formatCpp(cppLimit, cppUnit)}` : `Limite PAE: ${formatCpp(cppLimit, cppUnit)}`,
    },
    {
      label: "Resíduos de medicamentos no leite",
      value: metrics.residueAnswer || (metrics.hasResidue ? "Detectado" : "Sem registro"),
      valueSize: 12,
      color: metrics.hasResidue ? COLORS.bad : COLORS.text,
      tone: metrics.hasResidue ? "danger" : null,
      hint: metrics.hasResidue ? "Problema recente: dispara PAE" : "Não dispara PAE",
    },
    {
      label: "Checklist BPA",
      value: totals.applicable ? `${totals.conforming} de ${totals.applicable}` : "Não respondido",
      valueSize: totals.applicable ? 14 : 12,
      hint: !totals.applicable
        ? "nenhum item aplicável respondido"
        : totals.notApplicable
        ? `itens conformes · ${totals.notApplicable} não se aplica(m)`
        : "itens conformes entre os aplicáveis",
    },
  ]);

  if (metrics.incompleteForm) {
    callout(doc, {
      tone: "warning",
      title: "Formulário sem respostas do checklist",
      blocks: [
        {
          text: `Nenhuma pergunta do checklist BPA foi respondida neste envio. A pontuação 0 e o grupo ${group} não refletem a situação real do produtor; confira o envio no Coletum.`,
        },
      ],
    });
  }
}

// ---- PAE ----------------------------------------------------------------------
function drawPae(ctx) {
  const { doc, actions, metrics } = ctx;
  sectionTitle(doc, "Plano de Ação Emergencial (PAE)", {
    subtitle: "Disparado por CPP acima do limite (PAE Grupo 1) ou por problema recente com resíduos de medicamentos no leite (PAE Grupo 2)",
  });
  if (actions.inPAE) {
    callout(doc, {
      tone: "danger",
      title: "Produtor em PAE: não conformidades críticas",
      blocks: [
        { heading: "Motivos", bullets: actions.paeReasons ?? [] },
        { heading: "Ações recomendadas", bullets: actions.paeActions ?? [] },
      ],
    });
    return;
  }
  const unit = metrics.cppUnit ?? PAE_CPP_UNIT;
  const limit = metrics.cppLimit ?? PAE_CPP_LIMIT;
  const cppText =
    metrics.cpp === null || metrics.cpp === undefined
      ? "CPP sem registro no formulário"
      : `CPP de ${formatCpp(metrics.cpp, unit)}, dentro do limite de ${formatCpp(limit, unit)}`;
  const residueText = metrics.residueAnswer
    ? `última ocorrência de resíduos: "${metrics.residueAnswer}"`
    : "sem registro de problema com resíduos";
  callout(doc, {
    tone: "success",
    title: "Nenhum critério de PAE disparado",
    blocks: [{ text: `${cppText}; ${residueText}.` }],
  });
}

// ---- Imprescindiveis ------------------------------------------------------------
function drawImprescindiveis(ctx) {
  const { doc, calculated, actions, diagnostics } = ctx;
  sectionTitle(doc, "Itens imprescindíveis", {
    subtitle: "Itens obrigatórios do Manual MAPA: se algum aplicável estiver não conforme, o produtor não pode ficar no G1 e a categoria entra no PBPA",
  });

  const failed = actions.failedImprescindiveis ?? [];
  const capped = actions.cappedByImprescindivel && actions.groupByScore && actions.groupByScore !== calculated.group;
  const fields = [];
  for (const category of BPA_CATEGORIES) {
    for (const field of diagnostics.get(category.key)?.fields ?? []) {
      if (field.imprescindivel) fields.push(field);
    }
  }
  const applicable = fields.filter((f) => fieldStatus(f) !== "nao_se_aplica").length;
  if (failed.length) {
    const blocks = [];
    if (capped) {
      blocks.push({
        text: `A pontuação levaria ao ${actions.groupByScore}, mas o produtor fica no ${calculated.group} até regularizar estes itens.`,
      });
    }
    blocks.push({
      bullets: failed.map((item) => {
        const info = CATEGORY_INFO.get(item.categoryKey);
        return info ? `${item.label} (${info.roman}. ${info.label})` : item.label;
      }),
    });
    callout(doc, { tone: "warning", title: `${failed.length} item(ns) imprescindível(is) não conforme(s)`, blocks });
  } else if (fields.length && !applicable) {
    callout(doc, {
      tone: "info",
      title: "Nenhum item imprescindível se aplica a este formulário",
      blocks: [{ text: "Os itens imprescindíveis ficaram sem resposta ou marcados como não se aplica." }],
    });
  } else {
    callout(doc, { tone: "success", title: "Todos os itens imprescindíveis aplicáveis estão conformes" });
  }

  // Situacao de todos os itens imprescindiveis verificados.
  if (fields.length) {
    subheading(doc, "Situação de cada item imprescindível");
    checklistRows(doc, fields, { showImprescindivelTag: false });
  }
}

// ---- Pontuacao por categoria --------------------------------------------------
function drawCategories(ctx) {
  const { doc, calculated, diagnostics } = ctx;
  sectionTitle(doc, "Pontuação por categoria", {
    subtitle: "Conformidade e pontos de cada uma das 14 categorias do checklist BPA (Manual PQFL/MAPA)",
  });

  const scores = calculated.categoryScores ?? {};
  const rows = BPA_CATEGORIES.map((category) => {
    const score = scores[category.key] ?? {};
    const diag = diagnostics.get(category.key);
    const fields = diag?.fields ?? [];
    const applicable = fields.length
      ? fields.filter((f) => fieldStatus(f) !== "nao_se_aplica").length
      : score.applicableCount ?? score.questionCount ?? 0;
    const conforming = fields.length
      ? fields.filter((f) => fieldStatus(f) === "conforme").length
      : Math.round((score.rawScore ?? 0) * applicable);
    return {
      roman: CATEGORY_INFO.get(category.key)?.roman,
      label: category.label,
      weight: score.weight ?? category.weight,
      rawScore: score.rawScore === undefined ? null : score.rawScore,
      weightedScore: score.weightedScore ?? 0,
      applicable,
      conforming,
      notApplicable: score.notApplicableCount ?? 0,
    };
  });
  const totalRow = { total: true, label: "Pontuação total", rawScore: Number(calculated.totalScore) / 100, weightedScore: calculated.totalScore };

  drawTable(doc, {
    columns: [
      { header: "Nº", width: 28, align: "center", text: (r) => r.roman ?? "", font: () => FONTS.bold, color: () => COLORS.soft },
      { header: "Categoria", width: "*", text: (r) => r.label },
      { header: "Peso", width: 40, align: "right", text: (r) => (r.total ? "100" : TWO.format(r.weight)) },
      {
        header: "Conformidade",
        width: 112,
        render: (d, r, box) => {
          const barWidth = box.w - 34;
          const color = r.total ? GROUP_FILL[calculated.group] ?? COLORS.brand : conformityColor(r.rawScore);
          progressBar(d, box.x, box.y + 2.5, barWidth, 5, r.rawScore ?? 0, color);
          drawLabel(d, formatPercent(r.rawScore), box.x + box.w, box.y, {
            font: FONTS.bold,
            size: 8.2,
            color: r.rawScore === null ? COLORS.soft : COLORS.text,
            align: "right",
          });
        },
      },
      {
        header: "Pontos",
        width: 48,
        align: "right",
        font: () => FONTS.bold,
        text: (r) => (r.total ? formatScore(r.weightedScore) : TWO.format(r.weightedScore)),
      },
      {
        header: "Itens conformes",
        width: 76,
        align: "right",
        color: () => COLORS.soft,
        text: (r) => {
          if (r.total) return "";
          if (!r.applicable) return r.notApplicable ? `${r.notApplicable} N/A` : "—";
          const base = `${r.conforming} de ${r.applicable}`;
          return r.notApplicable ? `${base}\n+${r.notApplicable} N/A` : base;
        },
      },
    ],
    rows: [...rows, totalRow],
    rowStyle: (r) => (r.total ? { fill: COLORS.brandSoft, font: FONTS.bold, topRule: true } : {}),
  });
  paragraph(
    doc,
    "Conformidade = itens conformes ÷ itens aplicáveis da categoria; pontos = conformidade × peso. A pontuação total soma os pontos e normaliza pelo peso das categorias aplicáveis (categorias em que nenhum item se aplica saem do cálculo).",
    { size: 7.6 },
  );
}

// ---- PBPA -----------------------------------------------------------------------
function drawPbpa(ctx) {
  const { doc, calculated, actions, diagnostics } = ctx;
  const keys = actions.pbpaCategories ?? [];
  sectionTitle(doc, "Plano de Boas Práticas Agropecuárias (PBPA)", {
    subtitle: keys.length
      ? `${keys.length} categoria(s) abaixo do nível de conformidade, com as ações de melhoria contínua recomendadas`
      : "Ações de melhoria contínua por categoria",
  });

  if (!keys.length && ctx.metrics.incompleteForm) {
    callout(doc, {
      tone: "info",
      title: "Sem plano de boas práticas",
      blocks: [{ text: "Nenhuma pergunta do checklist foi respondida, então não há categorias avaliadas para o PBPA." }],
    });
  } else if (!keys.length) {
    callout(doc, { tone: "success", title: "Nenhuma categoria em PBPA", blocks: [{ text: "Todas as categorias avaliadas estão no nível de conformidade esperado." }] });
  }
  for (const key of keys) {
    const info = CATEGORY_INFO.get(key);
    const diag = diagnostics.get(key);
    const title = info ? `${info.roman}. ${info.label}` : diag?.label ?? key;
    const conformity = diag?.conformity;
    subheading(doc, title, {
      right: conformity === null || conformity === undefined ? "" : `${formatPercent(conformity)} de conformidade`,
      keepWithNext: 44,
    });
    bulletList(doc, PBPA_ACTIONS_BY_CATEGORY[key] ?? []);
    if (diag?.failedFieldLabels?.length) {
      paragraph(doc, `Itens pendentes: ${diag.failedFieldLabels.join("; ")}`, { size: 7.8, gapAfter: 4 });
    }
  }

  if (calculated.group === "G1") {
    subheading(doc, "Ações preventivas para manter o G1");
    bulletList(doc, G1_EXTRA_ACTIONS);
  }
}

// ---- Checklist detalhado ------------------------------------------------------
function checklistRows(doc, fields, { showImprescindivelTag = true } = {}) {
  const { left, width } = area(doc);
  const statusWidth = 74;
  const textX = left + 20;
  const textWidth = width - 20 - statusWidth - 8;
  fields.forEach((field, index) => {
    const status = fieldStatus(field);
    const labelHeight = textHeight(doc, field.label, { size: 8.8, width: textWidth });
    const tags = [];
    if (showImprescindivelTag && field.imprescindivel) tags.push({ text: "IMPRESCINDÍVEL", bg: "#fef3c7", color: "#92400e" });
    if (field.found === false) tags.push({ text: "CAMPO AUSENTE NO FORMULÁRIO", bg: "#f1f5f9", color: COLORS.soft });
    const height = Math.max(20, labelHeight + (tags.length ? 15 : 0) + 10);
    ensureSpace(doc, height);

    const y = doc.y;
    if (index % 2 === 1) doc.rect(left, y, width, height).fill(COLORS.zebra);
    statusIcon(doc, status, left + 8, y + 10, 5);
    drawText(doc, field.label, textX, y + 5, { size: 8.8, width: textWidth });
    let tagX = textX;
    for (const tag of tags) {
      tagX += pill(doc, tag.text, tagX, y + 5 + labelHeight + 1.5, { bg: tag.bg, color: tag.color }) + 4;
    }
    drawLabel(doc, STATUS_LABEL[status], left + width - 4, y + 6, {
      font: FONTS.bold,
      size: 8,
      color: STATUS_COLOR[status],
      align: "right",
    });
    hLine(doc, left, left + width, y + height, { color: "#eef2f6", width: 0.5 });
    doc.y = y + height;
  });
}

function drawLegend(doc) {
  const { left } = area(doc);
  ensureSpace(doc, 16);
  const y = doc.y;
  let x = left;
  for (const [status, text] of [
    ["conforme", "Conforme"],
    ["nao_conforme", "Não conforme"],
    ["nao_se_aplica", "Não se aplica (fora do cálculo)"],
  ]) {
    statusIcon(doc, status, x + 5, y + 5, 4.5);
    x += 14 + drawLabel(doc, text, x + 13, y + 1.5, { size: 7.8, color: COLORS.soft }) + 16;
  }
  doc.y = y + 16;
}

function drawChecklist(ctx) {
  const { doc, diagnostics } = ctx;
  sectionTitle(doc, "Checklist detalhado", {
    subtitle: "Situação de cada item oficial do checklist (Manual PQFL/MAPA) verificado neste formulário",
  });
  if (ctx.metrics.incompleteForm) {
    callout(doc, {
      tone: "info",
      title: "Checklist não respondido",
      blocks: [{ text: "Nenhum item do checklist BPA foi respondido neste formulário; não há situação item a item para exibir." }],
    });
    return;
  }
  drawLegend(doc);

  for (const category of BPA_CATEGORIES) {
    const info = CATEGORY_INFO.get(category.key);
    const diag = diagnostics.get(category.key);
    const fields = diag?.fields ?? [];
    const applicable = fields.filter((f) => fieldStatus(f) !== "nao_se_aplica").length;
    const conforming = fields.filter((f) => fieldStatus(f) === "conforme").length;
    const right = !fields.length
      ? ""
      : diag.conformity === null || diag.conformity === undefined || !applicable
        ? "Não se aplica"
        : `${formatPercent(diag.conformity)} · ${conforming} de ${applicable} conforme(s)`;
    subheading(doc, `${info.roman}. ${category.label}`, { right, keepWithNext: 24 });
    if (!fields.length) {
      paragraph(doc, "Sem itens detalhados para esta categoria (recalcule as pontuações para atualizar o diagnóstico).", { size: 8 });
      continue;
    }
    checklistRows(doc, fields);
  }
}

// ---- Historico ------------------------------------------------------------------
function drawHistory(ctx) {
  const { doc, history, supplier, fmt } = ctx;
  const periods = history?.periods ?? [];
  sectionTitle(doc, "Histórico por período", {
    subtitle: "Evolução das avaliações deste produtor: uma avaliação por período (mês de envio), a mais recente de cada um",
    // Sem historico o conteudo e uma frase: nao vale abrir pagina nova so por ela.
    keepWithNext: periods.length < 2 ? 24 : 70,
  });

  if (periods.length < 2) {
    paragraph(
      doc,
      periods.length === 1
        ? "Há apenas um período registrado para este produtor. O histórico aparece quando houver avaliações em dois ou mais períodos."
        : "Histórico indisponível para este produtor.",
    );
    return;
  }

  const rows = periods
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((p) => history.snapshots?.[p.key])
    .filter(Boolean)
    .map((snapshot, i, list) => ({
      ...snapshot,
      delta: i > 0 ? Number(snapshot.totalScore) - Number(list[i - 1].totalScore) : null,
    }));
  const currentTime = toDate(supplier?.meta_data?.created_at)?.getTime();
  const isCurrent = (row) => currentTime !== undefined && toDate(row.recordedAt)?.getTime() === currentTime;

  drawTable(doc, {
    columns: [
      { header: "Período", width: "*", text: (r) => (isCurrent(r) ? `${r.periodLabel} (este formulário)` : r.periodLabel), font: (r) => (isCurrent(r) ? FONTS.bold : FONTS.regular) },
      { header: "Enviado em", width: 64, text: (r) => fmt.date(r.recordedAt) },
      { header: "Pontuação", width: 58, align: "right", font: () => FONTS.bold, text: (r) => formatScore(r.totalScore) },
      {
        header: "Variação",
        width: 52,
        align: "right",
        text: (r) => formatDelta(r.delta),
        color: (r) => (r.delta > 0 ? COLORS.ok : r.delta < 0 ? COLORS.bad : COLORS.soft),
      },
      {
        header: "Grupo",
        width: 44,
        align: "center",
        render: (d, r, box) => {
          if (!r.group) return;
          const w = labelWidth(d, r.group, { font: FONTS.bold, size: 6.8 }) + 10;
          pill(d, r.group, box.x + (box.w - w) / 2, box.y - 1, { bg: GROUP_FILL[r.group] ?? COLORS.muted, color: COLORS.white });
        },
      },
      { header: "Situação", width: 56, text: (r) => situationOf(r.actions, r.metrics).short, color: (r) => situationOf(r.actions, r.metrics).color },
      { header: "CPP", width: 86, align: "right", text: (r) => formatCpp(r.metrics?.cpp, r.metrics?.cppUnit ?? PAE_CPP_UNIT) },
    ],
    rows,
  });
}

// ---- Demais respostas ---------------------------------------------------------
function drawAnswers(ctx) {
  const { doc, answers, include, calculated, showIdentity } = ctx;
  const checklistElsewhere = include.has("checklist") && Boolean(calculated);
  sectionTitle(doc, "Demais respostas do formulário", {
    subtitle: checklistElsewhere
      ? "Respostas que não entram na pontuação BPA, agrupadas por tema (as do checklist estão na seção Checklist detalhado)"
      : "Respostas do formulário agrupadas por tema",
  });

  if (!answers.groups.length) {
    paragraph(doc, "Nenhuma outra resposta registrada neste formulário.");
  }
  for (const group of answers.groups) {
    subheading(doc, group.title, { right: `${group.rows.length} resposta(s)` });
    keyValueRows(doc, group.rows);
  }

  const notes = [];
  if (answers.omittedEmpty) notes.push(`${answers.omittedEmpty} pergunta(s) sem resposta não foram listadas.`);
  if (!showIdentity) notes.push("Dados de identificação (nome, documentos, contato, endereço e localização) omitidos neste relatório.");
  if (notes.length) {
    doc.y += 4;
    paragraph(doc, notes.join(" "), { size: 7.8 });
  }
}
