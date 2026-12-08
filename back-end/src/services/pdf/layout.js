import PDFDocument from "pdfkit";

// ---------------------------------------------------------------------------
// Primitivas de layout para relatorios em PDF (pdfkit).
//
// Regras que evitam os problemas do PDF antigo:
//  - todo bloco e medido antes de ser desenhado e `ensureSpace` abre uma pagina
//    nova quando ele nao cabe (linhas de tabela e caixas nunca sao cortadas);
//  - coordenadas sempre explicitas (nada depende de `doc.x`, que o pdfkit move);
//  - cabecalho e rodape sao desenhados no final, numa passada pelas paginas em
//    buffer, fora das margens e sem quebra automatica de linha (o rodape antigo
//    ficava abaixo da margem e criava paginas em branco).
// ---------------------------------------------------------------------------

export const COLORS = {
  brand: "#275f30",
  brandSoft: "#eaf3ec",
  text: "#0f172a",
  soft: "#475569",
  muted: "#94a3b8",
  border: "#e2e8f0",
  surface: "#f8fafc",
  zebra: "#fbfcfd",
  track: "#edf1f5",
  white: "#ffffff",
  ok: "#16a34a",
  warn: "#d97706",
  bad: "#dc2626",
  na: "#94a3b8",
};

// Paletas das caixas de destaque (fundo, borda, texto, faixa lateral).
export const TONES = {
  danger: { bg: "#fef2f2", border: "#fecaca", text: "#991b1b", accent: "#dc2626" },
  warning: { bg: "#fffbeb", border: "#fde68a", text: "#92400e", accent: "#d97706" },
  success: { bg: "#f0fdf4", border: "#bbf7d0", text: "#166534", accent: "#16a34a" },
  info: { bg: "#f8fafc", border: "#e2e8f0", text: "#334155", accent: "#64748b" },
};

// Cor de preenchimento (barras, marcadores) e cor de texto (contraste em fundo branco).
export const GROUP_FILL = { G1: "#16a34a", G2: "#f59e0b", G3: "#ef4444" };
export const GROUP_TEXT = { G1: "#15803d", G2: "#b45309", G3: "#dc2626" };

export const FONTS = { regular: "Helvetica", bold: "Helvetica-Bold", italic: "Helvetica-Oblique" };

const MARGINS = { top: 62, bottom: 54, left: 42, right: 42 };

// As fontes padrao do PDF usam a codificacao WinAnsi: Latin-1 + alguns simbolos
// tipograficos. Qualquer outro caractere sairia como lixo, entao e trocado/removido.
const WIN_ANSI_EXTRA = new Set([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039,
  0x0152, 0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122,
  0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);

export function pdfText(value) {
  const text = String(value ?? "")
    .normalize("NFC")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/[→⇒]/g, "->")
    .replace(/\t/g, " ")
    .replace(/\r\n?/g, "\n");
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (
      code === 0x0a ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      WIN_ANSI_EXTRA.has(code)
    ) {
      out += ch;
    }
  }
  return out.trim();
}

export function createReportDocument({ title, subject } = {}) {
  return new PDFDocument({
    size: "A4",
    margins: MARGINS,
    bufferPages: true,
    lang: "pt-BR",
    displayTitle: true,
    info: {
      Title: pdfText(title || "Relatório PQFL"),
      Subject: pdfText(subject || ""),
      Author: "PQFL Dashboard",
      Creator: "PQFL Dashboard",
    },
  });
}

// Area util da pagina atual.
export function area(doc) {
  const { left, right, top, bottom } = doc.page.margins;
  return {
    left,
    top,
    right: doc.page.width - right,
    bottom: doc.page.height - bottom,
    width: doc.page.width - left - right,
  };
}

export function newPage(doc) {
  doc.addPage();
  doc.x = doc.page.margins.left;
  doc.y = doc.page.margins.top;
}

// Garante `height` pontos livres antes do proximo bloco; abre pagina nova se preciso.
// Retorna true quando uma pagina foi aberta.
export function ensureSpace(doc, height) {
  const { top, bottom } = area(doc);
  if (doc.y + height <= bottom) return false;
  // Bloco maior que uma pagina inteira e ja no topo: nao adianta pular.
  if (doc.y <= top + 0.5) return false;
  newPage(doc);
  return true;
}

function applyFont(doc, { font = FONTS.regular, size = 9.5, color = COLORS.text } = {}) {
  doc.font(font).fontSize(size).fillColor(color);
}

