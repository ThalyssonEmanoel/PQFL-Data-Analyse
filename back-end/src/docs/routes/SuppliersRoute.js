const tag = "Suppliers";

const syncResultSchema = { $ref: "#/components/schemas/SyncResult" };
const supplierSchema = { $ref: "#/components/schemas/Supplier" };

const SuppliersPath = {
  "/suppliers/v1": {
    get: {
      tags: [tag],
      summary: "Listar todos os fornecedores (com sincronização automática)",
      description:
        "**Permissão:** admin (fala com o Coletum). " +
        "Se o banco estiver vazio, executa um pull completo do Coletum (até 4 requisições). Caso contrário, executa um pull incremental usando `updated_after` antes de retornar todos os registros.",
      security: [{ bearerAuth: [] }],
      responses: {
        200: {
          description: "Lista completa de fornecedores acompanhada do resumo da sincronização.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  total: { type: "integer", example: 794 },
                  data: { type: "array", items: supplierSchema },
                  sync: syncResultSchema,
                },
              },
            },
          },
        },
        401: { description: "Não autenticado (accessToken ausente/inválido)." },
        403: { description: "Sem permissão (requer admin)." },
        429: { description: "Cota mensal do Coletum esgotada." },
        500: { description: "Erro interno." },
      },
    },
  },
  "/suppliers": {
    get: {
      tags: [tag],
      summary: "Listar fornecedores paginados (somente do banco local)",
      description:
        "**Permissão:** admin ou member (apenas leitura do banco, não chama o Coletum). " +
        "Retorna apenas registros já presentes no banco (PostgreSQL).",
      parameters: [
        {
          name: "page",
          in: "query",
          required: false,
          schema: { type: "integer", minimum: 1, default: 1 },
        },
        {
          name: "page_size",
          in: "query",
          required: false,
          schema: { type: "integer", minimum: 1, maximum: 500, default: 50 },
        },
        {
          name: "id",
          in: "query",
          required: false,
          description: "Filtra pelo _id do registro (uuid).",
          schema: { type: "string", format: "uuid" },
          example: "69f8cafe-e1d7-191c-6089-6ade00000000",
        },
        {
          name: "nome",
          in: "query",
          required: false,
          description: "Filtra por nome do fornecedor (answer._nome350925), case-insensitive.",
          schema: { type: "string" },
          example: "Eliane resena dos Santos",
        },
      ],
      responses: {
        200: {
          description: "Página de fornecedores.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  data: { type: "array", items: supplierSchema },
                  pagination: { $ref: "#/components/schemas/Pagination" },
                },
              },
            },
          },
        },
        400: { description: "Parâmetros inválidos." },
        401: { description: "Não autenticado." },
      },
    },
  },
  "/suppliers/{id}/pdf": {
    get: {
      tags: [tag],
      summary: "Exportar o relatório de um produtor em PDF",
      description:
        "**Permissão:** admin ou member (apenas leitura do banco). " +
        "Gera o relatório de avaliação BPA de um formulário: capa com grupo e pontuação, identificação, " +
        "resumo (pontuação, grupo, situação, CPP, resíduos, checklist), PAE, itens imprescindíveis, " +
        "pontuação por categoria, PBPA, checklist item a item, histórico por período e demais respostas " +
        "agrupadas por tema. Retorna `application/pdf` como anexo.\n\n" +
        "Use `secoes` para escolher o conteúdo. Sem `identificacao`, o relatório não traz nome, documentos, " +
        "contato, endereço nem localização: usa só o pseudônimo do produtor (LGPD, minimização). " +
        "CPF e RG sempre saem mascarados.",
      security: [{ bearerAuth: [] }],
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          description: "_id do fornecedor (uuid).",
          schema: { type: "string", format: "uuid" },
          example: "69f8cafe-e1d7-191c-6089-6ade00000000",
        },
        {
          name: "secoes",
          in: "query",
          required: false,
          description:
            "Seções do relatório, separadas por vírgula. Sem o parâmetro saem todas. " +
            "Valores: `resumo`, `pae`, `imprescindiveis`, `categorias`, `pbpa`, `checklist`, `historico`, `respostas`, `identificacao`.",
          schema: { type: "string" },
          example: "resumo,pae,categorias,pbpa,checklist",
        },
        {
          name: "fuso_horario",
          in: "query",
          required: false,
          description:
            "Fuso horário IANA das datas do relatório (o front-end envia o do navegador). " +
            "Ausente ou inválido: usa `REPORT_TIMEZONE` do servidor ou `America/Porto_Velho`.",
          schema: { type: "string" },
          example: "America/Porto_Velho",
        },
      ],
      responses: {
        200: {
          description: "Arquivo PDF do relatório.",
          content: {
            "application/pdf": {
              schema: { type: "string", format: "binary" },
            },
          },
        },
        400: { description: "Parâmetro `secoes` sem nenhuma seção válida." },
        401: { description: "Não autenticado." },
        404: { description: "Formulário não encontrado." },
        500: { description: "Erro interno." },
      },
    },
  },
  "/suppliers/pull-all": {
    post: {
      tags: [tag],
      summary: "Forçar sincronização completa com o Coletum",
      description:
        "**Permissão:** admin (fala com o Coletum). " +
        "Ignora o estado de sincronização e busca todas as páginas do formulário (limitado a 4 requisições por execução).",
      security: [{ bearerAuth: [] }],
      responses: {
        200: {
          description: "Sincronização concluída.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  message: { type: "string" },
                  sync: syncResultSchema,
                },
              },
            },
          },
        },
        401: { description: "Não autenticado." },
        403: { description: "Sem permissão (requer admin)." },
        429: { description: "Cota mensal do Coletum esgotada." },
      },
    },
  },
  "/suppliers/pull-partial": {
    post: {
      tags: [tag],
      summary: "Sincronização incremental (Delta Sync)",
      description:
        "**Permissão:** admin (fala com o Coletum). " +
        "Usa o último `lastSyncedAt` como `updated_after` na chamada ao Coletum. Se o banco estiver vazio, executa um pull completo automaticamente.",
      security: [{ bearerAuth: [] }],
      responses: {
        200: {
          description: "Sincronização incremental concluída.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  message: { type: "string" },
                  sync: syncResultSchema,
                },
              },
            },
          },
        },
        401: { description: "Não autenticado." },
        403: { description: "Sem permissão (requer admin)." },
        429: { description: "Cota mensal do Coletum esgotada." },
      },
    },
  },
};

export default SuppliersPath;
