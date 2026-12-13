/* R-317 (13/12, Felipe): link do terceirizado com ABRIR LOTE → vias; obs todas; oficina edita obs interna; conferência ao devolver; imprimir lote com data prevista. */
module.exports = { casos: [
 { nome: 'R-317: link do terceirizado — abrir lote, via a via, observações todas, conferência', bug: 'terceirizado devolve sem conferir ou não vê as observações', rodar: async ({ t, ler }) => {
   const h = ler('terc.html');
   t.ok(!/ABRIR LOTE/.test(h) && !/data-abrir/.test(h) && /data-via=/.test(h), 'sem botão ABRIR LOTE: as peças já vêm listadas e abrem ao tocar (R-321)');
   t.ok(/\.neq\("status", "aberto"\)/.test(ler('terceirizada-api.ts')) && /\.in\("id", pend\.map/.test(ler('terceirizada-api.ts')), 'lista junta todos os lotes pendentes dele e a devolução vale para todos (R-321)');
   t.ok(!/<details/.test(h) && /viaHtml\(it\.via\)/.test(h), 'observações da via sempre visíveis (sem esconder)');
   t.ok(/class="av"/.test(h) && /vialin/.test(h), 'lista destacada com mini foto (avatar)');
   t.ok(/DEVOLVER PEÇAS/.test(h) && /data-conf=/.test(h) && /conferidos:/.test(h), 'conferência dos itens antes de devolver');
   t.ok(/entregaTxt/.test(h) && /Entrega até/.test(h), 'data prevista de entrega visível');
   const api = ler('terceirizada-api.ts');
   t.ok(/Confira todas as peças do lote antes de devolver/.test(api), 'servidor exige a conferência de todas as peças');
 } },
 { nome: 'R-317: oficina edita obs interna depois de despachar e imprime o lote', bug: 'obs travada após despacho ou impressão sem data', rodar: async ({ t, ler }) => {
   const api = ler('terceirizada-api.ts'), h = ler('os-terceirizada.html');
   t.ok(/soTexto/.test(api) && /lote\.terc_status !== "despachado"/.test(api), 'edição só do texto após despacho, até o terceirizado devolver');
   t.ok(/data-edtxt/.test(h) && /Editar observação interna/.test(h), 'botão de editar observação interna');
   t.ok(/op === "lotePrint"/.test(api) && /entregaAteDe/.test(api), 'API do lote para impressão com data');
   t.ok(/IMPRIMIR LOTE/.test(h) && /Observação da oficina/.test(h) && /Data prevista de entrega/.test(h), 'impressão: via, obs da oficina e data prevista');
 } },
] };