// Altura que um texto ocupa numa largura fixa (mesmas opcoes de drawText).
export function textHeight(doc, text, { font = FONTS.regular, size = 9.5, width, lineGap = 1.2 } = {}) {
  const safe = pdfText(text);
  if (!safe) return 0;
  doc.font(font).fontSize(size);
  return doc.heightOfString(safe, { width, lineGap });
}

// Texto com quebra de linha em (x, y). Devolve a altura ocupada.
export function drawText(
  doc,
  text,
  x,
  y,
  { font, size, color, width, lineGap = 1.2, align = "left" } = {},
) {
  const safe = pdfText(text);
  if (!safe) return 0;
  applyFont(doc, { font, size, color });
  const options = { width, lineGap, align };
  const height = doc.heightOfString(safe, options);
  doc.text(safe, x, y, options);
  return height;
}

// Texto de uma linha, sem quebra (seguro fora das margens: cabecalho/rodape).
// `align` usa x como ancora: left = inicio, right = fim, center = meio.
export function drawLabel(
  doc,
  text,
  x,
  y,
  { font, size, color, align = "left", characterSpacing = 0 } = {},
) {
  const safe = pdfText(text).replace(/\n/g, " ");
  if (!safe) return 0;
  applyFont(doc, { font, size, color });
  const width = doc.widthOfString(safe, { characterSpacing });
  const startX = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
  doc.text(safe, startX, y, { lineBreak: false, characterSpacing });
  return width;
}

export function labelWidth(doc, text, { font = FONTS.regular, size = 9.5, characterSpacing = 0 } = {}) {
  doc.font(font).fontSize(size);
  return doc.widthOfString(pdfText(text), { characterSpacing });
}

export function hLine(doc, x1, x2, y, { color = COLORS.border, width = 0.6 } = {}) {
  doc.save().moveTo(x1, y).lineTo(x2, y).lineWidth(width).strokeColor(color).stroke().restore();
}

export function progressBar(doc, x, y, width, height, ratio, color) {
  const r = height / 2;
  doc.roundedRect(x, y, width, height, r).fill(COLORS.track);
  const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
  if (clamped > 0) doc.roundedRect(x, y, Math.max(width * clamped, height), height, r).fill(color);
}

// Etiqueta arredondada; devolve a largura usada.
export function pill(doc, text, x, y, { bg, color, size = 6.8, padX = 5, height = 11.5 } = {}) {
  const safe = pdfText(text);
  doc.font(FONTS.bold).fontSize(size);
  const width = doc.widthOfString(safe) + padX * 2;
  doc.roundedRect(x, y, width, height, 3).fill(bg);
  drawLabel(doc, safe, x + padX, y + (height - size) / 2 + 0.6, { font: FONTS.bold, size, color });
  return width;
}

// Icone vetorial de status do checklist (conforme / nao conforme / nao se aplica).
export function statusIcon(doc, status, cx, cy, r = 5.2) {
  const color = status === "conforme" ? COLORS.ok : status === "nao_se_aplica" ? COLORS.na : COLORS.bad;
  doc.circle(cx, cy, r).fill(color);
  doc.save().lineWidth(1.25).strokeColor(COLORS.white).lineCap("round").lineJoin("round");
  if (status === "conforme") {
    doc
      .moveTo(cx - r * 0.45, cy + r * 0.02)
      .lineTo(cx - r * 0.12, cy + r * 0.38)
      .lineTo(cx + r * 0.48, cy - r * 0.36)
      .stroke();
  } else if (status === "nao_se_aplica") {
    doc.moveTo(cx - r * 0.45, cy).lineTo(cx + r * 0.45, cy).stroke();
  } else {
    const d = r * 0.36;
    doc.moveTo(cx - d, cy - d).lineTo(cx + d, cy + d).stroke();
    doc.moveTo(cx + d, cy - d).lineTo(cx - d, cy + d).stroke();
  }
  doc.restore();
}

// Titulo de secao (com marcador no indice do PDF). `keepWithNext` evita titulo
// orfao no pe da pagina.
export function sectionTitle(doc, title, { subtitle, keepWithNext = 70 } = {}) {
  const { left, width, top } = area(doc);
  if (doc.y > top + 0.5) doc.y += 16;
  const subtitleHeight = subtitle ? textHeight(doc, subtitle, { size: 8.5, width }) + 3 : 0;
  ensureSpace(doc, 26 + subtitleHeight + keepWithNext);

  const y = doc.y;
  doc.rect(left, y + 1, 3, 13).fill(COLORS.brand);
  drawText(doc, title, left + 10, y, { font: FONTS.bold, size: 12.5, color: COLORS.brand, width: width - 10 });
  let cursor = y + 19;
  if (subtitle) {
    cursor += drawText(doc, subtitle, left, cursor, { size: 8.5, color: COLORS.soft, width }) + 3;
  }
  hLine(doc, left, left + width, cursor + 1);
  doc.y = cursor + 9;
  doc.outline.addItem(pdfText(title));
}

