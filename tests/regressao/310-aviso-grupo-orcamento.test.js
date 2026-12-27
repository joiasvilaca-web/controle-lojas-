/* 27/12 (Felipe, REGRAS.md R-394): orçamento novo feito pelo cliente avisa o grupo da equipe e o link abre o pedido no app.
   Nenhum envio real: a Evolution é simulada. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const raiz = path.join(__dirname, '..', '..');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
function carregar(falha){
  const s = ler('reforma-api.ts');
  const ini = s.indexOf('function cfgAvisoGrupo'), fim = s.indexOf('/** Envia texto pelo WhatsApp');
  const js = s.slice(ini, fim).replace(/: any/g, '').replace(/globalThis as any/g, 'globalThis').replace(/new Promise\(\(_ok, ruim\)/, 'new Promise((_ok, ruim)');
  const envios = [];
  const ctx = { console: { error(){} }, LOJA_ENVIO: 'loja_ec', setTimeout: (f) => 0,
    lojaDe: () => ({ nome: 'Marechal Center' }),
    validarNovo: () => ({ tipo: 'fabricacao', lojaId: 'loja_ec', nome: 'Maria da Silva', tel: '32999990000' }),
    evolution: async (c, b) => { envios.push({ c, b }); if (falha) throw new Error('chip fora'); return {}; } };
  vm.createContext(ctx); vm.runInContext(js, ctx);
  return { ctx, envios };
}
const ligado = { avisoGrupo: { ligado: true, jid: '120363000000000000@g.us' } };
const pedido = { id: 'ref_abc12345xyz', codigo: 'APP7F' };

module.exports = { casos: [
  { nome: 'desligado (padrão) ou destino que não é grupo: nada é enviado', rodar: async ({ t }) => {
    for (const cfg of [{}, { avisoGrupo: { ligado: false, jid: ligado.avisoGrupo.jid } }, { avisoGrupo: { ligado: true, jid: '' } }, { avisoGrupo: { ligado: true, jid: '5532999990000' } }]) {
      const { ctx, envios } = carregar(); await ctx.avisarGrupo({}, cfg, {}, pedido); t.igual(envios.length, 0);
    }
  } },
  { nome: 'ligado: vai só ao grupo, pelo chip vilaca, sem telefone nem sobrenome, com o link do app', rodar: async ({ t }) => {
    const { ctx, envios } = carregar(); await ctx.avisarGrupo({}, ligado, {}, pedido);
    t.igual(envios.length, 1); t.igual(envios[0].c, '/message/sendText/vilaca'); t.igual(envios[0].b.number, ligado.avisoGrupo.jid);
    const x = envios[0].b.text;
    t.ok(/APP7F/.test(x) && /Fabricação · Ecommerce/.test(x) && /Cliente: Maria\n/.test(x), x);
    t.ok(!/Silva|99999|0000\b/.test(x.replace(/https\S+/, '')), 'sem sobrenome nem telefone');
    t.ok(x.includes('https://vilaca.app/gestao?orc=ref_abc12345xyz'));
  } },
  { nome: 'chip fora do ar não derruba o pedido', rodar: async ({ t }) => {
    const { ctx } = carregar(true); await ctx.avisarGrupo({}, ligado, {}, pedido); t.ok(true);
  } },
  { nome: 'só o pedido do cliente avisa; listar grupos é só da gestão; o app abre o link depois do login', rodar: async ({ t }) => {
    const api = ler('reforma-api.ts'), app = ler('index.html'), adm = ler('reforma-admin.html');
    t.igual((api.match(/avisarGrupo\(config, rcfg/g) || []).length, 1, 'uma única chamada (publicCriar)');
    t.ok(/op === "listarGrupos"[\s\S]{0,200}gestaoTotal\(user\)/.test(api));
    t.ok(/get\('orc'\)/.test(app) && /alvo:'reforma', registroId:id/.test(app) && /abrirOrcamentoDoLink\(\);/.test(app));
    t.ok(/id="mSmbot"/.test(adm) && /function abrirSmbot/.test(adm));
  } },
] };
