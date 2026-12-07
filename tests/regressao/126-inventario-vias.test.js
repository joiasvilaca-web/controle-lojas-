/* 07/12 (Felipe, REGRAS.md R-189): Inventário de O.S. separado do de peças. */
module.exports = { casos: [
  { nome: 'R-189: função com rodada só da diretoria, peso na hora e rescaldo', bug: 'inventário de vias incompleto', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    t.ok(/abrirRodada[\s\S]{0,200}c\.diretoria/.test(f), 'só diretoria abre');
    t.ok(/pedePeso/.test(f) && /pesoObrigatorio/.test(f), 'pede peso');
    t.ok(/calcularRescaldo/.test(f) && /fecharRodada/.test(f), 'rescaldo');
    t.ok(/STATUS_FABRICA/.test(f) && /STATUS_LOJA/.test(f), 'status por local');
    t.ok(/pendencia/.test(f) && /entregue/.test(f), 'só avisa pendência/entregue');
  } },
  { nome: 'R-189: página e entrada separadas no app', bug: 'misturado com inventário de peças', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    t.ok(/inventariovias:\{\s*label:'Inventário de O\.S\.'/.test(i) && /inventario-os\.html/.test(i), 'submódulo');
    const p = ler('inventario-os.html');
    t.ok(/\/functions\/v1\/inventario-vias/.test(p) && /Sincronizar vias/.test(p), 'página');
    t.ok(/<\/style>/.test(p) && p.split('</style>').length === 2, 'um só </style>');
  } },
] };
