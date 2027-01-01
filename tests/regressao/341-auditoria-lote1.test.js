/* 01/01/2027 (Felipe, REGRAS.md R-424): correções do Lote 1 da auditoria total. */
const vm = require('vm');
function carregar(ler, kv, vias){
  const ctx = { window:{}, console, Date, Set, Promise };
  vm.createContext(ctx);
  vm.runInContext(ler('caixa-regras.js'), ctx);
  const gw = async b=>{
    if(b.op==='kvGet') return { value: kv[b.params.key] || null };
    if(b.op==='selectAll') return { data: (vias[b.table]||[]).map(payload=>({ payload })) };
    return {};
  };
  return { CR: ctx.window.CaixaRegras, gw };
}
module.exports = { casos: [
  { nome: 'Caixa de ontem aberto continua travando depois de 62 dias do corte (fev/2027 em diante)', bug: 'a trava conferia só os 62 dias a partir de 01/12 e parava em 02/02/2027', rodar: async ({ t, ler }) => {
    const hoje = new Date('2027-03-10T10:00:00');
    const via = { lojaId:'loja_mc', status:'ativa', criadoEm: new Date('2027-03-09T15:00:00').getTime() };
    let c = carregar(ler, {}, { vendas_pdv:[via] }); c.CR._relogio(()=>hoje);
    t.ok(await c.CR.diaAnteriorAberto('loja_mc', c.gw) === '2027-03-09', 'ontem aberto trava em março/2027');
    c = carregar(ler, { 'caixa_fech:loja_mc:2027-03-09': { fechado:true } }, { vendas_pdv:[via] }); c.CR._relogio(()=>hoje);
    t.ok(await c.CR.diaAnteriorAberto('loja_mc', c.gw) === null, 'ontem fechado não trava');
    const antiga = { lojaId:'loja_mc', status:'ativa', criadoEm: new Date('2026-11-20T15:00:00').getTime() };
    c = carregar(ler, {}, { vendas_pdv:[antiga] }); c.CR._relogio(()=>new Date('2026-12-05T10:00:00'));
    t.ok(await c.CR.diaAnteriorAberto('loja_mc', c.gw) === null, 'dia antes do corte não conta');
  } },
  { nome: 'Venda não é cancelada duas vezes; pedido cancelado não volta a ficar ativo', bug: 'duplo clique gerava crédito em dobro; cancelado ia para pronto/entregue sem desfazer a devolução', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html');
    t.ok(/venda\.status === 'cancelada' \|\| __cancelandoVendas\.has\(venda\.id\)\) return;/.test(v), 'cancelamento confere se já está cancelada ou em curso');
    t.ok(/_bt\.dataset\.emCurso\) return;/.test(v), 'botão Cancelar venda aceita um clique só');
    const p = ler('painel-ordens.html');
    t.ok(/function podeMudarStatus\(de, para, ord\)\{\s*if\(de===para\) return true;\s*if\(de==='cancelado'\) return false;/.test(p), 'de CANCELADO não sai');
  } },
  { nome: 'Conciliação grava só o campo da conciliação, relendo a venda', bug: 'regravava a venda inteira com a cópia antiga e desfazia cancelamento', rodar: async ({ t, ler }) => {
    const c = ler('conciliacao.html');
    t.ok(/op:'selectOne', table:'vendas_pdv', params:\{ column:'id', value: venda\.id \}/.test(c), 'relê a venda');
    t.ok(/atual\.conciliacao = venda\.conciliacao;/.test(c) && !/params:\{ row:\{ id: venda\.id, payload: venda \} \}/.test(c), 'não grava a cópia da tela');
  } },
  { nome: 'Conta da cliente: a compra não troca o contato da conta; Reforma só com celular provado', bug: 'CPF alheio no checkout trocava o e-mail da conta; telefone digitado mostrava a Reforma de outra pessoa', rodar: async ({ t, ler }) => {
    const ck = ler('online-checkout.ts');
    t.ok(!/clientes_contas"\)\.upsert\(/.test(ck), 'checkout não faz upsert na conta');
    t.ok(/if \(liga\) await admin\.from\("site_pedidos"\)\.update\(\{ conta_id: contaId/.test(ck), 'pedido só entra na conta com e-mail que confere');
    t.ok(/telProvados\.has\(tel\)/.test(ler('online-conta.ts')), 'Reforma exige celular provado');
  } },
  { nome: 'Campanha pela API oficial respeita o horário e pode ser cancelada', bug: 'saía a qualquer hora e o Cancelar não alcançava a fila oficial', rodar: async ({ t, ler }) => {
    const a = ler('acompanhamento-auto.ts');
    t.ok(a.indexOf('fora_do_horario: true') < a.indexOf('status: "cloud_fila", atualizado_em'), 'a passagem para a fila oficial vem depois do teste de horário');
    t.ok(/qPend\.not\("tipo", "in", "\(campanha,aniversario\)"\)/.test(ler('disparo-cloud.ts')), 'fora do horário não envia campanha nem aniversário');
    t.ok(/\.in\("status", \["pendente", "cloud_fila"\]\)/.test(ler('marketing-disparo.ts')), 'Cancelar alcança a fila oficial');
  } },
] };
