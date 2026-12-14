/* R-343 (14/12, Felipe): "Etiqueta emitida" (pré-postagem) NÃO é postagem. */
module.exports = { casos: [
{ nome: 'R-343: rastreio ignora "Etiqueta emitida" ao decidir postado/e-mail', bug: '88 pedidos viraram "enviado" e 60 clientes receberam e-mail "postado" só por a etiqueta ter sido emitida', rodar: async ({ t, ler }) => {
  for (const f of ['promo-api.ts', 'online-api.ts', 'promo-devolucao.ts']) {
    const s = ler(f);
    t.ok(/etiqueta emitida\|pr\[ée\]-\?postagem\|aguardando postagem/.test(s) && /evReais\.length \? "(enviado|postada)"/.test(s), f + ': só evento real vira enviado/postada');
  }
  t.ok(/evReais\.length > 0 && \["pago"/.test(ler('promo-api.ts')) && /evReais\.length > 0 && \["pago"/.test(ler('online-api.ts')), 'e-mail "postado" só com evento real');
} },
] };
