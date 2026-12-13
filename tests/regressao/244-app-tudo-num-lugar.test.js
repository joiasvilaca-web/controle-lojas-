module.exports = { casos: [
 { nome: 'R-333: Produtos do App com tudo junto (venda/promo, valor, apelido, Ecommerce, variações, fotos, capa, Experimentar tratado, enquadrar, arquivar)', bug: 'Felipe não achou fotos/capa/régua/arquivar e o Experimentar ficava sem recorte', rodar: async ({ t, ler }) => {
   const api = ler('app-produtos-api.ts'), h = ler('produtos-app.html'), ix = ler('index.html'), st = ler('site.html');
   t.ok(/op === "lista"/.test(api) && /op === "appSalvar"/.test(api) && /AJUSTE_INVENTARIO/.test(api), 'servidor: lista e salvar tudo');
   t.ok(/foto do Experimentar é recortada, fundo branco e tratada/i.test(api) && /tratarFoto\(original, pad\)/.test(api), 'Experimentar recortado e tratado');
   t.ok(/a primeira foto já vira capa/.test(api), 'primeira foto vira capa');
   t.ok(/data-aba=/.test(h) && /Arquivados/.test(h) && /data-arq=/.test(h) && /data-noar=/.test(h), 'abas e botões em cada produto');
   t.ok(/data-modo="venda"/.test(h) && /data-modo="promocao"/.test(h) && /id="aQtd"/.test(h) && /id="aNome"/.test(h) && /aVarAdd/.test(h), 'venda/promo, qtd, apelido, variações');
   t.ok(/function compor\(/.test(h) && /id="edZoom"/.test(h) && /edCentro/.test(h), 'enquadrar (zoom e posição)');
   t.ok(/data-capa=/.test(h) && /data-reg=/.test(h) && /data-uexp=/.test(h), 'capa, régua e Experimentar por foto');
   t.ok(/appprodEmbed/.test(h) && /function abrirAppEmbutido/.test(ix) && /pe_appTudo/.test(ix) && /data-aedit=/.test(st), 'abre do Cadastro e do On Line');
   t.ok(!/btn-ok/.test(st), 'On Line sem botão sem estilo');
   t.ok(/"Accept-Language": "pt-BR"/.test(ler('promo-api.ts')), 'rastreio dos Correios com idioma');
 } },
] };
