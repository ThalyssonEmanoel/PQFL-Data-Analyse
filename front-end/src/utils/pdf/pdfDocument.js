import jsPDF from "jspdf";

// ---------------------------------------------------------------------------
// Camada de layout sobre o jsPDF para relatorios vetoriais (texto selecionavel,
// graficos nitidos, paginacao propria). Mesmo visual do relatorio do produtor
// gerado no back-end (back-end/src/services/pdf/layout.js).
//
// Regras: todo bloco e medido antes de desenhar e `ensure` abre pagina nova
// quando ele nao cabe; cabecalho/rodape sao desenhados no fim, numa passada por
// todas as paginas (para ter "Pagina X de Y").
// ---------------------------------------------------------------------------

export const PDF_COLORS = {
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
  bad: "#dc2626",
};

export const TONES = {
  danger: { bg: "#fef2f2", border: "#fecaca", text: "#991b1b", accent: "#dc2626" },
  warning: { bg: "#fffbeb", border: "#fde68a", text: "#92400e", accent: "#d97706" },
  success: { bg: "#f0fdf4", border: "#bbf7d0", text: "#166534", accent: "#16a34a" },
  info: { bg: "#f8fafc", border: "#e2e8f0", text: "#334155", accent: "#64748b" },
};

// Preenchimento (graficos) e texto (contraste em fundo branco) por grupo.
export const GROUP_FILL = { G1: "#16a34a", G2: "#f59e0b", G3: "#ef4444" };
export const GROUP_TEXT = { G1: "#15803d", G2: "#b45309", G3: "#dc2626" };

// As fontes padrao do PDF usam WinAnsi (Latin-1 + simbolos tipograficos). Um
// caractere fora disso (ex.: "≥", "✓") faz o jsPDF trocar a codificacao da
// linha inteira e o texto sai espacado/quebrado — por isso tudo passa por aqui.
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

// Mistura uma cor hex com outra (t = 0 mantem `hex`, t = 1 vira `other`).
export function mixColor(hex, other = "#ffffff", t = 0.5) {
  const parse = (h) => {
    const v = h.replace("#", "");
    return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
  };
  const a = parse(hex);
  const b = parse(other);
  return `#${a
    .map((c, i) => Math.round(c + (b[i] - c) * t).toString(16).padStart(2, "0"))
    .join("")}`;
}

const LINE_HEIGHT = 1.25;

export class PdfDocument {
  constructor({ title = "Relatório PQFL" } = {}) {
    this.doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4", compress: true });
    this.doc.setProperties({
      title: pdfText(title),
      subject: "PQFL Dashboard",
      author: "PQFL Dashboard",
      creator: "PQFL Dashboard",
    });
    this.width = this.doc.internal.pageSize.getWidth();
    this.height = this.doc.internal.pageSize.getHeight();
    this.margin = { top: 62, bottom: 54, left: 42, right: 42 };
    this.left = this.margin.left;
    this.right = this.width - this.margin.right;
    this.contentWidth = this.right - this.left;
    this.bottom = this.height - this.margin.bottom;
    this.y = this.margin.top;
  }

  // ---- Paginacao ----------------------------------------------------------
  addPage() {
    this.doc.addPage();
    this.y = this.margin.top;
  }

  // Garante `height` pontos livres; abre pagina nova se preciso (true = abriu).
  ensure(height) {
    if (this.y + height <= this.bottom) return false;
    if (this.y <= this.margin.top + 0.5) return false; // bloco maior que a pagina
    this.addPage();
    return true;
  }

  get pageNumber() {
    return this.doc.getCurrentPageInfo().pageNumber;
  }

  // ---- Texto --------------------------------------------------------------
  font({ size = 9.5, bold = false } = {}) {
    this.doc.setFont("helvetica", bold ? "bold" : "normal");
    this.doc.setFontSize(size);
  }

  splitLines(text, { size = 9.5, bold = false, width } = {}) {
    const safe = pdfText(text);
    if (!safe) return [];
    this.font({ size, bold });
    return width ? this.doc.splitTextToSize(safe, width) : safe.split("\n");
  }

  textHeight(text, { size = 9.5, bold = false, width, lineHeight = LINE_HEIGHT } = {}) {
    return this.splitLines(text, { size, bold, width }).length * size * lineHeight;
  }

  textWidth(text, { size = 9.5, bold = false } = {}) {
    this.font({ size, bold });
    return this.doc.getTextWidth(pdfText(text));
  }

