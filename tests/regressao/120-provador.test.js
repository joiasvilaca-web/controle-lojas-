/* Provador de joias: foto do cliente nunca guardada, custo travado, página só fala com provador-api. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'rota /provador antes do cartão /:nome', rodar: async ({ t }) => {
    const rw = JSON.parse(ler('vercel.json')).rewrites || [];
    const i = rw.findIndex(r => r.source === '/provador' && r.destination === '/provador.html');
    const j = rw.findIndex(r => /^\/:nome/.test(r.source));
    t.ok(i >= 0 && i < j, '/provador vem antes de /:nome');
  } },
  { nome: 'provador-api não guarda a foto e tem trava de custo', bug: 'foto do cliente não pode ser gravada; IA paga precisa de limite', rodar: async ({ t }) => {
    const s = ler('provador-api.ts');
    t.ok(/ligado:\s*false/.test(s), 'começa desligado');
    t.ok(/limitePorIp/.test(s) && /tetoDia/.test(s), 'limite por IP e teto diário');
    t.ok(!/storage|upload|drive\.google|googleapis\.com\/upload/i.test(s), 'não envia foto para storage/Drive');
    t.ok(!/\.insert\(/.test(s), 'não grava linha com a foto');
    t.ok(!/console\.(log|error)\([^)]*(pessoa|base64)/.test(s), 'não loga a foto');
    t.ok(/GEMINI_API_KEY/.test(s) && !/AIza[0-9A-Za-z_-]{20,}/.test(s), 'chave só pelo ambiente');
    t.ok(/protocol !== "https:"/.test(s) && /HOSTS_IMAGEM/.test(s), 'link: só https e hosts permitidos (sem SSRF)');
  } },
  // 06/12 (R-182): Felipe fixou 5 provas por pessoa/dia e 50 por dia no total, e a pessoa vê quantas ainda tem.
  { nome: 'limites 5 por pessoa e 50 por dia, com aviso da cota', rodar: async ({ t }) => {
    const s = ler('provador-api.ts'), h = ler('provador.html');
    t.ok(/limitePorIp:\s*5/.test(s) && /tetoDia:\s*50/.test(s), 'padrão 5 e 50');
    t.ok(/restantes:\s*Math\.max\(0, lim/.test(s), 'config devolve restantes do aparelho');
    t.ok(/id="cota"/.test(h) && /provas hoje/.test(h), 'página mostra "X de 5 provas hoje"');
  } },
  // 06/12: Felipe pediu o ícone do provador com cantos arredondados.
  { nome: 'ícone do topo com cantos arredondados', rodar: async ({ t }) => {
    t.ok(/\.topo img\{[^}]*border-radius:\s*22%/.test(ler('provador.html')), 'ícone arredondado');
  } },
  { nome: 'página pública só fala com provador-api', rodar: async ({ t }) => {
    const s = ler('provador.html');
    t.ok(s.includes('/functions/v1/provador-api'), 'usa provador-api');
    t.ok(!/db-gateway|gestao_config|localStorage|sessionStorage|generativelanguage|AIza/.test(s), 'sem área interna nem chave de IA');
    t.ok(!/id="aceite"/.test(s), '07/12: sem pedido de autorização para usar a foto (Felipe não quer)');
    t.ok(/'detectar'/.test(s) && /escolherJoia/.test(s), 'foto com várias joias: a pessoa escolhe uma');
  } },
] };
