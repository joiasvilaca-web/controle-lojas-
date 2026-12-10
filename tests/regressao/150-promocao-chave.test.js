/* R-212 (10/12, Felipe): botão Ligar/Desligar geral da promoção nas Configurações. */
module.exports = { casos: [
  { nome: 'R-212: chave geral desliga a promoção para o cliente', bug: 'promoção não tinha como ser desligada de uma vez', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts'), a = ler('reforma-admin.html');
    t.ok(/pcg\.ligada === false\) return null/.test(f), 'promoAtiva respeita a chave geral');
    t.ok(/op === "admChave"/.test(f) && /ligada: !!b\.ligada/.test(f), 'op admChave grava ligada');
    t.ok(/pmApi\('admChave'/.test(a) && /id="cfChave"/.test(a), 'botão Ligar/Desligar nas Configurações');
  } },
  { nome: 'R-212: gateway por loja (Vindi pronto, Yapay com Pix e cartão)', bug: 'venda ligada em gateway sem integração', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts'), a = ler('reforma-admin.html');
    t.ok(/l\.gateway === "yapay"\) \{ if \(l\.yapayTestadoEm && await segredo\("yapay_token_"/.test(f) && /clique em Testar Yapay/.test(f), 'loja Yapay só vende com token testado');
    t.ok(/transactions\/payment/.test(f) && /payment_method_id: "27"/.test(f) && /sid === 6/.test(f) && /yapayConsultar\(pc, p\.loja_id, tt\)/.test(f), 'Yapay: Pix 27, aprovada=6 e webhook confere na Yapay');
    t.ok(/yapay_token_loja_\[a-z0-9_\]\+/.test(f), 'token Yapay só diretoria (lista de chaves)');
    t.ok(/data-cg="\$\{l\.id\}"/.test(a), 'seletor de gateway na tela');
  } },
  { nome: 'R-212: Correios da Promoção usam as credenciais do Serviço On Line', bug: 'credenciais salvas no Serviço On Line não valiam na Promoção', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts');
    t.ok(/CORREIOS_REFORMA/.test(f) && /from\("reforma_config"\)\.select\("payload"\)\.eq\("id", "segredos"\)/.test(f) && /correiosCodigoAcesso/.test(f), 'segredo() cai nas credenciais da Reforma');
  } },
] };
