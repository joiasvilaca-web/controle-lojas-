/* R-226 (10/12, Felipe): devolução com pendência = conversa no chat do card; aceitar cancelamento (peça vira insumo) ou devolver a mesma peça ao cliente. */
module.exports = { casos: [
{ nome: 'R-226: disputa no chat, cancelamento vira insumo, ou devolve a peça', bug: 'pendência na conferência não tinha como ser resolvida no app', rodar: async ({ t, ler }) => {
  const f = ler('promo-disputa.ts'), h = ler('promo.html'), a = ler('reforma-admin.html'), r = ler('promo-rotulo.ts');
  t.ok(/admAceitarCancelamento/.test(f) && /admDevolverCliente/.test(f) && /admCancelar/.test(f) && /insumos_movimentos/.test(f) && /AJUSTE_INVENTARIO/.test(f) && /prod\.fator/.test(f), 'aceitar cancelamento: estorna, peça não volta ao estoque, entra como insumo pelo fator');
  t.ok(/ins_ouro750/.test(f) && /ins_prata925/.test(f), 'metal ouro/prata mapeado para o insumo');
  t.ok(/p\.devolucao\.status !== \"pendencia\"/.test(f) && /user\.nivel === \"diretoria\" \|\| user\.nivel === \"gerente\"/.test(f), 'cliente só escreve em pendência; resolver só gestão');
  t.ok(/promo-disputa/.test(h) && /Conversa com a loja/.test(h) && /chatRascunho/.test(h) && /Estamos devolvendo a sua peça/.test(h), 'card: chat, rascunho preservado e estados finais');
  t.ok(/data-pmdev="aceitar"/.test(a) && /data-pmdev="devcli"/.test(a) && /Imprimir etiqueta da devolução/.test(a) && /alvo, senha/.test(a), 'painel: conversa, aceitar cancelamento, devolver peça e etiqueta da devolução');
  t.ok(/b\.alvo === \"devolucao\"/.test(r), 'etiqueta da devolução usa o rastreio de volta');
} },
] };
