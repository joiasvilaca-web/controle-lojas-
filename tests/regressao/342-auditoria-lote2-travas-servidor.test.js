/* 01/01/2027 (Felipe, REGRAS.md R-425): Lote 2 da auditoria — travas que só existiam na tela passam a valer no servidor. */
const vm = require('vm');
module.exports = { casos: [
  { nome: 'Gateway: movimentos de estoque só leitura; produto só com Cadastro; RH e metas protegidos', bug: 'qualquer login alterava estoque, preço, a própria ficha de RH e as metas chamando o servidor direto', rodar: async ({ t, ler }) => {
    const g = ler('db-gateway.ts');
    const i = g.indexOf('function escritaBarrada('), j = g.indexOf('function ehGestao(', i);
    t.ok(i > 0 && j > i, 'função escritaBarrada existe');
    const ctx = { out: null }; vm.createContext(ctx);
    const corpo = g.slice(i, j).replace(/: string\b|: any\b/g, '');
    vm.runInContext('function ehGestao(u){ return u && (u.nivel==="diretoria"||u.nivel==="gerente"); }\nfunction moduloAtivoParaUsuario(u,m){ return !!(u.permissoes && u.permissoes[m] && u.permissoes[m].ativo); }\n' + corpo + '\nout = escritaBarrada;', ctx);
    const f = ctx.out, vend = { nivel:'vendedora' }, vendCad = { nivel:'vendedora', permissoes:{ config:{ ativo:true } } }, ger = { nivel:'gerente' };
    t.ok(f('estoque_movimentos', ger, 'upsert') && f('estoque_movimentos', { nivel:'diretoria' }, 'delete'), 'movimentos de estoque: ninguém grava nem apaga');
    t.ok(f('produtos_estoque', vend, 'upsert') && !f('produtos_estoque', vendCad, 'upsert') && !f('produtos_estoque', ger, 'delete'), 'produto: só gestão ou quem tem Cadastro');
    t.ok(f('dp_registros', vend, 'upsert') && f('dp_registros', vend, 'delete') && !f('dp_registros', ger, 'upsert'), 'registro de RH: só gestão');
    t.ok(!f('dp_funcionarios', vend, 'upsert') && f('dp_funcionarios', vend, 'delete'), 'ficha: a própria pessoa edita, mas não exclui');
    t.ok(!f('vendas_pdv', vend, 'upsert') && !f('clientes_cadastro', vend, 'upsert') && !f('ordens_servico', vend, 'delete'), 'demais tabelas seguem como eram');
    t.ok((g.match(/escritaBarrada\(table, user, "(upsert|delete)"\)/g) || []).length === 3, 'conferido no upsert, no delete e no deleteMany');
    t.ok(/for \(const c of DP_CAMPOS_SO_GESTAO\) \{ if \(exDp\.payload\[c\]===undefined\) delete row\.payload\[c\]; else row\.payload\[c\]=exDp\.payload\[c\]; \}/.test(g) && /DP_CAMPOS_SO_GESTAO=\["salario","cargo","status"/.test(g), 'salário, cargo e situação vêm do banco');
    t.ok(/key==="metasMensais" && user\.nivel!=="diretoria"/.test(g), 'metas só a diretoria');
    t.ok(/if \(op==="kvSet" && kvBarrada\(table, params&&params\.key\)\) return json\(/.test(g) && /KV_SO_SERVIDOR\.includes\(String\(chave\)\)/.test(g) && /KV_SO_SERVIDOR=\["pendencias_urgencias","pendencias_correcao_r171","producao_config"\]/.test(g), 'chaves de controle só pelo servidor');
    t.ok(/estavaFechado && novo && novo\.fechado===true\) return json\(\{ok:true,jaFechado:true\}\)/.test(g), 'caixa fechado não é regravado fora da gestão');
  } },
  { nome: 'Estoque: devolver só a peça do pedido, na loja dele, até o que saiu', bug: 'devolver aceitava qualquer produto, loja e quantidade, e podia repetir', rodar: async ({ t, ler }) => {
    const e = ler('estoque-api.ts');
    t.ok(/String\(x\.produto_id\) === produtoId && String\(x\.loja_id\) === lojaId/.test(e), 'confere produto e loja da reserva baixada');
    t.ok(/qtd > somaQ\(doItem\) - semReserva/.test(e), 'limita ao que saiu menos o que já voltou');
    t.ok(e.indexOf('qtd > somaQ(doItem) - semReserva') < e.indexOf('.update({ status: "liberada", updated_at: agoraIso(), observacao: "estornada (pedido cancelado)"'), 'a conferência vem antes de mexer na reserva');
  } },
] };