// Subtitulo dentro de uma secao (grupos do anexo, categorias do checklist...).
export function subheading(doc, text, { right, keepWithNext = 36, color = COLORS.text } = {}) {
  const { left, width } = area(doc);
  doc.y += 6;
  ensureSpace(doc, 18 + keepWithNext);
  const y = doc.y;
  const rightWidth = right ? labelWidth(doc, right, { font: FONTS.bold, size: 8 }) + 8 : 0;
  const height = drawText(doc, text, left, y, {
    font: FONTS.bold,
    size: 9.5,
    color,
    width: width - rightWidth,
  });
  if (right) drawLabel(doc, right, left + width, y + 1, { font: FONTS.bold, size: 8, color: COLORS.soft, align: "right" });
  doc.y = y + height + 4;
}

// Paragrafo corrido na largura util.
export function paragraph(doc, text, { size = 9, color = COLORS.soft, font = FONTS.regular, gapAfter = 6 } = {}) {
  const { left, width } = area(doc);
  const height = textHeight(doc, text, { font, size, width });
  if (!height) return;
  ensureSpace(doc, height);
  const y = doc.y;
  drawText(doc, text, left, y, { font, size, color, width });
  // doc.text ja move o cursor; reposiciona a partir do y salvo (sem somar duas vezes).
  doc.y = y + height + gapAfter;
}

// Lista com marcadores. Cada item e mantido inteiro na mesma pagina.
export function bulletList(
  doc,
  items,
  { x, width, size = 9, color = COLORS.text, bulletColor = COLORS.brand, gap = 3.5 } = {},
) {
  const box = area(doc);
  const left = x ?? box.left;
  const totalWidth = width ?? box.width - (left - box.left);
  for (const item of items) {
    const height = textHeight(doc, item, { size, width: totalWidth - 12 });
    ensureSpace(doc, height);
    const y = doc.y;
    doc.circle(left + 3, y + size * 0.5, 1.6).fill(bulletColor);
    drawText(doc, item, left + 12, y, { size, color, width: totalWidth - 12 });
    doc.y = y + height + gap;
  }
}

// Caixa de destaque (PAE, imprescindiveis, avisos). Medida antes de desenhar.
//   blocks: [{ heading }, { text }, { bullets: [...] }]
export function callout(doc, { tone = "info", title, blocks = [] }) {
  const palette = TONES[tone] ?? TONES.info;
  const { left, width } = area(doc);
  const padX = 14;
  const padY = 11;
  const innerX = left + padX + 3;
  const innerWidth = width - padX * 2 - 3;

  const parts = [];
  if (title) {
    parts.push({ kind: "title", text: title, height: textHeight(doc, title, { font: FONTS.bold, size: 10.5, width: innerWidth }) });
  }
  for (const block of blocks) {
    if (block.heading) {
      parts.push({ kind: "heading", text: block.heading, height: textHeight(doc, block.heading, { font: FONTS.bold, size: 8.5, width: innerWidth }) });
    }
    if (block.text) {
      parts.push({ kind: "text", text: block.text, height: textHeight(doc, block.text, { size: 9, width: innerWidth }) });
    }
    for (const bullet of block.bullets ?? []) {
      parts.push({ kind: "bullet", text: bullet, height: textHeight(doc, bullet, { size: 9, width: innerWidth - 12 }) });
    }
  }
  const gapAfter = { title: 6, heading: 3, text: 5, bullet: 3.5 };
  const contentHeight = parts.reduce((sum, p) => sum + p.height + gapAfter[p.kind], 0);
  const height = contentHeight + padY * 2 - 3;

  ensureSpace(doc, height);
  const y = doc.y;
  doc.roundedRect(left, y, width, height, 6).fillAndStroke(palette.bg, palette.border);
  doc.rect(left, y + 6, 3, height - 12).fill(palette.accent);

  let cursor = y + padY;
  let previous = null;
  for (const part of parts) {
    if (part.kind === "heading" && previous && previous !== "title") cursor += 4;
    if (part.kind === "title") {
      drawText(doc, part.text, innerX, cursor, { font: FONTS.bold, size: 10.5, color: palette.text, width: innerWidth });
    } else if (part.kind === "heading") {
      drawText(doc, part.text, innerX, cursor, { font: FONTS.bold, size: 8.5, color: palette.text, width: innerWidth });
    } else if (part.kind === "text") {
      drawText(doc, part.text, innerX, cursor, { size: 9, color: COLORS.text, width: innerWidth });
    } else {
      doc.circle(innerX + 3, cursor + 4.5, 1.6).fill(palette.accent);
      drawText(doc, part.text, innerX + 12, cursor, { size: 9, color: COLORS.text, width: innerWidth - 12 });
    }
    cursor += part.height + gapAfter[part.kind];
    previous = part.kind;
  }
  doc.y = y + height + 10;
}

