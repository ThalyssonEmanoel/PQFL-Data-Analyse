import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { BPA_CATEGORIES, OFFICIAL_FACTOR_FIELDS } from "../src/services/Categorize/constants.js";

// npm run docs:campos — regenera docs/funcionalidades/campos-oficiais-checklist.md
// a partir de OFFICIAL_FACTOR_FIELDS (fonte da verdade do calculo).

const OUTPUT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../docs/funcionalidades/campos-oficiais-checklist.md"
);

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV"];
const esc = (s) => String(s).replace(/\|/g, "\\|");
const all = Object.values(OFFICIAL_FACTOR_FIELDS).flat();
const total = all.length;
const weightOf = (key) => (((OFFICIAL_FACTOR_FIELDS[key] ?? []).length / total) * 100).toFixed(2);

let md = `# Referência — campos oficiais do checklist usados no cálculo

> Arquivo **gerado a partir do código** (\`back-end/src/services/Categorize/constants.js\` → \`OFFICIAL_FACTOR_FIELDS\`).
> Não edite à mão: rode \`npm run docs:campos\` dentro de \`back-end/\` depois de mudar o mapeamento.

São **${total} perguntas** do checklist oficial (Manual PQFL / MAPA, IN 76 e 77) que têm um campo Sim/Não no formulário Coletum **26738 — "PQFL - LACMON"**. Cada pergunta vale o mesmo dentro da sua categoria. Veja como elas viram pontuação em [calculo-pontuacao-bpa.md](calculo-pontuacao-bpa.md).

- **Nº**: numeração da pergunta no checklist.
- **Impr.**: item marcado como *Imprescindível* no Manual MAPA. Se algum item imprescindível aplicável estiver não conforme, o produtor não pode ficar no G1 (cai para G2) e a categoria entra no PBPA.
- Respostas vazias ou \"não se aplica\" saem do denominador da categoria; categorias sem nenhum item aplicável têm o peso redistribuído.
- **Campo no Coletum**: primeira chave procurada no formulário (existe também um alias curto como alternativa).

## Resumo por categoria

| # | Categoria | Perguntas | Imprescindíveis | Peso efetivo |
|---|---|---:|---:|---:|
`;

BPA_CATEGORIES.forEach((c, i) => {
  const fields = OFFICIAL_FACTOR_FIELDS[c.key] ?? [];
  md += `| ${ROMAN[i]} | ${esc(c.label)} | ${fields.length} | ${fields.filter((f) => f.imprescindivel).length} | ${weightOf(c.key)} |\n`;
});
md += `| | **Total** | **${total}** | **${all.filter((f) => f.imprescindivel).length}** | **100** |\n`;

BPA_CATEGORIES.forEach((c, i) => {
  const fields = OFFICIAL_FACTOR_FIELDS[c.key] ?? [];
  md += `\n## ${ROMAN[i]}. ${c.label}\n\nChave interna: \`${c.key}\` · ${fields.length} pergunta(s) · peso ${weightOf(c.key)}\n\n`;
  md += "| Nº | Pergunta | Impr. | Campo no Coletum |\n|---|---|:---:|---|\n";
  for (const f of fields) {
    const label = esc(f.label.replace(/^\d+(\.\d+)*\s*/, ""));
    md += `| ${f.questionId ?? "—"} | ${label} | ${f.imprescindivel ? "Sim" : ""} | \`${esc(f.keys[0])}\` |\n`;
  }
});

md += `
## Perguntas do checklist que ficam de fora

O checklist completo tem 86 perguntas. **24 não entram no cálculo**: 19 não têm campo no formulário do Coletum e 5 têm campo, mas a resposta não é Sim/Não. A lista está em [back-end/docs/Anotações-5.md](../../back-end/docs/Anotações-5.md), na seção "Campos que NÃO existem no Coletum".
`;

writeFileSync(OUTPUT, md);
console.log(`Gerado: ${OUTPUT} (${total} campos)`);
