import { OFFICIAL_FACTOR_FIELDS, PAE_CPP_UNIT } from "../Categorize/constants.js";
import { maskDocument } from "../../utils/pseudonymize.js";

// ---------------------------------------------------------------------------
// Catalogo das respostas do formulario Coletum para o relatorio em PDF.
//
// As chaves do Coletum sao ids tecnicos ("_a_mao_de_obra_na_propriedade_e351996").
// Aqui cada pergunta ganha um rotulo legivel e um grupo tematico. A chave e
// comparada pela "base" (sem "_" inicial e sem o id numerico do final), entao o
// catalogo continua valendo se o Coletum trocar o numero do componente.
// Perguntas novas, que ainda nao estao no catalogo, recebem um rotulo gerado
// (humanizeKey) e caem em "Outras respostas".
// ---------------------------------------------------------------------------

export const ANSWER_GROUPS = [
  { key: "perfil", title: "Perfil do produtor e da atividade" },
  { key: "propriedade", title: "Propriedade e infraestrutura" },
  { key: "rebanho", title: "Rebanho, reprodução e alimentação" },
  { key: "ordenha", title: "Ordenha, tanque e qualidade do leite" },
  { key: "insumos", title: "Insumos" },
  { key: "checklist", title: "Respostas do checklist BPA" },
  { key: "outros", title: "Outras respostas" },
];

export const baseKey = (key) =>
  String(key).replace(/^_+/, "").replace(/\d+$/, "").replace(/_+$/, "");

// Dados pessoais: so entram no relatorio quando a secao "identificacao" e pedida
// (CPF e RG sempre mascarados).
const IDENTIFICATION_FIELDS = [
  ["nome", "Nome do produtor"],
  ["apelido", "Apelido"],
  ["data_de_nascimento", "Data de nascimento"],
  ["cpf", "CPF"],
  ["rg", "RG"],
  ["orgao_expedidor", "Órgão expedidor do RG"],
  ["uf_de_expedicao", "UF de expedição do RG"],
  ["telefone", "Telefone"],
  ["e_mail", "E-mail"],
  ["nome_da_propriedade", "Nome da propriedade"],
  ["numero_da_propriedade_na_receita_federal_nirf", "Número do imóvel na Receita Federal (NIRF)"],
  ["endereco", "Endereço"],
  ["localizacao", "Localização (GPS)"],
  ["foto", "Foto do produtor"],
];
const IDENTIFICATION_LABEL = new Map(IDENTIFICATION_FIELDS);
const IDENTIFICATION_ORDER = new Map(IDENTIFICATION_FIELDS.map(([key], i) => [key, i]));
const MASKED_BASES = new Set(["cpf", "rg"]);

// O jsonb do Postgres reordena as chaves (mais curtas primeiro): a ordem de
// exibicao do endereco e fixada aqui.
const ADDRESS_PARTS = { endereco: "Endereço", bairro: "Bairro", municipio: "Município", estado: "Estado", cep: "CEP" };
const ADDRESS_ORDER = Object.keys(ADDRESS_PARTS);
const addressRank = (key) => {
  const rank = ADDRESS_ORDER.indexOf(baseKey(key));
  return rank === -1 ? ADDRESS_ORDER.length : rank;
};

// Em parte dos envios (versao antiga do formulario) o primeiro campo "apelido"
// guarda a resposta "possui apelido?" (Sim/Nao) e o apelido vem no segundo campo.
const YES_NO_RE = /^(sim|n[aã]o)$/i;

// Rateio da producao: a resposta "realiza rateio?" e do perfil; os familiares
// (nome, CPF, RG, nascimento) sao dados pessoais de terceiros.
const RATEIO_BASE = "realiza_algum_rateio_da_producao_entre_membros_da_familia";
const FAMILY_PARTS = {
  nome: "Familiar no rateio: nome",
  cpf: "Familiar no rateio: CPF",
  rg: "Familiar no rateio: RG",
  data_de_nascimento: "Familiar no rateio: data de nascimento",
};

