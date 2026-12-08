import {
  BPA_CATEGORIES,
  BPA_RULES,
  CATEGORY_NUMBER,
  GROUP_ORDER,
  buildGroupActionCatalog,
  formatCpp,
  groupMeta,
  loadBpaRules,
} from "@/constants/bpa.js";
import { GROUP_FILL, GROUP_TEXT, PDF_COLORS, PdfDocument } from "./pdfDocument.js";
import { donutFractions, drawDonut, drawHorizontalBars } from "./charts.js";
import { renderStaticMap } from "./staticMap.js";

// ---------------------------------------------------------------------------
// PDF da tela "Visao Geral". O usuario escolhe as secoes (src/constants/
// reportSections.js) e quais grupos do grafico de pizza saem "expandidos": no PDF
// nao da para clicar no grafico, entao cada grupo marcado ganha uma pagina com o
// grafico destacado, os numeros do grupo e o catalogo completo de acoes (o mesmo
// conteudo que aparece ao clicar no grupo na tela).
// ---------------------------------------------------------------------------

// ---- Formatacao (pt-BR) -------------------------------------------------------
const fmtInt = (v) => Number(v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
const fmtScore = (v) =>
  v === null || v === undefined || !Number.isFinite(Number(v))
    ? "—"
    : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtPct = (v) => `${Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const pctOf = (part, total) => (total ? (part / total) * 100 : 0);
const fmtDateTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const day = date.toLocaleDateString("pt-BR");
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${day} às ${time}`;
};
const isoDate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const conformityColor = (percent) => (percent >= 80 ? GROUP_FILL.G1 : percent >= 50 ? GROUP_FILL.G2 : GROUP_FILL.G3);

// Faixa de pontuacao de cada grupo (texto sem "≥", que a fonte do PDF nao tem).
function groupDescription(group) {
  const { G1, G2 } = BPA_RULES.groupThresholds;
  if (group === "G1") return `${G1} pontos ou mais, sem item imprescindível não conforme. Fornecedor consolidado nas boas práticas.`;
  if (group === "G2") return `De ${G2} a menos de ${G1} pontos (ou G1 limitado por item imprescindível). Requer acompanhamento.`;
  return `Menos de ${G2} pontos. Prioridade de intervenção técnica.`;
}

const joinGroups = (groups) =>
  groups.length > 1 ? `${groups.slice(0, -1).join(", ")} e ${groups[groups.length - 1]}` : groups.join("");

// Quebra de pagina sem gerar pagina em branco.
function breakPage(pdf) {
  if (pdf.y > pdf.margin.top + 0.5) pdf.addPage();
}

const segmentsOf = (stats) =>
  GROUP_ORDER.map((g) => ({ group: g, value: stats.groupCounts?.[g] ?? 0, color: GROUP_FILL[g] }));

// ---- Capa -------------------------------------------------------------------------
function drawCover(pdf, { stats, include, lastDataUpdate, lastCalculatedAt, generatedAt }) {
  const { doc } = pdf;
  const bandHeight = 108;
  const badgeWidth = 96;
  const textWidth = pdf.contentWidth - badgeWidth - 16;
  doc.setFillColor(PDF_COLORS.brand);
  doc.rect(0, 0, pdf.width, bandHeight, "F");
  pdf.text("PQFL · VISÃO GERAL", pdf.left, 28, { size: 7.5, bold: true, color: "#cfe3d3" });
  pdf.text("Panorama dos fornecedores avaliados", pdf.left, 42, { size: 19, bold: true, color: PDF_COLORS.white, width: textWidth });
  pdf.text("Avaliação de Boas Práticas Agropecuárias (BPA) · último formulário de cada produtor", pdf.left, 72, {
    size: 8.5,
    color: "#dcebdf",
    width: textWidth,
  });

  // Selo com o total de produtores.
  const x = pdf.right - badgeWidth;
  doc.setFillColor(PDF_COLORS.white);
  doc.roundedRect(x, 26, badgeWidth, bandHeight - 52, 8, 8, "F");
  pdf.text("PRODUTORES", x, 35, { size: 6.5, bold: true, color: PDF_COLORS.soft, width: badgeWidth, align: "center" });
  pdf.text(fmtInt(stats.total), x, 46, { size: 20, bold: true, color: PDF_COLORS.brand, width: badgeWidth, align: "center", lineHeight: 1 });
  pdf.text("avaliados", x, 69, { size: 7.5, color: PDF_COLORS.soft, width: badgeWidth, align: "center" });

  const items = include.has("updates")
    ? [
        ["Coleta de dados (Coletum)", fmtDateTime(lastDataUpdate)],
        ["Recálculo das pontuações", fmtDateTime(lastCalculatedAt)],
        ["Relatório gerado em", fmtDateTime(generatedAt)],
      ]
    : [["Relatório gerado em", fmtDateTime(generatedAt)]];
  const y = bandHeight + 14;
  const columnWidth = pdf.contentWidth / 3;
  items.forEach(([label, value], i) => {
    const cx = pdf.left + i * columnWidth;
    pdf.text(label.toUpperCase(), cx, y, { size: 6.8, bold: true, color: PDF_COLORS.soft });
    pdf.text(value, cx, y + 10, { size: 9.5, bold: true });
  });
  pdf.hLine(pdf.left, pdf.right, y + 30);
  pdf.y = y + 34;
}