  // Texto com quebra em (x, y = topo). Devolve a altura usada.
  // align "right"/"center" usa a caixa [x, x + width].
  text(text, x, y, { size = 9.5, bold = false, color = PDF_COLORS.text, width, align = "left", lineHeight = LINE_HEIGHT } = {}) {
    const lines = this.splitLines(text, { size, bold, width });
    if (!lines.length) return 0;
    this.doc.setTextColor(color);
    const anchor = align === "right" ? x + (width ?? 0) : align === "center" ? x + (width ?? 0) / 2 : x;
    this.doc.text(lines, anchor, y, { baseline: "top", align, lineHeightFactor: lineHeight });
    return lines.length * size * lineHeight;
  }

  hLine(x1, x2, y, { color = PDF_COLORS.border, width = 0.6 } = {}) {
    this.doc.setDrawColor(color);
    this.doc.setLineWidth(width);
    this.doc.line(x1, y, x2, y);
  }

  // ---- Blocos -------------------------------------------------------------
  sectionTitle(title, { subtitle, keepWithNext = 70, accent = PDF_COLORS.brand } = {}) {
    if (this.y > this.margin.top + 0.5) this.y += 16;
    const subtitleHeight = subtitle ? this.textHeight(subtitle, { size: 8.5, width: this.contentWidth }) + 3 : 0;
    this.ensure(26 + subtitleHeight + keepWithNext);

    const y = this.y;
    this.doc.setFillColor(accent);
    this.doc.rect(this.left, y + 1, 3, 13, "F");
    this.text(title, this.left + 10, y, { size: 12.5, bold: true, color: PDF_COLORS.brand, width: this.contentWidth - 10 });
    let cursor = y + 19;
    if (subtitle) {
      cursor += this.text(subtitle, this.left, cursor, { size: 8.5, color: PDF_COLORS.soft, width: this.contentWidth }) + 3;
    }
    this.hLine(this.left, this.right, cursor + 1);
    this.y = cursor + 9;
    this.doc.outline.add(null, pdfText(title), { pageNumber: this.pageNumber });
  }

  subheading(text, { right, keepWithNext = 36, color = PDF_COLORS.text } = {}) {
    this.y += 6;
    this.ensure(18 + keepWithNext);
    const y = this.y;
    const rightWidth = right ? this.textWidth(right, { size: 8, bold: true }) + 8 : 0;
    const height = this.text(text, this.left, y, { size: 9.5, bold: true, color, width: this.contentWidth - rightWidth });
    if (right) this.text(right, this.left, y + 1, { size: 8, bold: true, color: PDF_COLORS.soft, width: this.contentWidth, align: "right" });
    this.y = y + height + 4;
  }

  paragraph(text, { size = 9, color = PDF_COLORS.soft, bold = false, gapAfter = 6 } = {}) {
    const height = this.textHeight(text, { size, bold, width: this.contentWidth });
    if (!height) return;
    this.ensure(height);
    this.text(text, this.left, this.y, { size, bold, color, width: this.contentWidth });
    this.y += height + gapAfter;
  }

  bulletList(items, { x = this.left, width = this.contentWidth, size = 9, color = PDF_COLORS.text, bulletColor = PDF_COLORS.brand, gap = 3.5 } = {}) {
    for (const item of items) {
      const height = this.textHeight(item, { size, width: width - 12 });
      this.ensure(height);
      this.doc.setFillColor(bulletColor);
      this.doc.circle(x + 3, this.y + size * 0.62, 1.6, "F");
      this.text(item, x + 12, this.y, { size, color, width: width - 12 });
      this.y += height + gap;
    }
  }

  progressBar(x, y, width, height, ratio, color) {
    const r = height / 2;
    this.doc.setFillColor(PDF_COLORS.track);
    this.doc.roundedRect(x, y, width, height, r, r, "F");
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
    if (clamped > 0) {
      this.doc.setFillColor(color);
      this.doc.roundedRect(x, y, Math.max(width * clamped, height), height, r, r, "F");
    }
  }

  // Etiqueta arredondada; devolve a largura.
  pill(text, x, y, { bg, color, size = 6.8, padX = 5, height = 11.5 } = {}) {
    const width = this.textWidth(text, { size, bold: true }) + padX * 2;
    this.doc.setFillColor(bg);
    this.doc.roundedRect(x, y, width, height, 3, 3, "F");
    this.text(text, x + padX, y + (height - size) / 2 - 0.2, { size, bold: true, color });
    return width;
  }

