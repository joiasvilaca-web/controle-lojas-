/* 25/12 (Felipe, REGRAS.md R-393): botão "Story da peça" no editor do produto do app.
   Preço e parcelas vêm prontos da loja on line; nada é calculado nem gravado. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const raiz = path.join(__dirname, '..', '..');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
function carregar(){ const ctx = { window: {}, console }; vm.createContext(ctx); vm.runInContext(ler('story-peca.js'), ctx, { filename: 'story-peca.js' }); return ctx.window.StoryPeca; }

module.exports = { casos: [
  { nome: 'preço e parcelas vêm da loja on line; fora da loja sai sem preço', rodar: async ({ t }) => {
    const S = carregar();
    // preço: usa o que a loja devolve, sem refazer conta
    const d = S.dadosPreco({ ligada: true, peca: { preco: 3432, precoDe: 4000, disponivel: true, parcela: { n: 10, valor: 411.84 } } });
    t.igual(JSON.stringify(S.textosPreco(d)), JSON.stringify({ de: 'R$ 4.000,00', avista: 'R$ 3.432,00 à vista', parcela: 'ou 10x de R$ 411,84' }), 'n e valor vêm da loja (nunca 12x fixo)');
    t.igual(S.textosPreco(S.dadosPreco({ peca: { preco: 30, disponivel: true, parcela: null } })).parcela, '');
    for (const r of [{ ligada: false }, {}, { peca: { preco: 500, disponivel: false } }, { peca: { preco: 0, disponivel: true } }]) {
      const x = S.dadosPreco(r); t.ok(x.aviso && /sem preço/.test(x.aviso), 'sem venda na loja = sem preço, com aviso'); t.igual(S.textosPreco(x), null);
    }
  } },
  { nome: 'selo e frase só quando o cadastro diz o material', rodar: async ({ t }) => {
    const S = carregar();
    // selo só quando o cadastro diz o material
    t.igual(S.materialSelo('ANEL SOLITÁRIO OURO 18K', 'Anéis'), 'ouro');
    t.igual(S.materialSelo('CORRENTE', 'Prata 925'), 'prata');
    t.igual(S.materialSelo('RELÓGIO DOURADO', 'Relógios'), 'relogio');
    t.igual(S.materialSelo('PULSEIRA', 'Pulseiras'), '');
    t.igual(S.materialSelo('ANEL PRATA COM DETALHE EM OURO', ''), '');
    t.igual(S.materialSelo('BRINCO FOLHEADO A OURO', ''), '');
    t.igual(S.fraseSugerida('ouro', 'ALIANÇA 5MM', ''), 'O par dos seus sonhos');
    t.igual(S.fraseSugerida('', 'ANEL', ''), '');
  } },
  { nome: 'foto: capa, primeira ou a da loja', rodar: async ({ t }) => {
    const S = carregar();
    // foto: capa, senão a primeira, senão a da loja
    t.igual(S.fotoDaPeca([{ url: 'a' }, { url: 'b', capa: true }], { foto: 'z' }), 'b');
    t.igual(S.fotoDaPeca([{ url: 'a' }], null), 'a');
    t.igual(S.fotoDaPeca([], { foto: 'z' }), 'z');
    t.igual(S.fotoDaPeca([], null), '');
  } },
  { nome: 'nome longo cabe em até 3 linhas', rodar: async ({ t }) => {
    const S = carregar();
    // nome longo nunca passa de 3 linhas nem da largura
    const medir = (t, f) => t.length * f * 0.5;
    for (const nome of ['ANEL', 'PINGENTE '.repeat(30), 'A'.repeat(200)]) {
      const r = S.ajustarTexto(medir, nome, 920, 3, 66, 44);
      t.ok(r.linhas.length >= 1 && r.linhas.length <= 3 && r.linhas.every(l => medir(l, r.tam) <= 920), 'cabe: ' + nome.slice(0, 20));
    }
  } },
  { nome: 'botão no editor do produto, sem gravar nem refazer preço', rodar: async ({ t }) => {
    const S = carregar();
    // ligação na tela e sem escrita no banco
    const tela = ler('produtos-app.html'), js = ler('story-peca.js');
    t.ok(tela.includes('<script src="story-peca.js"></script>') && tela.includes('id="bStory"') && tela.includes('StoryPeca.abrir('), 'botão no editor do produto');
    t.ok(js.includes("op:'peca'") && !/appSalvar|fotoAdd|\.upsert\(|\.update\(|\.insert\(/.test(js), 'só consulta a loja; não grava');
    t.ok(!/\*\s*1[.,]2\b|1560|2600/.test(js), 'não refaz preço nem usa tabela por grama');
  } },
  { nome: 'rodapé "Compre pelo vilaca.app", sem @ de rede social, e frase sem repetir o material', rodar: async ({ t }) => {
    const S = carregar(), js = ler('story-peca.js');
    t.ok(js.includes('Compre pelo vilaca.app') && !js.includes('@vilacajoias') && !js.includes('Peça pelo app'), 'rodapé novo');
    for (const s of ['ouro', 'prata']) t.ok(!/18k|925/.test(S.fraseSugerida(s, 'ANEL', '')), 'o material fica só no selo: ' + s);
  } },
] };