// ---- Cards ------------------------------------------------------------------------
function drawCards(pdf, stats) {
  pdf.sectionTitle("Indicadores", { subtitle: "Último formulário de cada produtor avaliado" });
  const g1 = stats.groupCounts?.G1 ?? 0;
  pdf.kpiGrid(
    [
      { label: "Produtores avaliados", value: fmtInt(stats.total), hint: "Último formulário de cada produtor", accent: PDF_COLORS.brand },
      { label: "Pontuação média", value: fmtScore(stats.averageScore), hint: "Escala de 0 a 100", accent: PDF_COLORS.brand },
      {
        label: "Em G1 (Excelência)",
        value: fmtInt(g1),
        hint: `${fmtPct(pctOf(g1, stats.total))} do total`,
        color: GROUP_TEXT.G1,
        accent: GROUP_FILL.G1,
      },
      {
        label: "Em PAE",
        value: fmtInt(stats.inPAE),
        hint: `${fmtPct(stats.paePercent)} — ação emergencial`,
        color: GROUP_TEXT.G3,
        accent: GROUP_FILL.G3,
      },
    ],
    { columns: 4, minHeight: 64 },
  );
}

// ---- Mapa -------------------------------------------------------------------------
async function drawMap(pdf, { mapPoints, mapPromise }) {
  pdf.sectionTitle("Mapa dos produtores", {
    subtitle: mapPoints.length
      ? `${fmtInt(mapPoints.length)} produtor(es) com localização registrada · a cor do ponto indica o grupo`
      : "Localização de cada produtor (GPS do formulário)",
    keepWithNext: 220,
  });
  if (!mapPoints.length) {
    pdf.paragraph("Nenhum produtor possui coordenadas de GPS no formulário do Coletum.");
    return;
  }

  let map = null;
  try {
    map = await mapPromise;
  } catch {
    map = null;
  }
  if (!map) {
    pdf.paragraph("Não foi possível desenhar o mapa neste navegador.");
    return;
  }

  const width = pdf.contentWidth;
  const height = width * (map.height / map.width);
  pdf.ensure(height + 26);
  pdf.doc.addImage(map.dataUrl, "JPEG", pdf.left, pdf.y, width, height, undefined, "FAST");
  pdf.doc.setDrawColor(PDF_COLORS.border);
  pdf.doc.setLineWidth(0.8);
  pdf.doc.rect(pdf.left, pdf.y, width, height, "S");
  pdf.y += height + 8;

  // Legenda com a contagem de pontos por grupo.
  let x = pdf.left;
  for (const group of GROUP_ORDER) {
    const count = mapPoints.filter((p) => p.group === group).length;
    pdf.doc.setFillColor(GROUP_FILL[group]);
    pdf.doc.circle(x + 4, pdf.y + 5, 3.6, "F");
    const label = `${groupMeta(group).label}: ${fmtInt(count)}`;
    pdf.text(label, x + 12, pdf.y + 0.5, { size: 8, color: PDF_COLORS.soft });
    x += 12 + pdf.textWidth(label, { size: 8 }) + 18;
  }
  if (!map.tilesLoaded) {
    pdf.text("Mapa base indisponível na exportação: só os pontos.", x, pdf.y + 0.5, { size: 7.5, color: PDF_COLORS.muted });
  }
  pdf.y += 16;
}

