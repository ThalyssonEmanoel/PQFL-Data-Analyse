const SuppliersCalculatedSchema = {
  CategoryScore: {
    type: "object",
    properties: {
      key: { type: "string", example: "manejoSanitario" },
      label: { type: "string", example: "Manejo sanitario" },
      weight: { type: "number", example: 20 },
      rawScore: { type: "number", example: 0.6 },
      weightedScore: { type: "number", example: 12 },
      questionCount: { type: "integer", example: 5 },
      matchedFields: { type: "array", items: { type: "string" } },
    },
  },
  FactorDiagnostic: {
    type: "object",
    properties: {
      key: { type: "string" },
      label: { type: "string" },
      conformity: {
        type: "number",
        nullable: true,
        description: "Conformes / aplicaveis (0..1). null quando todos os itens sao NA.",
      },
      applicableCount: { type: "integer" },
      notApplicableCount: { type: "integer" },
      gap: { type: "number" },
      checkedFields: { type: "array", items: { type: "string" } },
      failedFields: { type: "array", items: { type: "string" } },
      failedFieldLabels: { type: "array", items: { type: "string" } },
      definedCount: {
        type: "integer",
        description: "Qtde de perguntas oficiais S/N definidas para a categoria.",
      },
      foundCount: {
        type: "integer",
        description: "Qtde dessas perguntas efetivamente encontradas no payload do Coletum.",
      },
      missingFields: {
        type: "array",
        items: { type: "string" },
        description: "Perguntas oficiais nao encontradas no payload deste fornecedor.",
      },
      fields: {
        type: "array",
        description: "Detalhamento por pergunta oficial da categoria (para expandir no front).",
        items: { $ref: "#/components/schemas/DiagnosticField" },
      },
    },
  },
  DiagnosticField: {
    type: "object",
    description: "Pergunta oficial (item do checklist) de uma categoria e sua conformidade.",
    properties: {
      questionId: { type: "string", nullable: true, example: "3.2" },
      label: { type: "string", example: "3.2 Possui calendário sanitário?" },
      fieldName: { type: "string", nullable: true },
      imprescindivel: {
        type: "boolean",
        description: "Item marcado como TIPO 'I' (Imprescindível) no Manual MAPA.",
      },
      found: { type: "boolean", description: "Campo encontrado no payload do Coletum." },
      status: {
        type: "string",
        enum: ["conforme", "nao_conforme", "nao_se_aplica"],
        description: "Resposta vazia/nula ou NA ('Opção 3') = nao_se_aplica (sai do denominador).",
      },
      conforming: { type: "boolean", description: "Resposta conforme (Sim)." },
      notApplicable: { type: "boolean", description: "Item nao se aplica ao produtor." },
    },
  },
  OfficialFieldsCoverage: {
    type: "object",
    description:
      "Comparacao por categoria entre as perguntas oficiais esperadas e os campos presentes no formulario do Coletum.",
    properties: {
      key: { type: "string", example: "manejoSanitario" },
      label: { type: "string", example: "Manejo sanitário" },
      definedCount: { type: "integer", example: 8 },
      foundCount: { type: "integer", example: 8 },
      missingFields: { type: "array", items: { type: "string" } },
    },
  },
  CalculatedActions: {
    type: "object",
    properties: {
      inPAE: { type: "boolean" },
      paeReasons: { type: "array", items: { type: "string" } },
      pbpaCategories: { type: "array", items: { type: "string" } },
      pbpaActions: { type: "array", items: { type: "string" } },
      paeActions: { type: "array", items: { type: "string" } },
      factorDiagnostics: {
        type: "array",
        items: { $ref: "#/components/schemas/FactorDiagnostic" },
      },
      failedImprescindiveis: {
        type: "array",
        description: "Itens imprescindiveis aplicaveis e nao conformes.",
        items: {
          type: "object",
          properties: { categoryKey: { type: "string" }, label: { type: "string" } },
        },
      },
      groupByScore: {
        type: "string",
        enum: ["G1", "G2", "G3"],
        description: "Grupo pela pontuacao, antes da regra dos imprescindiveis.",
      },
      cappedByImprescindivel: {
        type: "boolean",
        description: "true quando o produtor seria G1 mas caiu para G2 por imprescindivel nao conforme.",
      },
    },
  },
  SupplierCalculated: {
    type: "object",
    properties: {
      _id: { type: "string", description: "Mesmo _id do fornecedor em `suppliers`." },
      coletumId: { type: "string" },
      formId: { type: "string" },
      producerId: {
        type: "string",
        nullable: true,
        example: "p-3f9a1c0b7e2d4a61",
        description: "Pseudonimo do produtor (HMAC do CPF). O CPF nunca e exposto.",
      },
      producerName: { type: "string", nullable: true },
      group: { type: "string", enum: ["G1", "G2", "G3"] },
      totalScore: { type: "number" },
      categoryScores: {
        type: "object",
        description:
          "Mapa key -> pontuacao por categoria. Sao 14 categorias oficiais BPA (itens I a XIV do Manual PQFL/MAPA).",
        additionalProperties: { $ref: "#/components/schemas/CategoryScore" },
      },
      actions: { $ref: "#/components/schemas/CalculatedActions" },
      metrics: {
        type: "object",
        properties: {
          cpp: {
            type: "number",
            nullable: true,
            description: "CPP da ultima analise, na unidade de `cppUnit` (mil UFC/mL).",
          },
          cppUnit: { type: "string", example: "mil UFC/mL" },
          cppLimit: { type: "number", example: 300 },
          cppAboveLimit: { type: "boolean" },
          hasResidue: { type: "boolean" },
          residueAnswer: {
            type: "string",
            nullable: true,
            example: "Menos de 3 meses",
            description: "Resposta a 'ultima vez com problema de residuos'.",
          },
        },
      },
      officialFieldsCoverage: {
        type: "array",
        description: "Cobertura por categoria dos campos oficiais x campos presentes no Coletum.",
        items: { $ref: "#/components/schemas/OfficialFieldsCoverage" },
      },
      unmappedScoredFields: { type: "array", items: { type: "string" } },
      calculatedAt: { type: "string", format: "date-time" },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
  },
  ProducerPeriodSnapshot: {
    type: "object",
    properties: {
      periodKey: { type: "string", example: "2024-05" },
      periodLabel: { type: "string", example: "05/2024" },
      recordedAt: { type: "string", format: "date-time", nullable: true },
      producerName: { type: "string", nullable: true },
      totalScore: { type: "number", example: 82.5 },
      group: { type: "string", enum: ["G1", "G2", "G3"] },
      categoryScores: {
        type: "object",
        additionalProperties: { $ref: "#/components/schemas/CategoryScore" },
      },
      metrics: {
        type: "object",
        properties: {
          cpp: {
            type: "number",
            nullable: true,
            description: "CPP da ultima analise, na unidade de `cppUnit` (mil UFC/mL).",
          },
          cppUnit: { type: "string", example: "mil UFC/mL" },
          cppLimit: { type: "number", example: 300 },
          cppAboveLimit: { type: "boolean" },
          hasResidue: { type: "boolean" },
          residueAnswer: {
            type: "string",
            nullable: true,
            example: "Menos de 3 meses",
            description: "Resposta a 'ultima vez com problema de residuos'.",
          },
        },
      },
      actions: { $ref: "#/components/schemas/CalculatedActions" },
    },
  },
  ProducerPeriodHistory: {
    type: "object",
    properties: {
      producerId: { type: "string" },
      producerName: { type: "string", nullable: true },
      supported: {
        type: "boolean",
        description: "true quando ha 2+ periodos comparaveis para o produtor.",
      },
      latestPeriodKey: { type: "string", nullable: true, example: "2024-05" },
      periods: {
        type: "array",
        description: "Periodos do produtor, do mais recente para o mais antigo.",
        items: {
          type: "object",
          properties: {
            key: { type: "string", example: "2024-05" },
            label: { type: "string", example: "05/2024" },
            sortOrder: { type: "integer", example: 202405 },
          },
        },
      },
      snapshots: {
        type: "object",
        description: "Mapa periodKey -> snapshot pontuado do produtor naquele periodo.",
        additionalProperties: { $ref: "#/components/schemas/ProducerPeriodSnapshot" },
      },
    },
  },
  CalculateAllResult: {
    type: "object",
    properties: {
      processed: { type: "integer", example: 794 },
      totalInDatabase: { type: "integer", example: 794 },
      groups: {
        type: "object",
        properties: {
          G1: { type: "integer", example: 120 },
          G2: { type: "integer", example: 380 },
          G3: { type: "integer", example: 294 },
        },
      },
      inPAECount: { type: "integer", example: 12 },
      calculatedAt: { type: "string", format: "date-time" },
    },
  },
};

export default SuppliersCalculatedSchema;
