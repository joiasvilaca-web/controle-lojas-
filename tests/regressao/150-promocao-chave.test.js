/* R-212 (10/12, Felipe): botão Ligar/Desligar geral da promoção nas Configurações. */
module.exports = { casos: [
  { nome: 'R-212: chave geral desliga a promoção para o cliente', bug: 'promoção não tinha como ser desligada de uma vez', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts'), a = ler('reforma-admin.html');
    t.ok(/pcg\.ligada === false\) return null/.test(f), 'promoAtiva respeita a chave geral');
    t.ok(/op === "admChave"/.test(f) && /ligada: !!b\.ligada/.test(f), 'op admChave grava ligada');
    t.ok(/pmApi\('admChave'/.test(a) && /id="cfChave"/.test(a), 'botão Ligar/Desligar nas Configurações');
  } },
] };
