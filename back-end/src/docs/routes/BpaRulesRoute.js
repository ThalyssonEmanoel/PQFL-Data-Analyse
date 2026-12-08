const BpaRulesPath = {
  "/bpa/regras": {
    get: {
      tags: ["BPA"],
      summary: "Regras de negocio do calculo (fonte unica para o front-end)",
      description:
        "**Permissao:** admin ou member. Categorias (com numero e peso efetivo), limites de grupo, regras do PAE (limite e unidade da CPP, respostas de residuo que disparam) e catalogo de acoes PBPA/PAE/G1.",
      security: [{ bearerAuth: [] }],
      responses: {
        200: {
          description: "Regras atuais.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  categories: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        key: { type: "string" },
                        label: { type: "string" },
                        number: { type: "integer" },
                        weight: { type: "number" },
                        questionCount: { type: "integer" },
                        imprescindivelCount: { type: "integer" },
                      },
                    },
                  },
                  groupThresholds: {
                    type: "object",
                    properties: { G1: { type: "number" }, G2: { type: "number" } },
                  },
                  imprescindivelMaxGroupWhenFailed: { type: "string", example: "G2" },
                  pae: {
                    type: "object",
                    properties: {
                      cppLimit: { type: "number", example: 300 },
                      cppUnit: { type: "string", example: "mil UFC/mL" },
                      residueRecentAnswers: { type: "array", items: { type: "string" } },
                    },
                  },
                  actions: { type: "object" },
                },
              },
            },
          },
        },
        401: { description: "Nao autenticado." },
      },
    },
  },
};

export default BpaRulesPath;
