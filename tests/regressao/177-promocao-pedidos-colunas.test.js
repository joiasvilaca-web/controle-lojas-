/* R-241 (11/12, Felipe): pedidos da promoção em colunas por etapa, progresso verde e etapa que não duplica. */
module.exports = { casos: [
{ nome: 'R-241: colunas recolhidas, progresso, botão único e trava no servidor', bug: 'pedidos numa lista só; risco de enviar/postar duas vezes', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html'), api = ler('promo-api.ts');
  t.ok(/const PM_COLS = \[/.test(h) && /<details data-pmcol=/.test(h) && /Precisa de você/.test(h), 'colunas por etapa (recolhíveis) e barra "Precisa de você"');
  t.ok(/① Nota/.test(h) && /② Etiqueta/.test(h) && /③ Postado/.test(h) && /rgba\(26,127,55/.test(h), 'progresso Nota → Etiqueta → Postado com card verde');
  t.ok(/data-pmpost=/.test(h) && /data-pmsep=/.test(h) && /status:'enviado'/.test(h), 'botões da próxima etapa (Postei / Separada)');
  t.ok(/setInterval\(\(\)=>\{ try\{ if\(document\.hidden\)/.test(h) && /,\s*60000\)/.test(h), 'atualiza sozinho a cada 60 s');
  t.ok(/jaFeito: true/.test(api) && /a >= n/.test(api) && /Antes de postar, confira a nota e gere a etiqueta/.test(api), 'servidor: etapa só vale uma vez e nunca volta');
} },
] };
