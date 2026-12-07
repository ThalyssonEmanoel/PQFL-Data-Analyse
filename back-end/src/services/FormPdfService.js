import PDFDocument from "pdfkit";
import { extractLocationPoint } from "../utils/geo.js";

// Gera o PDF do formulario de um produtor (respostas do Coletum + resumo da pontuacao).
// O documento e escrito diretamente no PDFDocument recebido; o controller cuida do pipe/headers.

const BRAND = "#275f30";
const MUTED = "#64748b";
const LINE = "#e2e8f0";

// Converte a chave crua do Coletum (ex.: "_nome350925") em um rotulo legivel.
function humanizeKey(key) {
  const cleaned = String(key)
    .replace(/^_+/, "")
    .replace(/\d+$/, "")
    .replace(/_+/g, " ")
    .trim();
  if (!cleaned) return String(key);
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

// Formata um valor de resposta para exibicao textual no PDF.
function formatValue(value) {
  if (value === null || value === undefined || value === "") return "—";

  if (Array.isArray(value)) {
    if (value.length === 0) return "—";
    const looksLikeUrl = value.every((v) => typeof v === "string" && /^https?:\/\//i.test(v));
    if (looksLikeUrl) return `${value.length} arquivo(s) anexado(s)`;
    return value.map((v) => formatValue(v)).join(", ");
  }

  if (typeof value === "object") {
    if (value.type === "Point" && Array.isArray(value.coordinates)) {
      const [lng, lat] = value.coordinates;
      return `Lat ${Number(lat).toFixed(5)}, Lng ${Number(lng).toFixed(5)}`;
    }
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  if (typeof value === "boolean") return value ? "Sim" : "Não";
  return String(value);
}

// Cria um PDFDocument novo (o controller faz o pipe e o end).
export function createPdfDocument() {
  return new PDFDocument({ size: "A4", margin: 40, bufferPages: true });
}

// Escreve o conteudo do formulario no documento.
export function writeFormPdf(doc, { supplier, calculated }) {
  const answer = supplier?.answer ?? {};
  const producerName =
    calculated?.producerName || answer._nome350925 || "Produtor sem nome";
  const point = extractLocationPoint(answer);

  // -------- Cabecalho --------
  doc
    .fillColor(BRAND)
    .fontSize(18)
    .font("Helvetica-Bold")
    .text("Formulário PQFL", { continued: false });
  doc
    .fillColor("#0f172a")
    .fontSize(13)
    .text(producerName);
  doc.moveDown(0.2);

  doc.fontSize(9).fillColor(MUTED).font("Helvetica");
  const metaLines = [
    `ID do produtor: ${calculated?.producerId || "—"}`,
    `Coletum ID: ${supplier?.coletumId || "—"}`,
    `Documento: ${supplier?._id || "—"}`,
    calculated ? `Grupo: ${calculated.group} · Pontuação: ${Number(calculated.totalScore).toFixed(1)}/100` : null,
    point ? `Localização: Lat ${point.lat.toFixed(5)}, Lng ${point.lng.toFixed(5)}` : null,
    `Gerado em: ${new Date().toLocaleString("pt-BR")}`,
  ].filter(Boolean);
  doc.text(metaLines.join("   ·   "), { width: 515 });

  doc.moveDown(0.6);
  drawDivider(doc);
  doc.moveDown(0.6);

  // -------- Pontuacao por categoria --------
  if (calculated?.categoryScores) {
    sectionTitle(doc, "Pontuação por categoria");
    const entries = normalizeCategoryScores(calculated.categoryScores);
    for (const cat of entries) {
      keyValueRow(
        doc,
        cat.label,
        `${(cat.rawScore * 100).toFixed(0)}% · ${Number(cat.weightedScore).toFixed(1)}/${cat.weight}`
      );
    }
    doc.moveDown(0.4);
    keyValueRow(doc, "Pontuação total", `${Number(calculated.totalScore).toFixed(1)}/100`, true);
    doc.moveDown(0.6);
    drawDivider(doc);
    doc.moveDown(0.6);
  }

  // -------- Respostas do formulario --------
  sectionTitle(doc, "Respostas do formulário");
  const keys = Object.keys(answer);
  if (keys.length === 0) {
    doc.fontSize(10).fillColor(MUTED).font("Helvetica").text("Sem respostas registradas.");
  } else {
    for (const key of keys) {
      keyValueRow(doc, humanizeKey(key), formatValue(answer[key]));
    }
  }

  // Rodape com numeracao de paginas.
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    doc
      .fontSize(8)
      .fillColor(MUTED)
      .font("Helvetica")
      .text(
        `PQFL Dashboard · Página ${i + 1} de ${range.count}`,
        40,
        doc.page.height - 30,
        { align: "center", width: doc.page.width - 80 }
      );
  }
}

// categoryScores pode ser um Map (lean mantem como objeto) — normaliza para array.
function normalizeCategoryScores(categoryScores) {
  const obj = categoryScores instanceof Map ? Object.fromEntries(categoryScores) : categoryScores;
  return Object.values(obj || {}).map((c) => ({
    label: c.label,
    weight: c.weight,
    rawScore: c.rawScore ?? 0,
    weightedScore: c.weightedScore ?? 0,
  }));
}

function sectionTitle(doc, text) {
  doc.fontSize(12).fillColor(BRAND).font("Helvetica-Bold").text(text);
  doc.moveDown(0.3);
}

function keyValueRow(doc, label, value, strong = false) {
  const startX = doc.x;
  const labelWidth = 200;
  const y = doc.y;
  doc
    .fontSize(9.5)
    .fillColor(MUTED)
    .font(strong ? "Helvetica-Bold" : "Helvetica")
    .text(`${label}:`, startX, y, { width: labelWidth, continued: false });
  doc
    .fontSize(9.5)
    .fillColor("#0f172a")
    .font(strong ? "Helvetica-Bold" : "Helvetica")
    .text(String(value), startX + labelWidth + 8, y, { width: 515 - labelWidth - 8 });
  doc.moveDown(0.15);
}

function drawDivider(doc) {
  const y = doc.y;
  doc
    .strokeColor(LINE)
    .lineWidth(1)
    .moveTo(40, y)
    .lineTo(doc.page.width - 40, y)
    .stroke();
}
