/* R-208: o inventário de O.S. também confere ordens de produção (só confere: não muda status nem pede peso). */
module.exports = { casos: [
  { nome: 'inventario-vias: bip de OP-xxx, só conferência, e rescaldo com ordens não bipadas', bug: '09/12: ordens de produção não entravam no inventário de vias', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    t.ok(/acharOP/.test(f) && /\^OP-\?\(\\d\{1,6\}\)\$/.test(f), 'acha OP-011, OP011 e OP-11');
    t.ok(/from\("ordens_producao"\)\.select\("id,payload"\)\.eq\("payload->>codigo"/.test(f), 'busca em ordens_producao');
    const lei = f.split('const op = await acharOP(cod);')[1].split('const via = await acharVia(cod);')[0];
    t.ok(!/pedePeso|pesosFaltando|aplicarNaVia/.test(lei), 'leitura da OP não pede peso nem aplica status');
    t.ok(/distribuido[\s\S]*recusado/.test(lei) && /pendencia/.test(lei) && /duplicada/.test(lei), 'avisa distribuída/recusada, pendência e repetida');
    const sync = f.split('startsWith("op_")')[1].split('const { data: row } = await admin.from("ordens_servico")')[0];
    t.ok(!/po\.status\s*=[^=]/.test(sync), 'sincronizar não muda o status da ordem');
    t.ok(/localFisico/.test(sync) && /historico/.test(sync), 'grava local físico e histórico na ordem');
    const resc = f.split('async function calcularRescaldo')[1].split('async function lerUma')[0];
    t.ok(/ordens_producao/.test(resc) && /ORDEM DE PRODUÇÃO/.test(resc), 'rescaldo lista ordens de produção não bipadas');
  } },
] };