const CURATED_LIST = [
  // Perfil
  ["perfil", "idade", "Idade (anos)"],
  ["perfil", "escolaridade", "Escolaridade"],
  ["perfil", "entrevistador_sexo", "Sexo do entrevistado (registrado pelo entrevistador)"],
  ["perfil", "possui_e_mail", "Possui e-mail?"],
  ["perfil", "acessa_alguma_rede_social", "Redes sociais que acessa"],
  ["perfil", "ha_quanto_tempo_trabalha_com_pecuaria_leiteira", "Há quanto tempo trabalha com pecuária leiteira?"],
  ["perfil", "a_mao_de_obra_na_propriedade_e", "A mão de obra na propriedade é"],
  ["perfil", "quantas_pessoas_estao_envolvidas_na_atividade_leiteira", "Pessoas envolvidas na atividade leiteira"],
  ["perfil", "ha_sucessao_familiar_na_atividade", "Há sucessão familiar na atividade?"],
  ["perfil", "possui_outra_atividade_na_propriedade", "Possui outra atividade na propriedade?"],
  ["perfil", "qualis_outras_atividades", "Quais outras atividades?"],
  ["perfil", "o_leite_e_a_principal_atividade_da_propriedade", "O leite é a principal atividade da propriedade?"],
  ["perfil", "quantos__representa_a_renda_do_leite_na_propriedade", "Participação do leite na renda da propriedade (%)"],
  ["perfil", "rateio", "Realiza rateio da produção entre membros da família?"],
  ["perfil", "gostaria_de_responder_ao_questionario", "Aceitou responder ao questionário?"],
  ["perfil", "justificativa_para_nao_aplicacao_do_diagnostico", "Justificativa para não aplicação do diagnóstico"],
  // Propriedade
  ["propriedade", "possui_energia_eletrica", "Possui energia elétrica?"],
  ["propriedade", "a_energia_eletrica_e_estavel_a_maior_parte_do_tempo", "A energia elétrica é estável a maior parte do tempo?"],
  ["propriedade", "possui_acesso_a_internet", "Possui acesso à internet?"],
  ["propriedade", "possui_numero_do_imovel_na_secretaria_da_receita_federal_nirf", "Possui número do imóvel na Receita Federal (NIRF)?"],
  ["propriedade", "entrevistador_condicoes_das_vias_de_acesso", "Condições das vias de acesso (entrevistador)"],
  ["propriedade", "entrevistador_condicoes_de_acesso_ao_tanque", "Condições de acesso ao tanque, nota de 1 a 5 (entrevistador)"],
  ["propriedade", "qual_a_fonte_de_captacao_de_agua_para_os_animais", "Fonte de captação de água para os animais"],
  ["propriedade", "entrevistador_tem_agua_disponivel_no_curral", "Há água disponível no curral? (entrevistador)"],
  ["propriedade", "entrevistador_o_ambiente_de_trabalho_e_limpo_e_organizado", "O ambiente de trabalho é limpo e organizado? (entrevistador)"],
  ["propriedade", "entrevistador_existem_pocas_de_lamabarro_proximo_a_cochos_e_bebedouros", "Há poças de lama/barro perto de cochos e bebedouros? (entrevistador)"],
  ["propriedade", "entrevistador_existem_pocas_de_lamabarro_na_entradasaida_do_curral_de_ordenha", "Há poças de lama/barro na entrada/saída do curral de ordenha? (entrevistador)"],
  ["propriedade", "entrevistador_de_modo_geral_as_instalacoes_da_propriedade_garantem_o_bem_estar_animal_sombra_alimento_disponibilidade_de_agua", "De modo geral, as instalações garantem o bem-estar animal (sombra, alimento e água)? (entrevistador)"],
  ["propriedade", "entrevistador_a_farmacia_fica_no_mesmo_local_do_tanque_de_expansao", "A farmácia fica no mesmo local do tanque de expansão? (entrevistador)"],
  // Rebanho
  ["rebanho", "hoje_ha_quantos_animais_no_total_do_rebanho", "Total de animais no rebanho"],
  ["rebanho", "hoje_ha_quantas_vacas_em_lactacao", "Vacas em lactação"],
  ["rebanho", "hoje_ha_quantas_vacas_secas", "Vacas secas"],
  ["rebanho", "producao_media_diaria", "Produção média diária (litros)"],
  ["rebanho", "faixa_media_de_producao_diaria_ao_longo_do_ano", "Faixa média de produção diária ao longo do ano (litros)"],
  ["rebanho", "qual_o_sistema_de_producao_leiteira", "Sistema de produção leiteira"],
  ["rebanho", "a_nutricao_do_rebanho_e_basicamente", "A nutrição do rebanho é basicamente"],
  ["rebanho", "usa_racao", "Uso de ração"],
  ["rebanho", "utiliza_silagem_ou_feno", "Utiliza silagem ou feno?"],
  ["rebanho", "utiliza_inseminacao_artificial", "Utiliza inseminação artificial?"],
  ["rebanho", "utiliza_protocolo_de_iatf", "Utiliza protocolo de IATF?"],
  ["rebanho", "realiza_diagnostico_de_gestacao", "Realiza diagnóstico de gestação?"],
  ["rebanho", "possui_algum_sistema_de_controle_zootecnico_software_planilha_ou_aplicativo", "Possui sistema de controle zootécnico (software, planilha ou aplicativo)?"],
  ["rebanho", "faz_controle_de_carrapato", "Faz controle de carrapato?"],
  ["rebanho", "ha_problemas_com_infestacao_de_carrapatos", "Há problemas com infestação de carrapatos?"],
  ["rebanho", "ja_houve_necessidade_de_aplicacao_de_defensivos__nas_pastagensforrageiras", "Já foi preciso aplicar defensivos nas pastagens/forrageiras?"],
  ["rebanho", "entrevistador_em_uma_escala_de__a__onde__e_muito_magro_e__e_muito_gordo_qual_a_media_aparente_do_rebanho", "Escore corporal médio aparente do rebanho, de 1 (muito magro) a 5 (muito gordo) (entrevistador)"],
  // Ordenha, tanque e qualidade
  ["ordenha", "ordenha_mecanica_ou_manual", "Ordenha mecânica ou manual?"],
  ["ordenha", "quantos_conjuntos", "Conjuntos de ordenha"],
  ["ordenha", "utiliza_pre_dipping_antes_da_ordenha", "Utiliza pré-dipping antes da ordenha?"],
  ["ordenha", "utiliza_solucao_pos_dipping_apos_a_ordenha", "Utiliza solução pós-dipping após a ordenha?"],
  ["ordenha", "utiliza_papel_toalha_descartavel", "Utiliza papel-toalha descartável?"],
  ["ordenha", "o_que_e_feito_com_leite_oriundo_de_vacas_em_tratamento_medicamentoso", "Destino do leite de vacas em tratamento medicamentoso"],
  ["ordenha", "possui_tanque_de_expansao_na_propriedade", "Possui tanque de expansão na propriedade?"],
  ["ordenha", "o_tanque_e_proprio_ou_foi_cedido_pelo_laticinio", "O tanque é próprio ou cedido pelo laticínio?"],
  ["ordenha", "qual_a_capacidade_do_tanque_de_expansao", "Capacidade do tanque de expansão (litros)"],
  ["ordenha", "existem_outros_produtores_que_entregam_leite_no_mesmo_tanque_de_expansao", "Outros produtores entregam leite no mesmo tanque?"],
  ["ordenha", "quantos_outros_produtores_entregam_no_mesmo_tanque_de_expansao", "Quantos outros produtores entregam no mesmo tanque?"],
  ["ordenha", "qual_o_tempo_gasto_entre_o_final_da_ordenha_e_a_entrega_do_leite_no_tanque_de_expansao", "Tempo entre o fim da ordenha e a entrega do leite no tanque"],
  ["ordenha", "o_laticinio_dispoe_de_profissional_especializado_em_manutencao_de_tanques_de_expansao_a_preco_de_custo_ja_solicitou_a_visita_deste_profissional", "O laticínio oferece profissional de manutenção de tanques a preço de custo? Já solicitou a visita?"],
  ["ordenha", "cpp_ultima_analise", `CPP da última análise (${PAE_CPP_UNIT})`],
  ["ordenha", "ccs_ultima_analise", "CCS da última análise"],
  ["ordenha", "qual_a_ultima_vez_em_que_houve_problemas_com_a_qualidade_do_leite_cpp_ccs_gordura_ou_proteina", "Última vez com problemas de qualidade do leite (CPP, CCS, gordura ou proteína)"],
  ["ordenha", "qual_a_ultima_vez_em_que_houve_problemas_com_residuos_de_medicamentos_no_leite", "Última vez com problemas de resíduos de medicamentos no leite"],
  // Insumos
  ["insumos", "principais_formas_de_aquisicao_de_insumos", "Principais formas de aquisição de insumos"],
  ["insumos", "existe_dificuldade_para_encontrar_produtos_especificos_no_mercado_local_ex_escovas_para_tanque_detergentes_cmt_pecas_para_manutencao_de_ordenha_dentre_outros", "Há dificuldade para encontrar produtos específicos no mercado local (escovas, detergentes, CMT, peças de ordenha)?"],
];
const CURATED = new Map(CURATED_LIST.map(([group, key, label], order) => [key, { group, label, order }]));

