/* 08/12 (Felipe, REGRAS.md R-197): nota "Sim" sem número trava a vendedora da via; Vilacinha avisa só das pendências. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'Servidor devolve pendNota: nota Sim, com pagamento, sem número, de dia anterior, da vendedora da via', bug: 'nota sem número só mostrava popup e a vendedora seguia lançando', rodar: async ({ t }) => {
    const api = ler('pendencias-api.ts');
    t.ok(/pendNota/.test(api) && /payload->>emissaoNota", "sim"/.test(api) && /payload->>vendedoraId", fid/.test(api), 'busca notas Sim da vendedora da via');
    t.ok(/String\(p\.numeroNota \|\| ""\)\.trim\(\)/.test(api) && /String\(p\.data \|\| ""\)\.slice\(0, 10\) < hojeN/.test(api), 'só sem número e de dia anterior');
    t.ok(/Number\(x && x\.valor\) > 0/.test(api) && /jaNaLista\.has\(r\.id\)/.test(api), 'só com pagamento e sem duplicar a lista fixa');
    t.ok(/pendEncaixe: \[\], pendNota: \[\]/.test(api), 'diretoria/Fábrica não são travadas');
  } },
  { nome: 'Cliente soma a nota no bloqueio e mostra o card', bug: 'bloqueio ignorava a nota sem número', rodar: async ({ t }) => {
    const pc = ler('pendencias-correcao.js');
    t.ok(/\(st\.pendNota \|\| \[\]\)\.length/.test(pc) && /function cardNota/.test(pc), 'total e card');
    t.ok(/nota fiscal sem número/.test(pc) && /pendcorr:total/.test(pc), 'lista em podeLancar e evento do Vilacinha');
  } },
  { nome: 'Vilacinha avisa só das pendências (exceção da pausa), no máximo 1x por hora', bug: 'vendedora não era avisada das pendências', rodar: async ({ t }) => {
    const cp = ler('copiloto.js');
    t.ok(/var PAUSA_AVISOS = true;/.test(cp), 'demais avisos seguem suspensos (R-174)');
    t.ok(/function avisarPendencias/.test(cp) && /addEventListener\('pendcorr:total'/.test(cp) && /3600000/.test(cp), 'balão de pendências, 1x por hora');
  } },
] };
