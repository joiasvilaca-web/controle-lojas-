/* 22/12 (Felipe, REGRAS.md R-389): cada pendência só pode ser pulada UMA vez pela liberação de urgência.
   Na 2ª tentativa com a mesma via ainda aberta, continua BLOQUEADA até corrigir (mesmo com liberações do dia sobrando). */
const fs = require('fs'), path = require('path');
const PATY = { id: 'u1', nivel: 'vendedora', funcionarioId: 'func_p', nome: 'PATRICIA', senha: 'sess_x' };
const prep = (puladas) => {
  window.__c = [];
  PendCorr.API.chamar = async (user, b) => {
    __c.push(b.op);
    if (b.op === 'minhas') return { ok: true, vias: [{ e: { id: 'v1', via: 'MC1P', vendedora: 'PATY', vendedoraId: 'func_p', lojaId: 'loja_mc', cliente: 'ANA', status: 'em_producao', entregue: false, tipo: 'zerado', itens: [{ n: 'X', v: 0, q: 1, sc: '' }], valorTotal: 0 }, p: { id: 'v1', status: 'em_producao', itens: [{ produto: 'X', valorUnitario: 0, quantidade: 1 }], pagamentos: [] } }], pendOficina: [], urg: { restantes: 2, ativa: false, puladas } };
    if (b.op === 'urgencia') return { ok: true, restantes: 1 };
    if (b.op === 'consumir') return { ok: true };
    return { ok: false };
  };
};
module.exports = { casos: [
  { nome: 'Pendência já pulada uma vez: 2ª tentativa NÃO libera, mesmo com urgência sobrando', bug: 'vendedora pulava a mesma pendência todo dia sem corrigir', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    // 1ª vez: nunca pulada → oferece e libera
    await p.evaluate(prep, []);
    const a = await p.evaluate(async u => { const m = []; window.confirm = () => true; const r = await PendCorr.podeLancar(null, u, x => m.push(x), 'pedido'); return { r, m, ops: __c.slice() }; }, PATY);
    t.ok(a.r === true && a.ops.includes('urgencia'), '1ª vez: urgência libera o lançamento');
    // 2ª vez: via já pulada → bloqueada, sem pedir confirmação nem chamar a urgência
    await p.evaluate(prep, ['MC1P']);
    const b = await p.evaluate(async u => { const m = []; let conf = 0; window.confirm = () => { conf++; return true; }; const r = await PendCorr.podeLancar(null, u, x => m.push(x), 'pedido'); return { r, m, conf, ops: __c.slice() }; }, PATY);
    t.igual(b.r, false, '2ª vez com a mesma via aberta: continua bloqueada');
    t.igual(b.conf, 0, 'não oferece a urgência de novo');
    t.ok(!b.ops.includes('urgencia') && !b.ops.includes('consumir'), 'não chama a liberação no servidor');
    t.ok(b.m.some(x => /MC1P/.test(x) && /já foi pulada uma vez/.test(x) && /Corrija/.test(x)), 'mensagem diz qual via e que precisa corrigir');
    // botão da tela: também recusa
    await p.evaluate(u => PendCorr.verificar({ user: u, abrirVia: () => {} }, true, true), PATY); await p.waitForTimeout(400);
    const al = await p.evaluate(async () => { const m = []; window.alert = x => m.push(x); window.confirm = () => true; document.getElementById('pcUrg').click(); await new Promise(r => setTimeout(r, 300)); return { m, ops: __c.slice() }; });
    t.ok(al.m.some(x => /MC1P/.test(x) && /pulada uma vez/.test(x)), 'botão "Preciso lançar uma via" também recusa');
    t.ok(!al.ops.includes('urgencia'), 'e não gasta a urgência');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Servidor: urgência guarda as vias puladas, nega a repetida e a diretoria vê a tentativa', rodar: async ({ t }) => {
    const api = fs.readFileSync(path.join(__dirname, '..', '..', 'pendencias-api.ts'), 'utf8');
    t.ok(/puladas/.test(api) && /chaves/.test(api), 'guarda as vias puladas (chaves)');
    t.ok(/repetidas\.length/.test(api) && /negada: true/.test(api) && /bloqueada: true/.test(api), 'nega a via repetida e registra a tentativa');
    t.ok(/!y\.consumidaEm && !y\.negada/.test(api), 'tentativa negada não conta como liberação consumida');
    const js = fs.readFileSync(path.join(__dirname, '..', '..', 'pendencias-correcao.js'), 'utf8');
    t.ok(/TENTOU PULAR DE NOVO/.test(js), 'diretoria vê quem tentou pular de novo');
  } },
] };
