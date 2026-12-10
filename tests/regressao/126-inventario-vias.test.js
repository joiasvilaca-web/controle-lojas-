/* 07/12 (R-189) → 09/12 (R-209, Felipe): Inventário de O.S. separado do de peças; agora SEM rodada aberta pela diretoria, bip muda na hora, finalizar loja mostra as não bipadas. */
module.exports = { casos: [
  { nome: 'R-209: função cria o inventário ao iniciar a loja, bip aplica na hora, status por local', bug: 'inventário de vias exigia rodada e sincronizar', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    t.ok(!/op === "abrirRodada"/.test(f), 'não existe mais abertura de rodada pela diretoria');
    t.ok(/op === "iniciar"/.test(f) && /insert\(\{ id: uid\("rvia"\)/.test(f), 'iniciar cria o inventário na hora se não houver aberto');
    t.ok(/STATUS_FABRICA/.test(f) && /STATUS_LOJA/.test(f), 'status por local');
    t.ok(/aplicarForcada/.test(f) && !/op === "sincronizar"/.test(f), 'bip aplica na hora; não há mais Sincronizar');
    t.ok(/op === "fecharRodada"[\s\S]{0,120}c\.diretoria/.test(f), 'só a diretoria fecha o inventário');
  } },
  { nome: 'R-209: página e entrada separadas no app', bug: 'misturado com inventário de peças', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    t.ok(/inventariovias:\{\s*label:'Inventário de O\.S\.'/.test(i) && /inventario-os\.html/.test(i), 'submódulo');
    const p = ler('inventario-os.html');
    t.ok(/\/functions\/v1\/inventario-vias/.test(p) && /Finalizar loja/.test(p) && !/Sincronizar vias/.test(p), 'página nova');
    t.ok(/<\/style>/.test(p) && p.split('</style>').length === 2, 'um só </style>');
  } },
] };
