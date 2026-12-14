/* R-267 (12/12, Felipe): Vilaça On Line bloco 2 — peça Em estoque ou Produção (mín. 10 dias, só Vilaça). */
module.exports = { casos: [
{ nome: 'R-267: servidor exige mínimo de 10 dias, recusa Reforma e só mexe quando vem entrega', bug: 'peça sob encomenda com prazo menor que 10 dias ou da Reforma Joias', rodar: async ({ t, ler }) => {
  const a = ler('site-admin.ts');
  const b = a.slice(a.indexOf('// R-267'), a.indexOf('if (novo.slug) novo.slug = slugify'));
  t.ok(/"entrega", "prazoMinDias"/.test(a), 'campos entrega e prazoMinDias permitidos');
  t.ok(/body\.site && "entrega" in body\.site/.test(b), 'só mexe quando a tela manda o campo entrega');
  t.ok(/Math\.max\(10, /.test(b), 'prazo mínimo de 10 dias');
  t.ok(/includes\("loja_rj"\)/.test(b) && /Reforma Joias fica fora/.test(b), 'Reforma Joias recusada na produção');
  t.ok(/novo\.sobEncomenda = true/.test(b) && /atual\.entrega === "producao"\) \{ novo\.sobEncomenda = false/.test(b), 'site atual fica coerente ao ir e voltar');
} },
{ nome: 'R-267: tela de entrega só com a chave ligada e sem mudar o resto do cadastro', bug: 'seleção de entrega visível sem a chave', rodar: async ({ t, ler }) => {
  const h = ler('site.html');
  t.ok(/if\(ONLINE\.painel\) montarOnline\(p\)/.test(h), 'dentro da seção que só monta com painel ligado');
  t.ok(/name="eO_e" value="estoque"/.test(h) && /name="eO_e" value="producao"/.test(h) && /Em estoque \(pronta entrega\)/.test(h) && /Produção \(feita para você\)/.test(h), 'Em estoque / Produção');
  t.ok(/\$\('#eP_enc'\)\.checked = !!r\.site\.sobEncomenda/.test(h), 'formulário principal fica coerente depois de salvar a entrega');
} },
] };
