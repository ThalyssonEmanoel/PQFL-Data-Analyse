import SuppliersService from "../services/SuppliersService.js";
import CategorizeService from "../services/CategorizeService.js";
import HttpStatusCodes from "../utils/HttpStatusCodes.js";
import { listSuppliersQuerySchema } from "../schemas/supplierSchema.js";
import buildErrorPayload from "../utils/buildErrorPayload.js";
import SupplierRepository from "../repositories/SupplierRepository.js";
import SupplierCalculatedRepository from "../repositories/SupplierCalculatedRepository.js";
import {
  createProducerReport,
  parseReportSections,
  REPORT_SECTION_KEYS,
} from "../services/FormPdfService.js";
import logger from "../config/logger.js";

// Gera um nome de arquivo seguro (sem acentos/espacos) para o PDF.
const safeFileName = (label, ext = "pdf") => {
  const base = String(label || "formulario")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return `${base || "formulario"}.${ext}`;
};

// Apos sincronizar, recalcula as pontuacoes para que a tela reflita os dados novos.
// So recalcula quando algo foi importado (sync sem novidades nao muda nada).
const recalculateIfNeeded = async (sync) =>
  sync?.imported > 0 ? new CategorizeService().calculateAll() : null;

// Handlers HTTP para operacoes de fornecedores.
class SuppliersController {
  // Lista todos os fornecedores; sincroniza antes caso o banco esteja vazio ou haja delta.
  static async listAllSuppliers(req, res) {
    try {
      const service = new SuppliersService();
      const totalInDatabase = await service.listAllFromDatabase();
      if (totalInDatabase.total === 0) {
        const sync = await service.pullAll();
        const calculation = await recalculateIfNeeded(sync);
        const fresh = await service.listAllFromDatabase();
        return res.status(HttpStatusCodes.OK.code).json({ ...fresh, sync, calculation });
      }
      const sync = await service.pullPartial();
      const calculation = await recalculateIfNeeded(sync);
      const fresh = await service.listAllFromDatabase();
      return res.status(HttpStatusCodes.OK.code).json({ ...fresh, sync, calculation });
    } catch (error) {
      const { status, body } = buildErrorPayload(error);
      return res.status(status).json(body);
    }
  }

  // Lista fornecedores com paginacao, validando os parametros da query string.
  static async listSuppliers(req, res) {
    try {
      const query = listSuppliersQuerySchema.parse(req.query);
      const service = new SuppliersService();
      const result = await service.listPaginated({
        page: query.page,
        pageSize: query.page_size,
        id: query.id,
        nome: query.nome,
      });
      return res.status(HttpStatusCodes.OK.code).json(result);
    } catch (error) {
      const { status, body } = buildErrorPayload(error);
      return res.status(status).json(body);
    }
  }

  // Exporta o relatorio do produtor em PDF (avaliacao BPA + respostas do formulario).
  // ?secoes=resumo,pae,... escolhe o conteudo; sem o parametro saem todas as secoes.
  static async exportFormPdf(req, res) {
    try {
      const sections = parseReportSections(req.query.secoes);
      if (!sections) {
        return res.status(HttpStatusCodes.BAD_REQUEST.code).json({
          message: `Parâmetro "secoes" inválido. Valores aceitos: ${REPORT_SECTION_KEYS.join(", ")}.`,
        });
      }

      const { id } = req.params;
      const supplier = await SupplierRepository.findById(id);
      if (!supplier) {
        return res
          .status(HttpStatusCodes.NOT_FOUND.code)
          .json({ message: "Formulário não encontrado." });
      }
      // Calculado e opcional: se ausente, o PDF sai apenas com as respostas.
      const calculated = await SupplierCalculatedRepository.findById(id);

      // Historico por periodo: falha aqui nao impede o relatorio.
      let history = null;
      if (calculated?.producerId && sections.includes("historico")) {
        try {
          history = await new CategorizeService().getProducerPeriodHistory(calculated.producerId);
        } catch (error) {
          logger.warn({ err: error, supplierId: id }, "PDF do produtor: historico indisponivel");
        }
      }

      // O documento e montado inteiro antes dos headers: erro no meio vira JSON 500.
      // Datas no fuso do usuario (o front envia o do navegador); invalido -> padrao.
      const doc = createProducerReport({
        supplier,
        calculated,
        history,
        sections,
        timeZone: req.query.fuso_horario,
      });

      // Sem a secao de identificacao, nem o nome do arquivo leva o nome do produtor.
      const fileLabel = sections.includes("identificacao")
        ? calculated?.producerName || supplier?.answer?._nome350925
        : calculated?.producerId;
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeFileName(`relatorio-${fileLabel || "produtor"}`)}"`
      );
      doc.pipe(res);
      doc.end();
    } catch (error) {
      const { status, body } = buildErrorPayload(error);
      return res.status(status).json(body);
    }
  }

  // Dispara sincronizacao completa com o Coletum.
  static async pullAllSuppliers(req, res) {
    try {
      const service = new SuppliersService();
      const sync = await service.pullAll();
      const calculation = await recalculateIfNeeded(sync);
      return res
        .status(HttpStatusCodes.OK.code)
        .json({ message: "Sincronização completa concluída", sync, calculation });
    } catch (error) {
      const { status, body } = buildErrorPayload(error);
      return res.status(status).json(body);
    }
  }

  // Dispara sincronizacao incremental (delta) com o Coletum.
  static async pullPartialSupplier(req, res) {
    try {
      const service = new SuppliersService();
      const sync = await service.pullPartial();
      const calculation = await recalculateIfNeeded(sync);
      return res
        .status(HttpStatusCodes.OK.code)
        .json({ message: "Sincronização incremental concluída", sync, calculation });
    } catch (error) {
      const { status, body } = buildErrorPayload(error);
      return res.status(status).json(body);
    }
  }
}

export default SuppliersController;