// Grade de indicadores (cartoes). items: [{ label, value, hint, color, tone, valueSize }]
// A altura de cada linha de cartoes acompanha o maior conteudo da linha.
export function kpiGrid(doc, items, { columns = 3, minHeight = 60, gap = 8 } = {}) {
  const { left, width } = area(doc);
  const cardWidth = (width - gap * (columns - 1)) / columns;
  const inner = cardWidth - 20;
  for (let start = 0; start < items.length; start += columns) {
    const row = items.slice(start, start + columns);
    const sizes = row.map((item) => ({
      label: textHeight(doc, String(item.label).toUpperCase(), { font: FONTS.bold, size: 6.8, width: inner, lineGap: 0.5 }),
      value: textHeight(doc, item.value, { font: FONTS.bold, size: item.valueSize ?? 14, width: inner, lineGap: 0 }),
      hint: item.hint ? textHeight(doc, item.hint, { size: 7.2, width: inner, lineGap: 0.5 }) : 0,
    }));
    const height = Math.max(
      minHeight,
      ...sizes.map((s) => 9 + s.label + 4 + s.value + (s.hint ? 4 + s.hint : 0) + 9),
    );
    ensureSpace(doc, height);
    const y = doc.y;
    row.forEach((item, i) => {
      const x = left + i * (cardWidth + gap);
      const palette = item.tone ? TONES[item.tone] : null;
      doc
        .lineWidth(0.8)
        .roundedRect(x, y, cardWidth, height, 6)
        .fillAndStroke(palette?.bg ?? COLORS.surface, palette?.border ?? COLORS.border);
      let cursor = y + 9;
      drawText(doc, String(item.label).toUpperCase(), x + 10, cursor, {
        font: FONTS.bold,
        size: 6.8,
        color: COLORS.soft,
        width: inner,
        lineGap: 0.5,
      });
      cursor += sizes[i].label + 4;
      drawText(doc, item.value, x + 10, cursor, {
        font: FONTS.bold,
        size: item.valueSize ?? 14,
        color: item.color ?? COLORS.text,
        width: inner,
        lineGap: 0,
      });
      cursor += sizes[i].value + 4;
      if (item.hint) {
        drawText(doc, item.hint, x + 10, cursor, {
          size: 7.2,
          color: palette?.text ?? COLORS.soft,
          width: inner,
          lineGap: 0.5,
        });
      }
    });
    doc.y = y + height + gap;
  }
}

// Linhas "rotulo -> valor" em duas colunas. rows: [{ label, value, indent }]
export function keyValueRows(doc, rows, { labelRatio = 0.44, size = 8.8, padY = 4 } = {}) {
  const { left, width } = area(doc);
  const labelW = Math.round(width * labelRatio);
  const valueX = left + labelW + 10;
  const valueW = width - labelW - 10;
  rows.forEach((row) => {
    const indent = row.indent ? 12 : 0;
    const labelHeight = textHeight(doc, row.label, { size: size - 0.4, width: labelW - indent });
    const valueHeight = textHeight(doc, row.value, { font: FONTS.bold, size, width: valueW });
    const height = Math.max(labelHeight, valueHeight) + padY * 2;
    ensureSpace(doc, height);
    const y = doc.y;
    drawText(doc, row.label, left + indent, y + padY, { size: size - 0.4, color: COLORS.soft, width: labelW - indent });
    drawText(doc, row.value, valueX, y + padY, { font: FONTS.bold, size, color: COLORS.text, width: valueW });
    hLine(doc, left, left + width, y + height, { color: "#eef2f6", width: 0.5 });
    doc.y = y + height;
  });
}

