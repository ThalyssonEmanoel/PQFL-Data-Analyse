const tag = "SuppliersCalculated";

const SuppliersCalculatedPath = {
  "/suppliers-calculated/calculate": {
    post: {
      tags: [tag],
      summary: "Calcular pontuacoes/classificacoes de TODOS os fornecedores",
      description:
        "**Permissao:** admin (operacao de escrita pesada). " +
        "Le todos os fornecedores presentes no banco (tabela `suppliers`), executa o calculo BPA (scoring) e faz upsert incremental na tabela `suppliers_calculated`. Nenhum registro existente e apagado.",
      security: [{ bearerAuth: [] }],
      responses: {
        200: {
          description: "Calculo concluido.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  message: { type: "string", example: "Calculo concluido" },
                  result: { $ref: "#/components/schemas/CalculateAllResult" },
                },
              },
            },
          },
        },
        401: { description: "Nao autenticado." },
        403: { description: "Sem permissao (requer admin)." },
        500: { description: "Erro interno." },
      },
    },
  },
  "/suppliers-calculated/periods": {
    get: {
      tags: [tag],
      summary: "Historico de periodos de um produtor (comparacao entre periodos)",
      description:
        "**Permissao:** admin ou member (somente leitura). " +
        "Reconstroi, a partir dos envios brutos (collection `suppliers`), os periodos em que o produtor possui dados, ja pontuados. " +
        "O campo `supported` indica se ha 2 ou mais periodos comparaveis — o front-end so deve oferecer a comparacao por periodo quando `supported = true`.",
      security: [{ bearerAuth: [] }],
      parameters: [
        {
          name: "producerId",
          in: "query",
          required: true,
          description: "Identificador do produtor (campo `producerId` retornado em `suppliers-calculated`).",
          schema: { type: "string" },
          example: "12345",
        },
      ],
      responses: {
        200: {
          description: "Historico de periodos do produtor.",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ProducerPeriodHistory" },
            },
          },
        },
        400: { description: "Parametros invalidos (producerId ausente)." },
        401: { description: "Nao autenticado." },
      },
    },
  },
  "/suppliers-calculated/locations": {
    get: {
      tags: [tag],
      summary: "Localizações (lat/lng) dos produtores para o mapa",
      description:
        "**Permissao:** admin ou member (somente leitura). " +
        "Extrai o GPS (GeoJSON Point) do formulário de cada fornecedor (collection `suppliers`) e o enriquece com grupo/pontuação vindos de `suppliers-calculated`. Retorna apenas produtores que possuem coordenadas válidas.",
      security: [{ bearerAuth: [] }],
      responses: {
        200: {
          description: "Lista de localizações dos produtores.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  data: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        id: { type: "string", format: "uuid", example: "69f8cafe-e1d7-191c-6089-6ade00000000" },
                        producerId: { type: "string", nullable: true, example: "12345" },
                        producerName: { type: "string", nullable: true, example: "Poliana Vicente Oliveira" },
                        group: { type: "string", nullable: true, enum: ["G1", "G2", "G3"], example: "G2" },
                        totalScore: { type: "number", nullable: true, example: 62.5 },
                        inPAE: { type: "boolean", example: false },
                        lat: { type: "number", example: -10.28833 },
                        lng: { type: "number", example: -64.14276 },
                      },
                    },
                  },
                  total: { type: "integer", example: 128 },
                },
              },
            },
          },
        },
        401: { description: "Nao autenticado." },
        500: { description: "Erro interno." },
      },
    },
  },
  "/suppliers-calculated": {
    get: {
      tags: [tag],
      summary: "Listar fornecedores calculados (paginado)",
      description:
        "**Permissao:** admin ou member (somente leitura). " +
        "Retorna documentos da collection `suppliers-calculated` com paginacao e filtros opcionais. O filtro `nome` e aplicado sobre `producerName` (denormalizado a partir de `answer._nome350925` do payload original).",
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
          name: "_id",
          in: "query",
          required: false,
          description: "Filtra pelo _id do registro (uuid; mesmo _id do fornecedor em `suppliers`).",
          schema: { type: "string", format: "uuid" },
          example: "69f8cafe-e1d7-191c-6089-6ade00000000",
        },
        {
          name: "nome",
          in: "query",
          required: false,
          description: "Filtra por nome (regex case-insensitive em producerName / answer._nome350925).",
          schema: { type: "string" },
          example: "Eliane",
        },
        {
          name: "todos_formularios",
          in: "query",
          required: false,
          description:
            "Por padrao a lista traz so o formulario mais recente de cada produtor (conta produtores, nao formularios). `true` lista todos os formularios. Ignorado quando `_id` e informado.",
          schema: { type: "string", enum: ["true", "false"], default: "false" },
        },
      ],
      responses: {
        200: {
          description: "Pagina de fornecedores calculados.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  data: {
                    type: "array",
                    items: { $ref: "#/components/schemas/SupplierCalculated" },
                  },
                  pagination: { $ref: "#/components/schemas/Pagination" },
                },
              },
            },
          },
        },
        400: { description: "Parametros invalidos." },
        401: { description: "Nao autenticado." },
      },
    },
  },
};

export default SuppliersCalculatedPath;
