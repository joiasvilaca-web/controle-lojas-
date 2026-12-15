/* R-211 (09/12, Felipe): promoção relâmpago (vilaca.app/promo) — 1 peça por vez, vende quem tem estoque e está habilitado, Ecommerce só envia, venda no PDV só com pagamento confirmado pela Vindi. */
module.exports = { casos: [
  { nome: 'R-211: função — Ecommerce nunca retirada, loja só vende testada, venda só com pagamento confirmado', bug: 'promoção vendendo sem pagamento ou retirando no Ecommerce', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts');
    t.ok(/retirada: id === LOJA_EC \? false/.test(f) && /lojaId === LOJA_EC \|\|/.test(f), 'Ecommerce sem retirada (config e reserva)');
    t.ok(/else if \(l\.vindiTestadoEm && await segredo\("vindi_api_key_" \+ id\)\) out\.push\(id\)/.test(f), 'só vende loja com Vindi gravada e testada');
    t.ok(/if \(querVender && gateway === "vindi" && !ant\.vindiTestadoEm\)/.test(f), 'não liga a venda sem testar a Vindi');
    t.ok(/comSaldo = lojas\.filter\(\(l\) => s\.porLoja\[l\] > 0\)/.test(f), 'loja sem saldo some da escolha');
    t.ok(/conf\.bill\.status === "paid"\) return json\(await confirmarPago/.test(f) && /"\/bills\/" \+ bill\.id/.test(f), 'webhook confere a fatura na Vindi antes de criar a venda');
    t.ok(/\.in\("status", \["reservado", "aguardando_pagamento", "expirado"\]\)/.test(f), 'confirmação idempotente (aviso repetido não cria 2 vendas)');
    t.ok(/Só a diretoria grava as chaves/.test(f), 'chaves só a diretoria');
    t.ok(/rpc\("promo_reservar"/.test(f), 'reserva com trava no banco');
  } },
  { nome: 'R-211: telas — página, card no /cliente, provador e adm no Serviço On Line', bug: 'promoção sem tela', rodar: async ({ t, ler }) => {
    const p = ler('promo.html'), l = ler('links.html'), pv = ler('provador.html'), a = ler('reforma-admin.html'), v = ler('vercel.json');
    t.ok(/op:'ver'|chamar\('ver'\)/.test(p) && /chamar\('reservar'/.test(p) && /chamar\('pagar'/.test(p) && /ESGOTADO/.test(p), 'página com ver/reservar/pagar e esgotado');
    t.ok(/\/provador\?promo=/.test(p), 'Experimentar abre o provador com a promoção');
    t.ok(/Promoção relâmpago/.test(l) && /promo-api/.test(l), 'card no /cliente');
    t.ok(/st\.promo \? '\/promo(cao)?'/.test(pv), 'provador volta para a promoção');
    t.ok(/id:'cadastrar', label:'Cadastrar'/.test(a) && /data-ps/.test(a) && /pmApi\('admConfig'/.test(a) && /admEtiqueta/.test(a), 'Promoção no adm do /cliente: Cadastrar, Pedidos, Métricas e Configurações (R-342)');
    t.ok(/"\/promo", "destination": "\/promo\.html"/.test(v), 'rota /promo');
  } },
] };
