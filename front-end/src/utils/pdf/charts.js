import { PDF_COLORS, mixColor } from "./pdfDocument.js";

// Graficos vetoriais desenhados direto no PDF (nitidos em qualquer zoom/impressao).

// Mesma regra do DonutChart.vue: fatias muito pequenas (ex.: G1 com 0,1%) ganham
// uma fracao minima de desenho para continuarem visiveis; a legenda usa os
// valores reais.
export const MIN_VISIBLE_FRACTION = 0.05;

export function donutFractions(segments) {
  const total = segments.reduce((sum, s) => sum + (s.value || 0), 0);
  if (!total) return { total, fractions: segments.map(() => 0), boosted: false };
  const raw = segments.map((s) => (s.value || 0) / total);
  const lifted = raw.map((f) => (f > 0 ? Math.max(f, MIN_VISIBLE_FRACTION) : 0));
  const sum = lifted.reduce((a, b) => a + b, 0) || 1;
  return {
    total,
    fractions: lifted.map((f) => f / sum),
    boosted: raw.some((f) => f > 0 && f < MIN_VISIBLE_FRACTION),
  };
}

// Setor de anel como poligono (arco externo + arco interno de volta).
function ringSegment(doc, cx, cy, inner, outer, start, end, color) {
  const steps = Math.max(3, Math.ceil(((end - start) / (Math.PI * 2)) * 120));
  const points = [];
  for (let k = 0; k <= steps; k += 1) {
    const a = start + ((end - start) * k) / steps;
    points.push([cx + outer * Math.cos(a), cy + outer * Math.sin(a)]);
  }
  for (let k = steps; k >= 0; k -= 1) {
    const a = start + ((end - start) * k) / steps;
    points.push([cx + inner * Math.cos(a), cy + inner * Math.sin(a)]);
  }
  const [x0, y0] = points[0];
  const deltas = points.slice(1).map(([x, y], i) => [x - points[i][0], y - points[i][1]]);
  doc.setFillColor(color);
  doc.lines(deltas, x0, y0, [1, 1], "F", true);
}

// Rosca com destaque opcional de um grupo: o grupo destacado sai na cor cheia e
// "saltado" para fora; os demais ficam esmaecidos.
//   segments: [{ group, value, color }]
export function drawDonut(pdf, { cx, cy, outer = 66, inner = 42, segments, highlight = null, centerValue, centerLabel }) {
  const { doc } = pdf;
  const { total, fractions } = donutFractions(segments);

  if (!total) {
    ringSegment(doc, cx, cy, inner, outer, 0, Math.PI * 2 - 0.0001, PDF_COLORS.track);
  } else {
    const visible = fractions.filter((f) => f > 0).length;
    const gap = visible > 1 ? 0.018 : 0;
    let start = -Math.PI / 2;
    segments.forEach((segment, i) => {
      const sweep = fractions[i] * Math.PI * 2;
      if (sweep <= 0) return;
      const isHighlighted = highlight && segment.group === highlight;
      const dimmed = highlight && !isHighlighted;
      const color = dimmed ? mixColor(segment.color, "#ffffff", 0.68) : segment.color;
      const out = isHighlighted ? outer + 6 : outer;
      const inn = isHighlighted ? inner - 2 : inner;
      // Rosca de um unico segmento (100%): fecha o anel sem a fenda.
      const end = visible === 1 ? start + Math.PI * 2 - 0.0001 : start + sweep - gap;
      ringSegment(doc, cx, cy, inn, out, start + (visible === 1 ? 0 : gap / 2), end, color);
      start += sweep;
    });
  }

  if (centerValue !== undefined && centerValue !== null) {
    pdf.text(String(centerValue), cx - inner, cy - 12, { size: 17, bold: true, width: inner * 2, align: "center", lineHeight: 1 });
  }
  if (centerLabel) {
    pdf.text(centerLabel, cx - inner, cy + 7, { size: 7.5, color: PDF_COLORS.soft, width: inner * 2, align: "center", lineHeight: 1.1 });
  }
}

// Barras horizontais (conformidade por categoria).
//   rows: [{ prefix, label, value (0..100) | null, color, display }]
export function drawHorizontalBars(pdf, rows, { barWidth = 150, valueWidth = 40, prefixWidth = 26, size = 8.6 } = {}) {
  const labelWidth = pdf.contentWidth - prefixWidth - barWidth - valueWidth - 16;
  rows.forEach((row, index) => {
    const labelHeight = pdf.textHeight(row.label, { size, width: labelWidth });
    const height = Math.max(18, labelHeight + 8);
    pdf.ensure(height);
    const y = pdf.y;
    if (index % 2 === 1) {
      pdf.doc.setFillColor(PDF_COLORS.zebra);
      pdf.doc.rect(pdf.left, y, pdf.contentWidth, height, "F");
    }
    if (row.prefix) pdf.text(row.prefix, pdf.left + 2, y + 4, { size, bold: true, color: PDF_COLORS.soft, width: prefixWidth - 6, align: "center" });
    pdf.text(row.label, pdf.left + prefixWidth, y + 4, { size, width: labelWidth });
    const barX = pdf.left + prefixWidth + labelWidth + 8;
    pdf.progressBar(barX, y + 6, barWidth, 6, row.value === null ? 0 : row.value / 100, row.color);
    pdf.text(row.display, barX + barWidth + 8, y + 4, { size, bold: true, color: row.value === null ? PDF_COLORS.soft : PDF_COLORS.text, width: valueWidth, align: "right" });
    pdf.hLine(pdf.left, pdf.right, y + height, { color: "#eef2f6", width: 0.5 });
    pdf.y = y + height;
  });
}
