/* 07/12 (Felipe, REGRAS.md R-187/R-188): cliente on-line no cadastro; Ciente só Correios/fabricação. */
module.exports = { casos: [
  { nome: 'R-188: resumoAvisos só pede Ciente em Correios/fabricação', bug: 'loja pedia Ciente', rodar: async ({ t, ler }) => {
    const v = ler('reforma-vinculo.ts');
    t.ok(/pedeCienteAgora/.test(v) && /modo\s*===\s*"correios"/.test(v), 'pedeCienteAgora');
    t.ok(/resumoAvisos/.test(v) && /chegada/.test(v), 'op resumoAvisos com chegada');
  } },
  { nome: 'R-188: front usa resumoAvisos e cliente é orientado a ir à loja', bug: 'texto/aviso antigo', rodar: async ({ t, ler }) => {
    t.ok(/resumoAvisos/.test(ler('reforma-admin.html')), 'admin');
    t.ok(/resumoAvisos/.test(ler('index.html')), 'index');
    t.ok(/cupom/i.test(ler('reforma.html')), 'reforma.html orienta cupom');
  } },
] };
