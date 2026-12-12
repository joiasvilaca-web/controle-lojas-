/* R-276 (12/12, Felipe): o modelo conta_codigo tem texto sugerido na tela Modelos WhatsApp e o envio só usa modelo APROVADO. */

module.exports = { casos: [
{ nome: 'R-276: conta_codigo — sugestão pronta (1 variável, Utilidade) e código só por e-mail enquanto não aprovado', bug: 'modelo do código sem como pedir aprovação pelo app', rodar: async ({ t, ler }) => {
  const h = ler('modelos-whatsapp.html');
  const sug = (h.match(/"conta_codigo": "([^"]+)"/) || [])[1] || '';
  t.ok(/\{\{1\}\}/.test(sug) && !/\{\{2\}\}/.test(sug) && !/^\{\{/.test(sug) && !/\{\{1\}\}$/.test(sug), 'texto sugerido tem só {{1}}, no meio');
  t.ok(/conta_codigo:'UTILITY'/.test(h) && /conta_codigo:'Código de acesso/.test(h), 'categoria e nota cadastradas');
  const c = ler('online-conta.ts');
  t.ok(/eq\("chave", "conta_codigo"\)/.test(c) && /=== "APPROVED"/.test(c), 'WhatsApp só com o modelo aprovado');
} }
] };
