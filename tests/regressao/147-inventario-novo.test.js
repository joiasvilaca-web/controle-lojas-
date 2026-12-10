/* R-209 (09/12, Felipe): inventário de vias novo — sem rodada; iniciar loja + situação; cada bip muda o status na hora (forçado) e vira problema se houver ressalva; finalizar loja mostra as não bipadas; crédito de cancelada decidido no fim. */
module.exports = { casos: [
  { nome: 'R-209: bip força a troca e registra problemas (entregue, cancelada, pendência, peso, rascunho)', bug: 'inventário só avisava e exigia sincronizar', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    const lei = f.split('// ---------- via de pedido ----------')[1].split('async function desfazerLeitura')[0];
    t.ok(/aplicarForcada\(pl, ct/.test(lei) && /from\("ordens_servico"\)\.update\(\{ payload: pl/.test(lei), 'grava a via no ato do bip');
    const pb = f.split('function problemasDaVia')[1].split('function aplicarForcada')[0];
    t.ok(/cancelado/.test(pb) && /entregue/.test(pb) && /abandonada/.test(pb) && /rascunho/.test(pb) && /pendencia/.test(pb) && /tipo: "peso"/.test(pb), 'cada ressalva vira problema');
    t.ok(/tipo: "credito"/.test(pb) && /cancelamentoDestino/.test(pb), 'cancelada com crédito gerado pede decisão');
    t.ok(!/pedePeso/.test(f), 'não pede peso na hora: força e reporta');
    t.ok(/situacao: problemas\.length \? "problema" : "ok"/.test(lei), 'leitura marcada com problema');
  } },
  { nome: 'R-209: pendência conta na Fábrica e via em pendência continua em pendência', bug: 'pendência ficava de fora do inventário da Fábrica', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    t.ok(/STATUS_FABRICA = \[[^\]]*"pendencia"/.test(f), 'pendência é situação da Fábrica');
    t.ok(/local_id === LOJA_FABRICA && st === "pendencia" && ct\.status !== "pendencia"/.test(f) && /so === "pendencia" \? "pendencia"/.test(f), 'via e ordem em pendência bipadas na Fábrica continuam em pendência');
  } },
  { nome: 'R-209: problemas do inventário têm baixa (resolvido) pela gestão', bug: 'problemas ficavam para sempre sem baixa', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts'), p = ler('inventario-os.html');
    t.ok(/op === "resolverProblema"/.test(f) && /!c\.gestao/.test(f) && /resolvido: l\.resolvido/.test(f), 'função: só gestão dá baixa e o resultado traz o resolvido');
    t.ok(/problema dado como resolvido/.test(f) && /baixa do problema reaberta/.test(f), 'baixa e reabertura gravam no histórico da via');
    t.ok(/op:'resolverProblema'/.test(p) && /Dar como resolvido/.test(p) && /data-resolv/.test(p), 'tela: botão Dar como resolvido / Reabrir');
  } },
  { nome: 'R-209: bipar de novo vale o último; desfazer volta a via', bug: 'via bipada em dois lugares travava', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    t.ok(/marcarSubstituida/.test(f) && /"substituida"/.test(f) && /vale esta última/.test(f), 'a última leitura vale e a anterior fica como substituída');
    const d = f.split('async function desfazerLeitura')[1].split('async function montarResultado')[0];
    t.ok(/CAMPOS_RESTAURAR/.test(d) && /desfeita: true/.test(d) && /Já foi tomada uma decisão/.test(d), 'desfazer restaura os campos e não vale após decidir crédito');
  } },
  { nome: 'R-209: finalizar loja devolve as não bipadas na hora; vias lançadas depois não entram; resultado final por loja', bug: 'não bipadas só apareciam no fim da rodada', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    t.ok(/op === "finalizarLoja"/.test(f) && /nao_bipadas: naoBipadas/.test(f) && /return json\(\{ ok: true, naoBipadas/.test(f), 'finalizarLoja devolve a lista na hora e guarda a foto');
    const fl = f.split('function filtrarNaoBipadas')[1].split('/** Problemas')[0];
    t.ok(/v\.criado > iniciadaMs/.test(fl) && /vistas\.has\(v\.id\)/.test(fl), 'via lançada depois do começo da contagem e via já bipada não entram');
    t.ok(/STATUS_NA_FABRICA_SISTEMA/.test(fl) && /STATUS_LOJA\.includes\(v\.status\)/.test(fl), 'lista da Fábrica e das lojas separadas pelo status no sistema');
    const r = f.split('async function montarResultado')[1].split('Deno.serve')[0];
    t.ok(/achadasOutra/.test(r) && /todasFinalizadas/.test(r) && /creditosPendentes/.test(r), 'resultado traz achadas em outra loja, estado das lojas e créditos a decidir');
    t.ok(/op === "fecharRodada"/.test(f) && /Ainda há loja\(s\) em andamento/.test(f), 'fechar exige lojas finalizadas, mas não exige todas contadas');
  } },
  { nome: 'R-209: decisão do crédito da via cancelada (só diretoria; tira do saldo com ajuste no extrato)', bug: 'crédito gerado no cancelamento ficava sem decisão', rodar: async ({ t, ler }) => {
    const f = ler('inventario-vias.ts');
    const d = f.split('op === "decidirCredito"')[1].split('op === "fecharRodada"')[0];
    t.ok(/c\.diretoria/.test(d) && /acao/.test(d) && /"tirar"/.test(d) && /"manter"/.test(d), 'só a diretoria; tirar ou manter');
    t.ok(/tipo: "ajuste"/.test(d) && /Math\.min\(num\(cred\.valor\), atual\)/.test(d) && /valor: -tirar/.test(d), 'tira no máximo o saldo atual e registra ajuste no extrato');
    t.ok(/tipo: "cancelamento"/.test(d) && /clis\.length !== 1/.test(d), 'só age quando acha com segurança o cliente do crédito');
  } },
  { nome: 'R-209: página — iniciar loja + situação, trocar situação, finalizar loja, não bipadas, resultado', bug: 'tela antiga com rodada e Sincronizar', rodar: async ({ t, ler }) => {
    const p = ler('inventario-os.html');
    t.ok(/op:'iniciar'/.test(p) && /id="nLocal"/.test(p) && /id="nStatus"/.test(p), 'escolhe loja e situação e começa');
    t.ok(/id="cSit"/.test(p) && /trocarSituacao/.test(p), 'troca a situação na mesma loja');
    t.ok(/op:'finalizarLoja'/.test(p) && /mostrarNaoBipadas/.test(p), 'finalizar loja mostra as não bipadas na hora');
    t.ok(/op:'resultado'/.test(p) && /decidirCredito/.test(p) && /Tirar o crédito/.test(p) && /Manter o crédito/.test(p), 'resultado com decisão de crédito');
    t.ok(/exportarXLSX/.test(p) && /window\.print\(\)/.test(p) && /exportarCSV/.test(p), 'exporta Excel/CSV/PDF');
    t.ok(!/abrirRodada|Sincronizar vias/.test(p), 'sem abertura de rodada nem Sincronizar');
  } },
] };
