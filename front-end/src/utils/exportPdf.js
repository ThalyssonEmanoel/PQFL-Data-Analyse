// Exportacao de elementos da tela (graficos, cards) para PDF no proprio navegador.
// Usa html2canvas para rasterizar o elemento e jsPDF para montar o arquivo.
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

// Rasteriza um elemento do DOM e gera um PDF (A4 paisagem) para download.
//  element  -> HTMLElement a ser capturado (ex.: um card com o grafico).
//  filename -> nome do arquivo salvo.
//  title    -> titulo opcional impresso no topo da pagina.
export async function exportElementToPdf(element, { filename = "grafico.pdf", title = "" } = {}) {
  if (!element) return;

  const canvas = await html2canvas(element, {
    scale: 2, // dobra a resolucao para o PDF nao ficar borrado
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
  });

  const imgData = canvas.toDataURL("image/png");
  const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 32;
  let cursorY = margin;

  if (title) {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.text(title, margin, cursorY + 4);
    cursorY += 24;
  }

  const stampedAt = new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(120);
  pdf.text(`Gerado em ${stampedAt} — PQFL Dashboard`, margin, cursorY);
  pdf.setTextColor(0);
  cursorY += 12;

  // Encaixa a imagem preservando a proporcao dentro da area util da pagina.
  const maxW = pageWidth - margin * 2;
  const maxH = pageHeight - cursorY - margin;
  const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
  const imgW = canvas.width * ratio;
  const imgH = canvas.height * ratio;

  pdf.addImage(imgData, "PNG", margin, cursorY, imgW, imgH);
  pdf.save(filename);
}

// Gera um nome de arquivo seguro a partir de um rotulo (sem acentos/espacos).
export function safeFileName(label, ext = "pdf") {
  const base = String(label || "grafico")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return `${base || "grafico"}.${ext}`;
}
