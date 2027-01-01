/* R-420 (01/01/2027, Felipe): Serviço On Line e Loja On Line usam as vagas da agenda normal. Roda o código de verdade da reforma-api com um banco falso. */
const { stripTypeScriptTypes } = require('module');
const TIPOS = [{ id: 'fs', nome: 'FABRICACAO SEM CRAVACAO', grupoId: 'gf', maxPorDia: 2, prazoMinimoDias: 15 }, { id: 'ss', nome: 'SERVIÇO SEM CRAVACAO', grupoId: 'gs', maxPorDia: 3, prazoMinimoDias: 7 }, { id: 'sc', nome: 'SERVIÇO COM CRAVACAO', grupoId: 'gs', maxPorDia: 3, prazoMinimoDias: 12 }, { id: 'st_ecommerce', nome: 'E-COMMERCE', grupoId: 'gf', maxPorDia: 1, prazoMinimoDias: 10, soOnline: true }];
const carregar = (ler, hoje, vias) => {
  const s = ler('reforma-api.ts'), a = s.indexOf('const OCUPA_VAGA'), b = s.indexOf('/* R-285: cancelar', a);
  const js = stripTypeScriptTypes(s.slice(a, b)) + '\nreturn { sugerirData, vagaNoDia, tiposOrdem, diaFechado };';
  const admin = { from: () => { let d, st; const q = { select: () => q, eq: (_, v) => { d = v; return q; }, in: (_, v) => { st = v; return Promise.resolve({ data: vias.filter(o => o.data === d && st.includes(o.status)) }); } }; return q; } };
  const addDias = (iso, n) => { const x = new Date(iso + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  return new Function('admin', 'addDias', 'hojeBR', js)(admin, addDias, () => hoje);
};
module.exports = { casos: [
  { nome: 'Serviço On Line: mesma conta de vagas da agenda', bug: 'contava só as vias do mesmo tipo em APROVADO, sem grupo, domingo nem feriado', rodar: async ({ t, ler }) => {
    const cfg = { tiposServico: TIPOS, serviceTypes: [{ id: 'ss', nome: 'SERVIÇO' }] }, hoje = '2027-01-04';   // segunda; +7 = 11/01
    const sug = async (vias, id = 'ss', prazo = 0, q = 1, h = hoje) => (await carregar(ler, h, vias).sugerirData(cfg, id, prazo, q)).data;
    const v = (o) => ({ data: '2027-01-11', status: 'aguardando', ...o });
    t.igual(await sug([]), '2027-01-11', 'prazo do tipo cadastrado, não da lista antiga');
    t.igual(await sug([v({ serviceTypeId: 'sc', vagas: '3', status: 'em_producao' })]), '2027-01-12', 'soma o grupo e vias já na Fábrica');
    t.igual(await sug([v({ serviceTypeId: 'fs', vagas: '1', vagasTipo: { fs: 1, ss: 3 } })]), '2027-01-12', 'serviços que vão junto com a fabricação lotam o dia');
    t.igual(await sug([v({ serviceTypeId: 'fs', vagas: '1', vagasTipo: { fs: 1, ss: 2 } })]), '2027-01-11', 'sobrou 1 vaga: aceita');
    t.igual(await sug([v({ serviceTypeId: 'fs', vagas: '1', vagasTipo: { fs: 1, ss: 2 } })], 'ss', 0, 2), '2027-01-12', '2 peças precisam de 2 vagas');
    t.igual(await sug([v({ serviceTypeId: 'ss', vagas: '3', status: 'pronto' })]), '2027-01-11', 'via pronta não ocupa');
    t.igual(await sug([], 'ss', 13), '2027-01-18', 'prazo do orçamento maior vale; domingo pula');
    t.igual(await sug([], 'ss', 7, 1, '2027-04-14'), '2027-04-22', 'feriado pula');
    t.ok(!carregar(ler, hoje, []).tiposOrdem(cfg).some(x => x.soOnline), 'E-commerce não aparece no Serviço On Line');
    const s = ler('reforma-api.ts'); t.ok(/vagas: aprov\.length/.test(s) && /Sem vaga na agenda da Fábrica/.test(s), 'via ocupa 1 vaga por peça e dia cheio é recusado');
  } },
  { nome: 'Loja On Line: conta vagasTipo e divide as vagas da fabricação', bug: 'não enxergava serviços junto de fabricação; grupo escolhido ao acaso', rodar: async ({ t, ler }) => {
    const q = ler('docs/agenda-vagas-unificada.sql'), c = ler('online-checkout.ts');
    t.ok((q.match(/sum\(agenda_vagas_via\(payload, /g) || []).length === 2 && /pg_advisory_xact_lock/.test(q) && /revoke all on function public\.agenda_vagas_via/.test(q) && /revoke all on function public\.online_criar_via_fabrica/.test(q), 'mesma conta no banco, com trava e fechada');
    t.ok(/FABRICA\/i/.test(c) && /p_grupo: grupoFab/.test(c), 'grupo da fabricação');
  } },
] };