// Perguntas do checklist oficial: rotulo com a numeracao do Manual (ex.: "1.4 Registra coberturas?").
const OFFICIAL = new Map();
for (const fields of Object.values(OFFICIAL_FACTOR_FIELDS)) {
  for (const field of fields) {
    const base = baseKey(field.keys[0]);
    if (!OFFICIAL.has(base)) OFFICIAL.set(base, { label: field.label, order: questionOrder(field.questionId) });
  }
}

function questionOrder(questionId) {
  const [major, minor] = String(questionId).split(".").map(Number);
  return (major || 0) * 100 + (minor || 0);
}

export const officialBaseKeys = () => new Set(OFFICIAL.keys());

// ---- Rotulo gerado para perguntas fora do catalogo ------------------------
const WORD_FIXES = {
  nao: "não", sao: "são", ha: "há", ja: "já", apos: "após", pre: "pré", pos: "pós", agua: "água",
  analise: "análise", ultima: "última", ultimo: "último", tecnica: "técnica", tecnico: "técnico",
  periodo: "período", veterinario: "veterinário", veterinarios: "veterinários", sanitario: "sanitário",
  numero: "número", area: "área", especifica: "específica", especificos: "específicos", agricola: "agrícola",
  agricolas: "agrícolas", eletrica: "elétrica", familia: "família", pecuaria: "pecuária",
  calendario: "calendário", media: "média", medio: "médio", diaria: "diária", proprio: "próprio",
  propria: "própria", laticinio: "laticínio", saude: "saúde", tambem: "também", inicio: "início",
  quimico: "químico", quimicos: "químicos", zootecnico: "zootécnico", clinicas: "clínicas",
  reservatorio: "reservatório", reservatorios: "reservatórios", orgao: "órgão", mae: "mãe", mao: "mão",
};
const ACRONYMS = new Set(["iatf", "cmt", "cpp", "ccs", "epi", "epis", "nirf", "uf", "cpf", "rg", "car", "gta", "pqfl", "bpa"]);