// ---- Distribuicao por grupo ---------------------------------------------------------
function drawDistribution(pdf, { stats, groups }) {
  pdf.sectionTitle("Distribuição por grupo", {
    subtitle: groups.length
      ? `Quantidade de produtores em cada grupo · detalhe de ${joinGroups(groups)} a seguir`
      : "Quantidade de produtores em cada grupo de classificação BPA",
    keepWithNext: 170,
  });
  const segments = segmentsOf(stats);
  const blockHeight = 158;
  pdf.ensure(blockHeight);
  const y = pdf.y;
  drawDonut(pdf, {
    cx: pdf.left + 76,
    cy: y + 74,
    outer: 66,
    inner: 42,
    segments,
    centerValue: fmtInt(stats.total),
    centerLabel: "produtores",
  });

  // Legenda (cor, nome, faixa de pontuacao, quantidade e %).
  const legendX = pdf.left + 176;
  const legendWidth = pdf.right - legendX;
  let ly = y + 10;
  for (const group of GROUP_ORDER) {
    const count = stats.groupCounts?.[group] ?? 0;
    const value = `${fmtInt(count)} (${fmtPct(pctOf(count, stats.total))})`;
    const valueWidth = pdf.textWidth(value, { size: 10, bold: true }) + 6;
    pdf.doc.setFillColor(GROUP_FILL[group]);
    pdf.doc.circle(legendX + 5, ly + 6, 5, "F");
    pdf.text(groupMeta(group).label, legendX + 16, ly, { size: 10, bold: true, width: legendWidth - 16 - valueWidth });
    pdf.text(value, legendX, ly, { size: 10, bold: true, color: GROUP_TEXT[group], width: legendWidth, align: "right" });
    const descriptionHeight = pdf.text(groupDescription(group), legendX + 16, ly + 14, {
      size: 7.8,
      color: PDF_COLORS.soft,
      width: legendWidth - 16,
    });
    ly += 14 + descriptionHeight + 12;
  }
  pdf.y = Math.max(y + blockHeight, ly);

  if (donutFractions(segments).boosted) {
    pdf.paragraph(
      "Fatias menores que 5% aparecem ampliadas no gráfico para continuarem visíveis; a legenda mostra os valores reais.",
      { size: 7.6 },
    );
  }
}

function drawCheck(pdf, x, y, color = PDF_COLORS.brand) {
  pdf.doc.setDrawColor(color);
  pdf.doc.setLineWidth(1.1);
  pdf.doc.lines([[1.8, 2], [3.8, -4.6]], x, y + 4.4, [1, 1], "S", false);
}

// Catalogo em 2 colunas de cartoes (como na tela); cada par de cartoes fica junto.
function drawCatalogGrid(pdf, categories) {
  const gap = 10;
  const pad = 9;
  const columnWidth = (pdf.contentWidth - gap) / 2;
  const textWidth = columnWidth - pad * 2;
  const titleOf = (cat) => `${CATEGORY_NUMBER[cat.key]?.roman ? `${CATEGORY_NUMBER[cat.key].roman}. ` : ""}${cat.label}`;

  for (let i = 0; i < categories.length; i += 2) {
    const pair = categories.slice(i, i + 2);
    const layouts = pair.map((cat) => {
      const titleHeight = pdf.textHeight(titleOf(cat), { size: 8.6, bold: true, width: textWidth });
      const actions = cat.actions.length ? cat.actions : ["Sem ações padrão cadastradas."];
      const actionHeights = actions.map((a) => pdf.textHeight(a, { size: 8.2, width: textWidth - 12 }));
      return { actions, titleHeight, actionHeights, height: pad + titleHeight + 5 + actionHeights.reduce((s, h) => s + h + 3, 0) + pad - 3 };
    });
    const height = Math.max(...layouts.map((l) => l.height));
    pdf.ensure(height + gap);
    const y = pdf.y;
    pair.forEach((cat, j) => {
      const x = pdf.left + j * (columnWidth + gap);
      const layout = layouts[j];
      pdf.doc.setFillColor(PDF_COLORS.surface);
      pdf.doc.setDrawColor(PDF_COLORS.border);
      pdf.doc.setLineWidth(0.8);
      pdf.doc.roundedRect(x, y, columnWidth, height, 6, 6, "FD");
      pdf.text(titleOf(cat), x + pad, y + pad, { size: 8.6, bold: true, width: textWidth });
      let cursor = y + pad + layout.titleHeight + 5;
      layout.actions.forEach((action, k) => {
        if (cat.actions.length) drawCheck(pdf, x + pad, cursor);
        pdf.text(action, x + pad + 12, cursor, { size: 8.2, color: cat.actions.length ? PDF_COLORS.text : PDF_COLORS.muted, width: textWidth - 12 });
        cursor += layout.actionHeights[k] + 3;
      });
    });
    pdf.y = y + height + gap;
  }
}

