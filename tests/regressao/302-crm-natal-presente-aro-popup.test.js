/* R-387 (19/12) — pacote CRM: pop-up de cadastro incompleto, "É presente?", aro por anel/aliança, ficha presenteados[]/medidas. */
const fs = require('fs'), path = require('path'), vm = require('vm');
function carregar(gw){
  const els = {}; const doc = { head: { appendChild(){} }, body: { appendChild(){}, contains(){ return true; } }, getElementById(){ return null; }, createElement(){ return { set textContent(v){}, set innerHTML(v){}, appendChild(){}, remove(){}, querySelectorAll(){ return []; } }; }, activeElement: null };
  const win = { document: doc }; const ctx = vm.createContext({ window: win, document: doc, console, setTimeout(){}, setInterval(){ return 0; }, clearInterval(){}, fetch: () => Promise.reject() });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'crm-cliente.js'), 'utf8'), ctx); return win.CrmCliente ? { C: win.CrmCliente, win } : { C: ctx.window.CrmCliente, win };
}
module.exports = { casos: [
  { nome: 'Pop-up: lista só o que falta (5 mínimos) e respeita "não quer informar"', bug: 'cadastro incompleto não aparecia na escolha do cliente', rodar: async ({ t }) => {
    const { C } = carregar();
    t.ok(C.faltandoMinimo({ nome: 'ANA' }).join(',') === 'telefone,email,instagram,endereco,nascimento', 'só nome: falta tudo');
    t.ok(C.faltandoMinimo({ nome: 'A', telefone: '(32) 98888-7777', email: 'a@b.com', redesSociais: ['ana'], endereco: 'R', numero: '1', bairro: 'B', cidade: 'C', dataNascimento: '1990-01-01' }).length === 0, 'completo');
    t.ok(C.faltandoMinimo({ nome: 'A', telefone: '32988887777', emailRecusado: true, instagramRecusado: true, endereco: 'R', numero: '1', bairro: 'B', cidade: 'C', dataNascimento: '1990-01-01' }).length === 0, 'recusados não voltam');
    t.ok(C._telOk('(32) 3333-4444') === '' && C._telOk('(32) 98888-7777') === '32988887777', 'celular com DDD e 9 dígitos');
    t.ok(C._handle('@Ana.Silva') === 'ana.silva' && C._handle('a b') === '', 'instagram');
  } },
  { nome: 'Presente exige para quem; lembrar exige ocasião/data', bug: 'lembrete sem data não dispara', rodar: async ({ t }) => {
    const { C, win } = carregar();
    win.__crmPresente = { modo: 'presente', paraQuem: '', lembrar: false }; t.ok(C.validar() !== '', 'sem para quem');
    win.__crmPresente = { modo: 'presente', paraQuem: 'Esposa', ocasiao: 'aniversario', data: '', lembrar: true }; t.ok(C.validar() !== '', 'aniversário sem data');
    win.__crmPresente = { modo: 'presente', paraQuem: 'Esposa', ocasiao: 'natal', lembrar: true }; t.ok(C.validar() === '', 'natal não precisa de data');
    win.__crmPresente = { modo: 'propria' }; t.ok(C.validar() === '', 'própria cliente');
  } },
  { nome: 'Registrar: relê o cliente, mescla presenteados/medidas e não perde campos', bug: 'upsert troca o payload inteiro', rodar: async ({ t }) => {
    const { C, win } = carregar(); const chamadas = [];
    const gw = async (a) => { chamadas.push(a); if(a.op === 'selectOne') return { data: { payload: { id: 'c1', nome: 'ANA', credito: 50, presenteados: [{ id: 'p0', paraQuem: 'Esposa', nome: 'MARIA', aro: '14', datas: [], historicoAro: [] }] } } }; return {}; };
    win.__crmPresente = { modo: 'presente', paraQuem: 'Esposa', nome: 'Maria', ocasiao: 'natal', lembrar: true }; win.__crmMedidas = [{ aro: '16', quem: 'Esposa', nome: 'Maria' }];
    await C.registrar({ id: 'v1' }, { id: 'c1', nome: 'ANA' }, gw);
    const up = chamadas.find(c => c.op === 'upsert'); t.ok(!!up, 'gravou');
    const p = up.params.row.payload; t.ok(p.credito === 50, 'não perdeu crédito');
    t.ok(p.presenteados.length === 1 && p.presenteados[0].aro === '16' && p.presenteados[0].historicoAro[0].aro === '14', 'mesma pessoa; aro anterior no histórico');
    t.ok(p.presenteados[0].datas[0].lembrar === true && p.presenteados[0].datas[0].antecedenciaDias === 14, 'lembrar 14 dias');
    t.ok(p.medidas.esposa.aro === '16', 'medidas');
    const gwFalha = async () => { throw new Error('x'); }; win.__crmPresente = { modo: 'presente', paraQuem: 'Pai', lembrar: false };
    await C.registrar({ id: 'v2' }, { id: 'c1' }, gwFalha); t.ok(true, 'falha não derruba a venda');
  } },
  { nome: 'Telas ligadas ao módulo e CadastroIncompleto intacto', bug: 'gancho ausente', rodar: async ({ t, ler }) => {
    ['vendas.html', 'painel-ordens.html'].forEach(f => { const s = ler(f);
      t.ok(/<script src="crm-cliente\.js"><\/script>/.test(s), f + ' carrega o módulo'); t.ok(/CrmCliente\.aoEscolher\(c, gatewayCall\)/.test(s), f + ' gancho do cliente');
      t.ok(/CrmCliente\.montarBlocos/.test(s) && /CrmCliente\.validar\(\)/.test(s) && /CrmCliente\.registrar\(/.test(s) && /CrmCliente\.dados\(\)/.test(s), f + ' blocos/validar/registrar/dados');
      t.ok(/CadastroIncompleto\.avisar/.test(s), f + ' mantém o aviso pós-salvar'); });
    t.ok(!/CrmCliente\.aoEscolher/.test(ler('orcamentos.html')), 'orçamento fora do escopo');
  } },
  { nome: 'Pedido cortesia: liga a venda de origem e SUBSTITUI o aro na ficha', bug: 'ajuste de medida não atualizava a medida do cliente', rodar: async ({ t, ler }) => {
    const { C, win } = carregar(); const ch = [];
    const gw = async (a) => { ch.push(a); if(a.op === 'selectOne') return { data: { payload: { id: 'c1', nome: 'ANA', presenteados: [{ id: 'p0', paraQuem: 'Esposa', nome: 'MARIA', aro: '14', datas: [], historicoAro: [] }] } } }; return {}; };
    win.__crmCortesia = { ativo: true, vendaId: '', aro: '', quem: 'Esposa', nome: 'Maria' }; t.ok(C.validar() !== '', 'sem venda não salva');
    win.__crmCortesia.vendaId = 'v9'; t.ok(C.validar() !== '', 'sem aro não salva'); win.__crmCortesia.aro = '17'; win.__crmCortesia.via = 'MC10V'; t.ok(C.validar() === '', 'completo');
    const d = C.dados(); t.ok(d.cortesia.vendaId === 'v9' && d.medidasAro[0].aro === '17', 'dados trazem venda e aro');
    await C.registrar({ id: 'o1' }, { id: 'c1' }, gw); const p = ch.find(c => c.op === 'upsert').params.row.payload;
    t.ok(p.presenteados[0].aro === '17' && p.presenteados[0].historicoAro[0].aro === '14', 'aro 14 → 17, anterior no histórico');
    const po = ler('painel-ordens.html'); t.ok(/montarCortesia/.test(po) && /vendaOrigemId = _d\.cortesia\.vendaId/.test(po), 'Pedido liga a venda');
    t.ok(!/montarCortesia/.test(ler('vendas.html')), 'Venda não tem botão de cortesia');
  } },
  { nome: 'Lembrete automático: só Sim, 14 dias antes, dedupe, MARKETING OFF, sem envio real; público padrão feminino', bug: 'lembrete de presente', rodar: async ({ t, ler }) => {
    const f = ler('presente-lembrete.ts');
    t.ok(/d\.lembrar !== true\) continue/.test(f), 'só quem disse Sim');
    t.ok(/ANTECEDENCIA = 14/.test(f) && /prox !== alvo/.test(f), '14 dias antes');
    t.ok(/eq\("tipo", TIPO\)\.eq\("registro_id", reg\)/.test(f) && /tagOff\(\)/.test(f), 'dedupe e MARKETING OFF');
    t.ok(/x-cron-token/.test(f) && /if \(status !== "APPROVED"\)/.test(f), 'cron com token e só modelo APROVADO');
    t.ok(/slice\(-4\)/.test(f) && /simulacao: true/.test(f), 'status simula e mostra só os 4 últimos dígitos');
    t.ok(/registradoEm/.test(f) && /registradoEm/.test(ler('crm-cliente.js')), 'não lembra no mesmo ano da compra');
    t.ok(/api\/|presente-lembrete/.test(ler('presente.html')) && /op:'cartao'/.test(ler('presente.html')), 'cartão público');
    t.ok(/\(14\) /.test('(14) ') && /Padrão feminino|padrão: feminino/i.test(ler('index.html')) && /pe_genero/.test(ler('index.html')), 'campo Público da peça no produto, padrão feminino');
    t.ok(/NOME_MODELO = "presente_lembrete_v4"/.test(f) && /URL_BOTAO = "https:\/\/vilaca\.app"/.test(f), 'modelo v4 com botão fixo para vilaca.app');
    t.ok(!/Aro registrado|aro\)\}|paraQuem\.toLowerCase/.test(f.split('const valores')[1].split('\n')[0]) && /\[primeiroNome\(f\.p\.nome\) \|\| "cliente"\]/.test(f), 'mensagem só leva o primeiro nome (sem presenteado nem aro)');
    t.ok(!/novidades|promo|desconto|oferta de/i.test(f.match(/const CORPO = "[^"]*"/)[0]), 'texto sem oferta');
    t.ok(/categoria: categoriaReal/.test(f) && !/categoria: "UTILITY" \}\); \} catch/.test(f) && /categoria: ms\.categoria/.test(f), 'categoria real da Meta gravada (linha dos Modelos e registro de envios), não fixa em Utilidade');
    const { C } = carregar(); t.ok(typeof C.dados === 'function', 'módulo ok');
    t.ok(/\*\*\(13\) Lembrete de presente/.test(ler('AGENTS.md')), 'exceção registrada no AGENTS.md');
  } },
  { nome: 'Modelos WhatsApp: cada modelo é uma linha que abre (mensagem + card) com "quando sai"', bug: 'modelos aprovados ficavam espalhados', rodar: async ({ t, ler }) => {
    const m = ler('modelos-whatsapp.html');
    t.ok(/<details class="card mod-linha"/.test(m) && /<summary>/.test(m) && /cardZap\(m\)/.test(m), 'linha que abre com card');
    t.ok(/Quando sai:/.test(m) && /presente_lembrete:'Automático/.test(m) && /cashback_aviso:/.test(m) && /fiado_cobranca:/.test(m), 'descrição de quando cada linha dispara');
    t.ok(/data-enviar=/.test(m), 'botão Enviar para aprovação mantido');
  } },
] };