  // Caixa de destaque. blocks: [{ heading }, { text }, { bullets: [] }]
  callout({ tone = "info", title, blocks = [] }) {
    const palette = TONES[tone] ?? TONES.info;
    const padX = 14;
    const padY = 11;
    const innerX = this.left + padX + 3;
    const innerWidth = this.contentWidth - padX * 2 - 3;

    const parts = [];
    if (title) parts.push({ kind: "title", text: title, height: this.textHeight(title, { size: 10.5, bold: true, width: innerWidth }) });
    for (const block of blocks) {
      if (block.heading) parts.push({ kind: "heading", text: block.heading, height: this.textHeight(block.heading, { size: 8.5, bold: true, width: innerWidth }) });
      if (block.text) parts.push({ kind: "text", text: block.text, height: this.textHeight(block.text, { size: 9, width: innerWidth }) });
      for (const bullet of block.bullets ?? []) {
        parts.push({ kind: "bullet", text: bullet, height: this.textHeight(bullet, { size: 9, width: innerWidth - 12 }) });
      }
    }
    const gapAfter = { title: 6, heading: 3, text: 5, bullet: 3.5 };
    const height = parts.reduce((sum, p) => sum + p.height + gapAfter[p.kind], 0) + padY * 2 - 3;

    this.ensure(height);
    const y = this.y;
    this.doc.setFillColor(palette.bg);
    this.doc.setDrawColor(palette.border);
    this.doc.setLineWidth(0.8);
    this.doc.roundedRect(this.left, y, this.contentWidth, height, 6, 6, "FD");
    this.doc.setFillColor(palette.accent);
    this.doc.rect(this.left, y + 6, 3, height - 12, "F");

    let cursor = y + padY;
    let previous = null;
    for (const part of parts) {
      if (part.kind === "heading" && previous && previous !== "title") cursor += 4;
      if (part.kind === "title") this.text(part.text, innerX, cursor, { size: 10.5, bold: true, color: palette.text, width: innerWidth });
      else if (part.kind === "heading") this.text(part.text, innerX, cursor, { size: 8.5, bold: true, color: palette.text, width: innerWidth });
      else if (part.kind === "text") this.text(part.text, innerX, cursor, { size: 9, width: innerWidth });
      else {
        this.doc.setFillColor(palette.accent);
        this.doc.circle(innerX + 3, cursor + 5.5, 1.6, "F");
        this.text(part.text, innerX + 12, cursor, { size: 9, width: innerWidth - 12 });
      }
      cursor += part.height + gapAfter[part.kind];
      previous = part.kind;
    }
    this.y = y + height + 10;
  }

  // Cartoes de indicadores. items: [{ label, value, hint, color, tone, valueSize }]
  kpiGrid(items, { columns = 3, minHeight = 60, gap = 8 } = {}) {
    const cardWidth = (this.contentWidth - gap * (columns - 1)) / columns;
    const inner = cardWidth - 20;
    for (let start = 0; start < items.length; start += columns) {
      const row = items.slice(start, start + columns);
      const sizes = row.map((item) => ({
        label: this.textHeight(String(item.label).toUpperCase(), { size: 6.8, bold: true, width: inner, lineHeight: 1.2 }),
        value: this.textHeight(item.value, { size: item.valueSize ?? 15, bold: true, width: inner, lineHeight: 1.1 }),
        hint: item.hint ? this.textHeight(item.hint, { size: 7.2, width: inner, lineHeight: 1.2 }) : 0,
      }));
      const height = Math.max(minHeight, ...sizes.map((s) => 9 + s.label + 4 + s.value + (s.hint ? 4 + s.hint : 0) + 9));
      this.ensure(height);
      const y = this.y;
      row.forEach((item, i) => {
        const x = this.left + i * (cardWidth + gap);
        const palette = item.tone ? TONES[item.tone] : null;
        this.doc.setFillColor(palette?.bg ?? PDF_COLORS.surface);
        this.doc.setDrawColor(palette?.border ?? PDF_COLORS.border);
        this.doc.setLineWidth(0.8);
        this.doc.roundedRect(x, y, cardWidth, height, 6, 6, "FD");
        if (item.accent) {
          this.doc.setFillColor(item.accent);
          this.doc.roundedRect(x, y, cardWidth, 4, 2, 2, "F");
        }
        let cursor = y + 9;
        this.text(String(item.label).toUpperCase(), x + 10, cursor, { size: 6.8, bold: true, color: PDF_COLORS.soft, width: inner, lineHeight: 1.2 });
        cursor += sizes[i].label + 4;
        this.text(item.value, x + 10, cursor, { size: item.valueSize ?? 15, bold: true, color: item.color ?? PDF_COLORS.text, width: inner, lineHeight: 1.1 });
        cursor += sizes[i].value + 4;
        if (item.hint) this.text(item.hint, x + 10, cursor, { size: 7.2, color: palette?.text ?? PDF_COLORS.soft, width: inner, lineHeight: 1.2 });
      });
      this.y = y + height + gap;
    }
  }

