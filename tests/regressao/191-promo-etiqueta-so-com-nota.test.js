/* R-265 (11/12, Felipe): etiqueta dos Correios só com a nota fiscal anexada; com a nota, sai sozinha. */
module.exports = { casos: [
{ nome: 'R-265: sem nota anexada não gera etiqueta', bug: 'etiquetas saíam pelo botão sem a NF-e (só declaração de conteúdo)', rodar: async ({ t, ler }) => {
  const a = ler('promo-api.ts'), r = ler('reforma-admin.html');
  const f = a.slice(a.indexOf('async function gerarEtiqueta('), a.indexOf('function chaveNFeInfo('));
  const iChave = f.indexOf('if (!(p.pagamento || {}).chaveNFe) return { error:'), iCorreios = f.indexOf('prepostagem/v1/prepostagens'), iJa = f.indexOf('if (env.codigoRastreio) return { ok: true');
  t.ok(iChave > 0 && iJa > 0 && iJa < iChave && iChave < iCorreios, 'trava da nota vem antes de chamar os Correios (etiqueta já gerada continua valendo)');
  t.ok(/chaveNFe: String\(p\.pagamento\.chaveNFe\)/.test(f), 'a chave da NF-e vai para os Correios');
  t.ok(/etiquetaAutoApos: new Date\(Date\.now\(\) \+ 5 \* 60e3\)/.test(a) && /async function etiquetasAutomaticas\(/.test(a), 'automática 5 min depois do anexo');
  const e = a.slice(a.indexOf('if (op === "admEndereco")'), a.indexOf('if (op === "admRastrear")'));
  t.ok(/const rearmar = !!\(p\.pagamento \|\| \{\}\)\.chaveNFe/.test(e) && /etiquetaAutoTentativas: 0/.test(e), 'corrigir endereço rearma a etiqueta automática');
  t.ok(!/data-pmet="\$\{p\.id\}" type="button">Gerar etiqueta</.test(r) && /sai sozinha depois de anexar a nota fiscal/.test(r) && /Tentar etiqueta de novo/.test(r), 'painel sem o botão de gerar sem nota');
} },
] };