function fixWord(word, index, total) {
  if (ACRONYMS.has(word)) return word.toUpperCase();
  if (WORD_FIXES[word]) return WORD_FIXES[word];
  if (word === "e" && (index === 0 || index === total - 1)) return "é";
  if (word === "e_mail" || word === "email") return "e-mail";
  return word
    .replace(/coes$/, "ções")
    .replace(/cao$/, "ção")
    .replace(/(.{3,})sao$/, "$1são")
    .replace(/encia$/, "ência")
    .replace(/ancia$/, "ância")
    .replace(/avel$/, "ável")
    .replace(/ivel$/, "ível");
}

export function humanizeKey(key) {
  const words = baseKey(key)
    .replace(/e_mail/g, "e-mail")
    .split("_")
    .filter(Boolean);
  if (!words.length) return String(key);
  const fixed = words.map((w, i) => fixWord(w.toLowerCase(), i, words.length));
  const text = fixed.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---- Formatacao de valores ------------------------------------------------
const numberFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/;

const isUrl = (v) => typeof v === "string" && /^https?:\/\//i.test(v);

const looksLikePoint = (v) =>
  v && typeof v === "object" && !Array.isArray(v) && Array.isArray(v.coordinates) && v.coordinates.length >= 2 &&
  (v.type === undefined || v.type === "Point");

// Texto exibido para uma resposta. null = resposta vazia (omitida do relatorio).
export function formatAnswer(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (typeof value === "number") return Number.isFinite(value) ? numberFormat.format(value) : null;

  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return null;
    const date = ISO_DATE_RE.exec(text);
    // A data do Coletum vem com fuso (-03:00): usa o dia literal, sem converter.
    if (date) return `${date[3]}/${date[2]}/${date[1]}`;
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  if (Array.isArray(value)) {
    const items = value.filter((v) => v !== null && v !== undefined && v !== "");
    if (!items.length) return null;
    if (items.every(isUrl)) return `${items.length} arquivo(s) anexado(s)`;
    const parts = items.map(formatAnswer).filter(Boolean);
    return parts.length ? parts.join(", ") : null;
  }

  if (looksLikePoint(value)) {
    const [lng, lat] = value.coordinates.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return `Lat ${lat.toFixed(5)} · Lng ${lng.toFixed(5)}`;
  }

  if (typeof value === "object") {
    const parts = Object.entries(value)
      .map(([k, v]) => {
        const text = formatAnswer(v);
        return text ? `${humanizeKey(k)}: ${text}` : null;
      })
      .filter(Boolean);
    return parts.length ? parts.join("; ") : null;
  }

  return String(value);
}

const maskedText = (value) => {
  const text = formatAnswer(typeof value === "number" ? String(value) : value);
  return text ? maskDocument(text) : null;
};

// ---- Montagem das secoes ----------------------------------------------------
// Retorna:
//   identification: [{ label, value }]   (vazio quando includeIdentification=false)
//   groups: [{ key, title, rows: [{ label, value }] }]
//   omittedEmpty: perguntas sem resposta (nao listadas)
export function buildAnswerSections(
  answer,
  { includeIdentification = true, skipOfficial = false, submittedBy = null } = {},
) {
  const identification = [];
  const buckets = new Map(ANSWER_GROUPS.map((g) => [g.key, []]));
  let omittedEmpty = 0;

  const pushIdentification = (base, label, value, order = IDENTIFICATION_ORDER.get(base) ?? 99, sub = 0) => {
    if (!includeIdentification || value === null) return;
    identification.push({ label, value, order: order * 100 + sub });
  };

  for (const [key, raw] of Object.entries(answer ?? {})) {
    if (key.startsWith("__")) continue;
    const base = baseKey(key);

    if (base === RATEIO_BASE) {
      const entries = raw && typeof raw === "object" ? Object.entries(raw) : [];
      const flag = entries.find(([k]) => baseKey(k) === "rateio");
      const flagText = flag ? formatAnswer(flag[1]) : null;
      if (flagText) buckets.get("perfil").push({ label: CURATED.get("rateio").label, value: flagText, order: CURATED.get("rateio").order });
      else omittedEmpty += 1;
      // Familiares: ordem estavel pelo id numerico da subchave.
      const members = entries
        .filter(([k]) => FAMILY_PARTS[baseKey(k)])
        .sort(([a], [b]) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")));
      members.forEach(([k, v], i) => {
        const part = baseKey(k);
        const text = MASKED_BASES.has(part) ? maskedText(v) : formatAnswer(v);
        pushIdentification(null, FAMILY_PARTS[part], text, 50, i);
      });
      continue;
    }

    if (IDENTIFICATION_LABEL.has(base)) {
      if (!includeIdentification) continue;
      if (base === "endereco" && raw && typeof raw === "object" && !Array.isArray(raw)) {
        Object.entries(raw)
          .sort(([a], [b]) => addressRank(a) - addressRank(b))
          .forEach(([k, v], i) => {
            const part = baseKey(k);
            pushIdentification(base, ADDRESS_PARTS[part] ?? humanizeKey(k), formatAnswer(v), undefined, i);
          });
        continue;
      }
      const text = MASKED_BASES.has(base) ? maskedText(raw) : formatAnswer(raw);
      if (text === null) continue;
      if (base === "apelido" && YES_NO_RE.test(text)) continue;
      // Campos repetidos (ex.: dois "apelido") com o mesmo valor aparecem uma vez.
      const label = IDENTIFICATION_LABEL.get(base);
      if (identification.some((row) => row.label === label && row.value === text)) continue;
      pushIdentification(base, label, text);
      continue;
    }

    const official = OFFICIAL.get(base);
    if (official && skipOfficial) continue;

    const value = formatAnswer(raw);
    if (value === null) {
      omittedEmpty += 1;
      continue;
    }

    const curated = CURATED.get(base);
    if (curated) {
      buckets.get(curated.group).push({ label: curated.label, value, order: curated.order });
    } else if (official) {
      buckets.get("checklist").push({ label: official.label, value, order: official.order });
    } else {
      buckets.get("outros").push({ label: humanizeKey(key), value, order: 10_000 });
    }
  }

  if (includeIdentification && submittedBy) {
    identification.push({ label: "Formulário aplicado por (usuário Coletum)", value: submittedBy, order: 99_00 });
  }

  const byOrder = (a, b) => a.order - b.order || a.label.localeCompare(b.label, "pt-BR");
  return {
    identification: identification.sort(byOrder).map(({ label, value }) => ({ label, value })),
    groups: ANSWER_GROUPS.map((g) => ({
      key: g.key,
      title: g.title,
      rows: buckets.get(g.key).sort(byOrder).map(({ label, value }) => ({ label, value })),
    })).filter((g) => g.rows.length > 0),
    omittedEmpty,
  };
}