function drawActionList(pdf, title, actions, color) {
  pdf.subheading(title, { color, keepWithNext: 30 });
  for (const action of actions) {
    const height = pdf.textHeight(action, { size: 8.6, width: pdf.contentWidth - 12 });
    pdf.ensure(height);
    drawCheck(pdf, pdf.left, pdf.y, color);
    pdf.text(action, pdf.left + 12, pdf.y, { size: 8.6, width: pdf.contentWidth - 12 });
    pdf.y += height + 3.5;
  }
}

// "Grafico de pizza expandido" de um grupo: o que a tela mostra ao clicar no grupo.
function drawGroupDetail(pdf, group, { stats, items, newPage }) {
  const meta = groupMeta(group);
  const inGroup = items.filter((it) => it.group === group);
  const count = inGroup.length;
  const scores = inGroup.map((it) => Number(it.totalScore)).filter(Number.isFinite);
  const average = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const minScore = scores.length ? Math.min(...scores) : null;
  const maxScore = scores.length ? Math.max(...scores) : null;
  const inPae = inGroup.filter((it) => it.actions?.inPAE).length;
  const residue = inGroup.filter((it) => it.metrics?.hasResidue).length;
  const withPbpa = inGroup.filter((it) => it.actions?.pbpaCategories?.length).length;

  // O 1o detalhe segue logo abaixo do grafico (como na tela); os demais comecam
  // em pagina nova, para cada grupo ser facil de achar e de imprimir separado.
  if (newPage) breakPage(pdf);
  pdf.sectionTitle(`Detalhe do grupo ${meta.label}`, {
    subtitle: groupDescription(group),
    accent: GROUP_FILL[group],
    keepWithNext: 160,
  });

  const blockHeight = 150;
  pdf.ensure(blockHeight);
  const y = pdf.y;
  drawDonut(pdf, {
    cx: pdf.left + 70,
    cy: y + 70,
    outer: 56,
    inner: 36,
    segments: segmentsOf(stats),
    highlight: group,
    centerValue: fmtInt(count),
    centerLabel: `${fmtPct(pctOf(count, stats.total))} do total`,
  });

  const extra =
    group === "G2"
      ? ["G1 por pontos, limitado ao G2", fmtInt(inGroup.filter((it) => it.actions?.cappedByImprescindivel).length)]
      : group === "G3"
        ? ["Sem checklist respondido", fmtInt(inGroup.filter((it) => it.metrics?.incompleteForm).length)]
        : ["Com categoria em PBPA", `${fmtInt(withPbpa)} (${fmtPct(pctOf(withPbpa, count))})`];
  const facts = [
    ["Produtores no grupo", `${fmtInt(count)} de ${fmtInt(stats.total)}`],
    ["Pontuação média", fmtScore(average)],
    ["Faixa de pontuação", scores.length ? (minScore === maxScore ? fmtScore(minScore) : `${fmtScore(minScore)} a ${fmtScore(maxScore)}`) : "—"],
    ["Em PAE", `${fmtInt(inPae)} (${fmtPct(pctOf(inPae, count))})`],
    ["Problema recente com resíduos", fmtInt(residue)],
    extra,
  ];
  const gridX = pdf.left + 150;
  const columnWidth = (pdf.right - gridX) / 2;
  facts.forEach(([label, value], i) => {
    const fx = gridX + (i % 2) * columnWidth;
    const fy = y + 6 + Math.floor(i / 2) * 46;
    const labelHeight = pdf.text(label.toUpperCase(), fx + 9, fy, { size: 6.8, bold: true, color: PDF_COLORS.soft, width: columnWidth - 16, lineHeight: 1.2 });
    const valueHeight = pdf.text(value, fx + 9, fy + labelHeight + 3, { size: 13, bold: true, color: GROUP_TEXT[group], width: columnWidth - 16, lineHeight: 1.1 });
    pdf.doc.setFillColor(GROUP_FILL[group]);
    pdf.doc.rect(fx, fy + 0.5, 2, labelHeight + 3 + valueHeight - 1, "F");
  });
  pdf.y = y + blockHeight;

  if (!count) {
    pdf.paragraph("Nenhum produtor neste grupo no momento.");
  }

  // Categorias que mais entram no PBPA dos produtores do grupo.
  const frequency = BPA_CATEGORIES.map((c) => ({
    key: c.key,
    label: c.label,
    roman: CATEGORY_NUMBER[c.key]?.roman ?? "",
    count: inGroup.filter((it) => it.actions?.pbpaCategories?.includes(c.key)).length,
  }))
    .filter((f) => f.count > 0)
    .sort((a, b) => b.count - a.count);
  if (frequency.length) {
    pdf.subheading("Categorias em PBPA neste grupo", { right: "% dos produtores do grupo", keepWithNext: 40 });
    drawHorizontalBars(
      pdf,
      frequency.map((f) => ({
        prefix: f.roman,
        label: f.label,
        value: pctOf(f.count, count),
        color: GROUP_FILL[group],
        display: `${fmtPct(Math.round(pctOf(f.count, count)))} (${fmtInt(f.count)})`,
      })),
      { valueWidth: 70, barWidth: 130 },
    );
  }

  // Catalogo completo de acoes padrao do grupo.
  const catalog = buildGroupActionCatalog(group, items);
  pdf.subheading("Todas as ações padrão por categoria", {
    right: `${fmtInt(catalog.totalActions)} ação(ões)`,
    keepWithNext: 70,
  });
  pdf.paragraph(
    "Visão geral de todas as atividades possíveis para este grupo. Cada produtor recebe apenas o subconjunto correspondente aos seus cenários específicos.",
    { size: 8 },
  );
  if (!catalog.categories.length) {
    pdf.paragraph("Regras BPA indisponíveis: recarregue a página para carregar o catálogo de ações.");
  }
  drawCatalogGrid(pdf, catalog.categories);
  if (catalog.paeActions.length) drawActionList(pdf, "Ações emergenciais (PAE)", catalog.paeActions, GROUP_TEXT.G3);
  if (catalog.extraActions.length) drawActionList(pdf, "Ações preventivas (G1)", catalog.extraActions, GROUP_TEXT.G1);
}