  // Tabela com cabecalho repetido a cada pagina.
  //   columns: [{ header, width (pt | "*"), align, text(row), render(row, box), size, bold(row), color(row) }]
  table({ columns, rows, rowStyle, fontSize = 8.6, padX = 5, padY = 5, minRowHeight = 19, zebra = true }) {
    const fixed = columns.reduce((sum, c) => sum + (typeof c.width === "number" ? c.width : 0), 0);
    const flexible = columns.filter((c) => typeof c.width !== "number").length;
    const flexWidth = flexible ? (this.contentWidth - fixed) / flexible : 0;
    const widths = columns.map((c) => (typeof c.width === "number" ? c.width : flexWidth));
    const headerHeight = Math.max(
      18,
      ...columns.map((c, i) => this.textHeight(String(c.header ?? "").toUpperCase(), { size: 6.8, bold: true, width: widths[i] - padX * 2, lineHeight: 1.2 }) + 11),
    );

    const drawHeader = () => {
      this.ensure(headerHeight + minRowHeight);
      const y = this.y;
      this.doc.setFillColor(PDF_COLORS.surface);
      this.doc.rect(this.left, y, this.contentWidth, headerHeight, "F");
      let x = this.left;
      columns.forEach((c, i) => {
        this.text(String(c.header ?? "").toUpperCase(), x + padX, y + 5.5, {
          size: 6.8,
          bold: true,
          color: PDF_COLORS.soft,
          width: widths[i] - padX * 2,
          align: c.align ?? "left",
          lineHeight: 1.2,
        });
        x += widths[i];
      });
      this.hLine(this.left, this.right, y + headerHeight);
      this.y = y + headerHeight;
    };

    drawHeader();
    rows.forEach((row, index) => {
      const style = rowStyle?.(row, index) ?? {};
      const isBold = (c) => c.bold?.(row) ?? style.bold ?? false;
      const heights = columns.map((c, i) => {
        const text = c.text?.(row);
        const measured = text ? this.textHeight(text, { size: c.size ?? fontSize, bold: isBold(c), width: widths[i] - padX * 2 }) : 0;
        return Math.max(measured, c.minHeight ?? 0);
      });
      const height = Math.max(minRowHeight, Math.max(...heights) + padY * 2);
      if (this.ensure(height)) drawHeader();

      const y = this.y;
      if (style.fill || (zebra && index % 2 === 1)) {
        this.doc.setFillColor(style.fill ?? PDF_COLORS.zebra);
        this.doc.rect(this.left, y, this.contentWidth, height, "F");
      }
      if (style.topRule) this.hLine(this.left, this.right, y, { color: PDF_COLORS.soft, width: 0.8 });

      let x = this.left;
      columns.forEach((c, i) => {
        const box = { x: x + padX, y: y + padY, w: widths[i] - padX * 2, h: height - padY * 2 };
        if (c.render) c.render(row, box);
        else {
          this.text(c.text?.(row), box.x, box.y, {
            size: c.size ?? fontSize,
            bold: isBold(c),
            color: c.color?.(row) ?? style.color ?? PDF_COLORS.text,
            width: box.w,
            align: c.align ?? "left",
          });
        }
        x += widths[i];
      });
      this.hLine(this.left, this.right, y + height, { width: 0.5 });
      this.y = y + height;
    });
    this.y += 4;
  }

  // Cabecalho (exceto na 1a pagina) e rodape com "Pagina X de Y".
  decorate({ headerLeft, headerRight, footerLeft }) {
    const total = this.doc.getNumberOfPages();
    for (let page = 1; page <= total; page += 1) {
      this.doc.setPage(page);
      if (page > 1) {
        this.text(headerLeft, this.left, 22, { size: 8, bold: true, color: PDF_COLORS.brand });
        if (headerRight) this.text(headerRight, this.left, 22, { size: 7.5, color: PDF_COLORS.soft, width: this.contentWidth, align: "right" });
        this.hLine(this.left, this.right, 38);
      }
      this.hLine(this.left, this.right, this.height - 40);
      this.text(footerLeft, this.left, this.height - 33, { size: 7, color: PDF_COLORS.muted });
      this.text(`Página ${page} de ${total}`, this.left, this.height - 33, {
        size: 7,
        color: PDF_COLORS.soft,
        width: this.contentWidth,
        align: "right",
      });
    }
  }

  save(filename) {
    this.doc.save(filename);
  }
}
