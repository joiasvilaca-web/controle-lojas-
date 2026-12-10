/* 29/11 — LIVRO DE REGRAS (REGRAS.md) e regra única dos avisos (ordem do Felipe: regras estáveis, a última palavra vale).
 * Trava: o livro não pode citar teste/arquivo que não existe; avisos.html não pode voltar a ter cópia própria das regras. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const RAIZ = path.join(__dirname, '..', '..');
const { checar, tocadas } = require('../regras');
function core(){ const ctx = vm.createContext({ window:{}, Promise, Date, String, Number, Object, Array, Math, JSON }); vm.runInContext(fs.readFileSync(path.join(RAIZ, 'avisos-core.js'), 'utf8'), ctx); return ctx.window.AvisosCore; }
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
module.exports = { casos: [
  { nome: 'REGRAS.md: IDs únicos, testes e arquivos citados existem', bug: 'regras espalhadas e referências velhas', rodar: async ({ t }) => {
    const c = checar();
    t.ok(c.regras.length >= 50, 'livro lido: ' + c.regras.length + ' regras');
    t.ok(c.erros.length === 0, 'sem referência quebrada: ' + c.erros.join('; '));
    t.ok(tocadas(['avisos-core.js']).some(r => r.id === 'R-082'), 'porteiro acha a regra pelo arquivo');
  } },
  { nome: 'Avisos: uma regra só (AvisosCore.regras), usada pela Agenda e pelo PAINEL › Avisos', bug: 'avisos.html e avisos-core.js com cópias diferentes da mesma regra', rodar: async ({ t, ler }) => {
    const av = ler('avisos.html');
    ['regras.osVencida(', 'regras.pendenciaVisivel(', 'regras.orcAberto(', 'regras.orcVencido(', 'regras.orcParado(', 'regras.diaUltimaMudancaOrc'].forEach(f => t.ok(av.includes(f), 'avisos.html usa ' + f));
    t.ok(!/o\.status==='aguardando' && o\.data && o\.data < hoje/.test(av) && !/obsOficinaRecente/.test(av), 'sem cópia local das regras');
    const R = core().regras;
    // R-072: parado conta desde a última mudança de status
    t.ok(R.orcParado({ status:'pendente', data:iso(-20), statusAtualizadoEm:iso(-6) + 'T12:00:00' }), 'mudou há 6 dias = parado');
    t.ok(!R.orcParado({ status:'pendente', data:iso(-20), statusAtualizadoEm:iso(-2) + 'T12:00:00' }), 'criado há 20, mudou há 2 = não parado');
    t.ok(!R.orcParado({ status:'pendente', data:iso(-20), acoesLog:[{ em:iso(-1) + 'T10:00:00' }] }), 'envio do robô conta como mudança');
    // R-082
    const p = { status:'pendencia', observacoes:[{ origem:'oficina', ciente:true, criadoEm:1 }] };
    t.ok(!R.pendenciaVisivel(p, { nivel:'gerente' }) && R.pendenciaVisivel(p, { nivel:'oficina' }), 'ciente: some para a loja, Oficina vê');
    t.ok(!R.orcAberto({ status:'pendente', convertidoEm:1 }) && !R.orcAberto({ status:'aprovado' }), 'convertido/aprovado não é aberto');
  } },
] };