// ---- Conformidade por categoria -----------------------------------------------------
function drawCategories(pdf, stats) {
  pdf.sectionTitle("Conformidade média por categoria BPA", {
    subtitle: "Média da conformidade (%) entre os produtores; categorias que não se aplicam a um produtor ficam fora da média dele",
  });
  drawHorizontalBars(
    pdf,
    stats.categoryAverages.map((c) => ({
      prefix: CATEGORY_NUMBER[c.key]?.roman ?? "",
      label: c.label,
      value: c.averagePercent,
      color: conformityColor(c.averagePercent),
      display: `${Math.round(c.averagePercent)}%`,
    })),
  );
  pdf.y += 5;
  pdf.paragraph("Verde: 80% ou mais · Amarelo: de 50% a 79% · Vermelho: abaixo de 50%.", { size: 7.6 });
}

// ---- PAE ------------------------------------------------------------------------------
// "PAE Grupo 1: CPP acima do limite (300 mil UFC/mL): 407 mil UFC/mL" ->
// "PAE Grupo 1: CPP acima do limite: 407 mil UFC/mL" (o limite ja esta no subtitulo).
function compactReason(reason) {
  const { cppLimit, cppUnit } = BPA_RULES.pae ?? {};
  if (!cppLimit) return reason;
  const limitText = ` (${Number(cppLimit).toLocaleString("pt-BR")}${cppUnit ? ` ${cppUnit}` : ""})`;
  return String(reason).replace(limitText, "");
}

