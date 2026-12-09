/* R-208: o inventário de O.S. reposiciona ordens de produção na contagem da Fábrica (status contado vale) e lista as não bipadas. */
module.exports = { casos: [
  { nome: 'inventario-vias: OP-xxx bipada na Fábrica muda o status pela producao-api; não bipadas no rescaldo', bug: '09/12: ordens de produção não entravam no inventário de vias', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    t.ok(/acharOP/.test(f) && /\^OP-\?\(\\d\{1,6\}\)\$/.test(f), 'acha OP-011, OP011 e OP-11');
    t.ok(/from\("ordens_producao"\)\.select\("id,payload"\)\.eq\("payload->>codigo"/.test(f), 'busca em ordens_producao');
    t.ok(/INV_PARA_OP[^=]*=\s*\{[^}]*oficina_pronto:\s*"liberado_fabrica"/.test(f), 'mapa status contado → status da ordem');
    const lei = f.split('const op = await acharOP(cod);')[1].split('const via = await acharVia(cod);')[0];
    t.ok(!/pedePeso|pesosFaltando|aplicarNaVia/.test(lei), 'leitura da OP não pede peso nem usa o aplicador de vias');
    t.ok(/distribuido[\s\S]*recusado/.test(lei) && /aguardando_lojas/.test(lei) && /duplicada/.test(lei) && /só se conta na Fábrica/.test(lei), 'avisa distribuída/recusada, sem liberação, loja e repetida');
    const sync = f.split('startsWith("op_")')[1].split('const { data: row } = await admin.from("ordens_servico")')[0];
    t.ok(/\/functions\/v1\/producao-api/.test(sync) && /op: "status"/.test(sync) && /status: alvoOp/.test(sync), 'sincronizar troca o status pela producao-api');
    t.ok(/Produção recusou/.test(sync), 'recusa da Produção vira "não aplicada" com motivo');
    t.ok(/localFisico/.test(sync) && /historico/.test(sync), 'grava local físico e histórico na ordem');
    const resc = f.split('async function calcularRescaldo')[1].split('async function lerUma')[0];
    t.ok(/ordens_producao/.test(resc) && /ORDEM DE PRODUÇÃO/.test(resc), 'rescaldo lista ordens de produção não bipadas');
  } },
] };
