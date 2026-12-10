/* R-208 (09/12) mantido em R-209: o inventário de O.S. reposiciona ordens de produção (OP-xxx) no bip da Fábrica, pela producao-api. */
module.exports = { casos: [
  { nome: 'inventario-vias: OP-xxx bipada na Fábrica muda o status pela producao-api; recusa vira problema', bug: '09/12: ordens de produção não entravam no inventário de vias', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    t.ok(/acharOP/.test(f) && /\^OP-\?\(\\d\{1,6\}\)\$/.test(f), 'acha OP-011, OP011 e OP-11');
    t.ok(/from\("ordens_producao"\)\.select\("id,payload"\)\.eq\("payload->>codigo"/.test(f), 'busca em ordens_producao');
    t.ok(/INV_PARA_OP[^=]*=\s*\{[^}]*oficina_pronto:\s*"liberado_fabrica"/.test(f), 'mapa status contado → status da ordem');
    const lei = f.split('const op = await acharOP(cod);')[1].split('const via = await acharVia(cod);')[0];
    t.ok(/trocarStatusOP\(op\.id, alvo/.test(lei) && /producao_recusou/.test(lei), 'troca na hora e a recusa da Produção vira problema');
    t.ok(/só se conta na Fábrica/.test(lei) && /repetida/.test(lei), 'ordem bipada em loja e repetida tratadas');
    t.ok(/functions\/v1\/producao-api/.test(f) && /op: "status"/.test(f), 'a troca passa pela producao-api');
    t.ok(/localFisico/.test(lei) && /historico/.test(lei), 'grava local físico e histórico na ordem');
    const ab = f.split('async function listarAbertas')[1].split('/** via_id → local')[0];
    t.ok(/ordens_producao/.test(ab) && /ORDEM DE PRODUÇÃO/.test(ab), 'ordens em aberto entram na lista das não bipadas da Fábrica');
  } },
] };