function drawPae(pdf, paeList, { includeNames }) {
  const limit = BPA_RULES.pae?.cppLimit ? `CPP acima de ${formatCpp(BPA_RULES.pae.cppLimit)}` : "CPP acima do limite";
  pdf.sectionTitle("Produtores em PAE (Plano de Ação Emergencial)", {
    subtitle: `${fmtInt(paeList.length)} produtor(es) com ${limit} ou problema recente com resíduos de medicamentos · menor pontuação primeiro`,
  });
  if (!paeList.length) {
    pdf.callout({ tone: "success", title: "Nenhum produtor em PAE" });
    return;
  }
  pdf.table({
    columns: [
      { header: "Nº", width: 26, align: "right", text: (r) => String(r.index), color: () => PDF_COLORS.soft },
      {
        header: includeNames ? "Produtor" : "ID do produtor",
        width: 150,
        text: (r) => (includeNames ? r.name : r.producerId || "—"),
        bold: () => true,
      },
      {
        header: "Grupo",
        width: 44,
        align: "center",
        render: (r, box) => {
          if (!r.group) return;
          const w = pdf.textWidth(r.group, { size: 6.8, bold: true }) + 10;
          pdf.pill(r.group, box.x + (box.w - w) / 2, box.y - 1, { bg: GROUP_FILL[r.group] ?? PDF_COLORS.muted, color: PDF_COLORS.white });
        },
      },
      { header: "Pontuação", width: 56, align: "right", text: (r) => fmtScore(r.totalScore), bold: () => true },
      { header: "Motivos", width: "*", text: (r) => (r.reasons?.length ? r.reasons.map(compactReason).join("\n") : "—"), size: 8 },
    ],
    rows: paeList.map((row, i) => ({ ...row, index: i + 1 })),
  });
}

// ---- Entrada ------------------------------------------------------------------------
// data: { items, stats, paeList, mapPoints, lastDataUpdate, lastCalculatedAt }
// groups: grupos do grafico de pizza a detalhar (["G1", "G2", "G3"] = todos).
export async function buildDashboardReport({ sections, groups = [], includeNames = true, data, mapOptions = {} }) {
  // As regras (categorias, acoes) ja sao carregadas pelo layout; garante aqui
  // para o catalogo de acoes nao sair vazio.
  await loadBpaRules().catch(() => null);

  const include = new Set(sections);
  const selectedGroups = GROUP_ORDER.filter((g) => groups.includes(g));
  const { items = [], stats, paeList = [], mapPoints = [], lastDataUpdate, lastCalculatedAt } = data;
  const generatedAt = new Date();

  // O mapa (download dos tiles) roda em paralelo com o resto do documento.
  const mapPromise =
    include.has("map") && mapPoints.length
      ? renderStaticMap(mapPoints, { colors: GROUP_FILL, ...mapOptions })
      : Promise.resolve(null);

  const pdf = new PdfDocument({ title: "Visão Geral — PQFL" });
  drawCover(pdf, { stats, include, lastDataUpdate, lastCalculatedAt, generatedAt });
  if (include.has("cards")) drawCards(pdf, stats);
  if (include.has("map")) await drawMap(pdf, { mapPoints, mapPromise });
  if (include.has("distribution")) {
    drawDistribution(pdf, { stats, groups: selectedGroups });
    // Mesma ordem da tela: o catalogo do grupo fica logo abaixo do grafico de pizza.
    selectedGroups.forEach((group, i) => drawGroupDetail(pdf, group, { stats, items, newPage: i > 0 }));
    if (selectedGroups.length && (include.has("categories") || include.has("pae"))) breakPage(pdf);
  }
  if (include.has("categories")) drawCategories(pdf, stats);
  if (include.has("pae")) drawPae(pdf, paeList, { includeNames });

  const personal = include.has("pae") && includeNames && paeList.length > 0;
  pdf.decorate({
    headerLeft: "PQFL · Visão Geral",
    headerRight: `Gerado em ${fmtDateTime(generatedAt)}`,
    footerLeft: personal
      ? "PQFL Dashboard · Uso restrito: contém dados pessoais (LGPD)"
      : "PQFL Dashboard · Dados agregados dos produtores avaliados",
  });
  return { pdf, filename: `visao-geral-pqfl-${isoDate(generatedAt)}.pdf` };
}

export async function generateDashboardReport(options) {
  const { pdf, filename } = await buildDashboardReport(options);
  pdf.save(options.filename || filename);
}