// Tabela generica com cabecalho repetido a cada pagina.
//   columns: [{ header, width (pt ou "*"), align, text(row), render(doc,row,box), size, font(row), color(row) }]
//   rowStyle(row, index) -> { fill, font, color, topRule }
export function drawTable(
  doc,
  { columns, rows, rowStyle, fontSize = 8.6, padX = 5, padY = 5, minRowHeight = 19, zebra = true },
) {
  const { left, width } = area(doc);
  const fixed = columns.reduce((sum, c) => sum + (typeof c.width === "number" ? c.width : 0), 0);
  const flexible = columns.filter((c) => typeof c.width !== "number").length;
  const flexWidth = flexible ? (width - fixed) / flexible : 0;
  const widths = columns.map((c) => (typeof c.width === "number" ? c.width : flexWidth));

  const headerText = (c) => String(c.header ?? "").toUpperCase();
  const headerHeight =
    Math.max(
      ...columns.map((c, i) =>
        textHeight(doc, headerText(c), { font: FONTS.bold, size: 6.8, width: widths[i] - padX * 2, lineGap: 0.5 }),
      ),
    ) + 11;

  const drawHeader = () => {
    const height = Math.max(18, headerHeight);
    ensureSpace(doc, height + minRowHeight);
    const y = doc.y;
    doc.rect(left, y, width, height).fill(COLORS.surface);
    let x = left;
    columns.forEach((c, i) => {
      drawText(doc, headerText(c), x + padX, y + 5.5, {
        font: FONTS.bold,
        size: 6.8,
        color: COLORS.soft,
        width: widths[i] - padX * 2,
        align: c.align ?? "left",
        lineGap: 0.5,
      });
      x += widths[i];
    });
    hLine(doc, left, left + width, y + height);
    doc.y = y + height;
  };

  drawHeader();
  rows.forEach((row, index) => {
    const style = rowStyle?.(row, index) ?? {};
    const cellFont = (c) => c.font?.(row) ?? style.font ?? FONTS.regular;
    const heights = columns.map((c, i) => {
      const text = c.text?.(row);
      const measured = text ? textHeight(doc, text, { font: cellFont(c), size: c.size ?? fontSize, width: widths[i] - padX * 2 }) : 0;
      return Math.max(measured, c.minHeight ?? 0);
    });
    const height = Math.max(minRowHeight, Math.max(...heights) + padY * 2);
    if (ensureSpace(doc, height)) drawHeader();

    const y = doc.y;
    if (style.fill) doc.rect(left, y, width, height).fill(style.fill);
    else if (zebra && index % 2 === 1) doc.rect(left, y, width, height).fill(COLORS.zebra);
    if (style.topRule) hLine(doc, left, left + width, y, { color: COLORS.soft, width: 0.8 });

    let x = left;
    columns.forEach((c, i) => {
      const box = { x: x + padX, y: y + padY, w: widths[i] - padX * 2, h: height - padY * 2 };
      if (c.render) {
        c.render(doc, row, box);
      } else {
        drawText(doc, c.text?.(row), box.x, box.y, {
          font: cellFont(c),
          size: c.size ?? fontSize,
          color: c.color?.(row) ?? style.color ?? COLORS.text,
          width: box.w,
          align: c.align ?? "left",
        });
      }
      x += widths[i];
    });
    hLine(doc, left, left + width, y + height, { width: 0.5 });
    doc.y = y + height;
  });
  doc.y += 4;
}

// Cabecalho e rodape em todas as paginas (passada final sobre o buffer).
export function decoratePages(doc, { headerLeft, headerRight, footerLeft, skipHeaderOnFirstPage = true }) {
  const range = doc.bufferedPageRange();
  const total = range.count;
  for (let i = 0; i < total; i += 1) {
    doc.switchToPage(range.start + i);
    const { left, right } = area(doc);
    const height = doc.page.height;

    if (!(skipHeaderOnFirstPage && i === 0)) {
      drawLabel(doc, headerLeft, left, 26, { font: FONTS.bold, size: 8, color: COLORS.brand });
      if (headerRight) drawLabel(doc, headerRight, right, 26, { size: 7.5, color: COLORS.soft, align: "right" });
      hLine(doc, left, right, 40);
    }

    hLine(doc, left, right, height - 40);
    drawLabel(doc, footerLeft, left, height - 32, { size: 7, color: COLORS.muted });
    drawLabel(doc, `Página ${i + 1} de ${total}`, right, height - 32, { size: 7, color: COLORS.soft, align: "right" });
  }
}
