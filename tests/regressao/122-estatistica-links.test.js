/* R-184 (06/12/2026): estatística INTERNA dos links (vilaca.app/cliente e cartões): cliques, aparelhos únicos, por botão/aba,
 * origem, aparelho, hora; só Diretoria/Gerente vê; o cliente nunca recebe estatística; aparelho é código anônimo (sem IP). */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'servidor: registra evento anônimo e a op estatisticas exige Diretoria/Gerente', rodar: async ({ t }) => {
    const s = ler('cartao-publico.ts');
    t.ok(/links_eventos/.test(s), 'grava em links_eventos');
    t.ok(/codigoAparelho/.test(s) && /SHA-256/.test(s), 'aparelho = código anônimo (hash)');
    const reg = s.split('async function registrarEvento')[1].split('\n}\n')[0];
    t.ok(!/\bip\s*:/.test(reg.split('.insert(')[1] || ''), 'o IP não é gravado na tabela');
    const est = s.split('op === "estatisticas"')[1];
    t.ok(/sessaoOk\(u, body\.senha\)/.test(est), 'valida a sessão do app');
    t.ok(/\["diretoria", "gerente"\]\.includes/.test(est), 'só Diretoria e Gerente');
    t.ok(/\.range\(ini, ini \+ 999\)/.test(est), 'leitura paginada (R-904)');
    ['porBotao', 'porAba', 'porDia', 'porOrigem', 'porAparelho', 'porHora', 'porDiaSemana', 'cartoes', 'voltaram', 'orcamentosPedidos'].forEach(k => t.ok(est.includes(k), 'devolve ' + k));
  } },
  { nome: 'páginas públicas só enviam visita/clique e nunca recebem estatística', rodar: async ({ t }) => {
    const l = ler('links.html'), c = ler('cartao.html');
    t.ok(/chamar\('visita'/.test(l) && /chamar\('visita'/.test(c), 'registram visita');
    t.ok(!/estatisticas|links_eventos/.test(l + c), 'páginas do cliente não conhecem a estatística');
    t.ok(/data-chave="acompanhar-meu-pedido"/.test(l) && /data-chave="abrir-reforma-joias"/.test(l), 'botões fixos têm chave');
  } },
  { nome: 'tela interna: aba no Serviço On Line (não no Marketing), só Diretoria/Gerente, chamando cartao-publico', rodar: async ({ t }) => {
    const m = ler('reforma-admin.html');
    t.ok(!/tab-links|estatisticas/.test(ler('marketing.html')), 'não fica no Marketing');
    t.ok(/id="tab-links"/.test(m) && /Links \(estatística\)/.test(m), 'tela existe');   // R-342: vive em Painel › Métricas
    t.ok(/class="[^"]*hide" id="painelMetricas"/.test(m) && /INIT\.gestao\) bm\.classList\.remove\('hide'\)/.test(m), 'botão Métricas (Links) só aparece para quem tem gestão (Diretoria/Gerente) — R-342');
    t.ok(/op:'estatisticas'/.test(m) && /functions\/v1\/cartao-publico/.test(m), 'usa a op interna');
    ['visitas à página', 'aparelhos únicos', 'cliques no total', 'Cada botão', 'De onde vieram', 'Hora do dia'].forEach(k => t.ok(m.includes(k), 'mostra ' + k));
  } },
] };
