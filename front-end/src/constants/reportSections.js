// Opcoes dos dialogos de exportacao em PDF. Ficam fora dos geradores para que as
// telas nao carreguem o jsPDF so para montar o dialogo (o gerador e importado sob
// demanda, no clique em "Exportar").

// Tela "Visao Geral" (PDF gerado no navegador: src/utils/pdf/dashboardReport.js).
export const DASHBOARD_SECTIONS = [
  {
    key: "updates",
    label: "Últimas atualizações",
    description: "Datas da última coleta no Coletum e do último recálculo das pontuações (na capa).",
  },
  {
    key: "cards",
    label: "Cards de indicadores",
    description: "Produtores avaliados, pontuação média, produtores em G1 e em PAE.",
  },
  {
    key: "map",
    label: "Mapa dos produtores",
    description: "Localização de cada produtor, colorida pelo grupo. O mapa base vem do OpenStreetMap.",
  },
  {
    key: "distribution",
    label: "Distribuição por grupo (gráfico de pizza)",
    description: "Gráfico com a quantidade de produtores em G1, G2 e G3.",
  },
  {
    key: "categories",
    label: "Conformidade média por categoria BPA",
    description: "Barras com a conformidade média de cada uma das 14 categorias.",
  },
  {
    key: "pae",
    label: "Produtores em PAE",
    description: "Lista dos produtores em Plano de Ação Emergencial, com os motivos.",
  },
];

// Relatorio de um produtor (PDF gerado no back-end: GET /suppliers/:id/pdf?secoes=...).
// As chaves sao as aceitas pelo back-end (FormPdfService.REPORT_SECTIONS).
export const PRODUCER_REPORT_SECTIONS = [
  {
    key: "identificacao",
    label: "Dados de identificação",
    description:
      "Nome, CPF e RG mascarados, contato, endereço e localização. Desmarque para gerar o relatório só com o pseudônimo do produtor (LGPD).",
  },
  {
    key: "resumo",
    label: "Resumo da avaliação",
    description: "Pontuação, grupo, situação, CPP, resíduos e quantos itens do checklist foram respondidos.",
  },
  {
    key: "pae",
    label: "Plano de Ação Emergencial (PAE)",
    description: "Motivos e ações emergenciais quando o produtor está em PAE.",
  },
  {
    key: "imprescindiveis",
    label: "Itens imprescindíveis",
    description: "Situação de cada item imprescindível e se algum impediu o G1.",
  },
  {
    key: "categorias",
    label: "Pontuação por categoria",
    description: "Peso, conformidade e pontos de cada uma das 14 categorias BPA.",
  },
  {
    key: "pbpa",
    label: "Plano de Boas Práticas (PBPA)",
    description: "Categorias abaixo da meta, com as ações recomendadas e os itens pendentes.",
  },
  {
    key: "checklist",
    label: "Checklist detalhado",
    description: "Resposta de cada pergunta do checklist oficial: conforme, não conforme ou não se aplica.",
  },
  {
    key: "historico",
    label: "Histórico por período",
    description: "Evolução da pontuação e do grupo nos formulários anteriores do produtor.",
  },
  {
    key: "respostas",
    label: "Demais respostas do formulário",
    description: "Perfil, propriedade, rebanho, ordenha e insumos, agrupados por tema.",
  },
];
