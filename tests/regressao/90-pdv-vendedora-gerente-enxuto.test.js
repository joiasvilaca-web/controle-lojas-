/* 01/12 (Felipe, REGRAS.md R-141): PDV Vendas e Pedidos enxutos para vendedora e gerente. */
module.exports = { casos: [
  { nome: 'Vendas: vendedora/gerente sem abas fiscais, sem acompanhamento, sem "só sem pagamento"; busca e filtros numa seção', bug: 'vendedora/gerente com telas demais no PDV', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html');
    t.ok(/currentUser\.nivel==='diretoria'\)\{\s*t\.push\(\{ id:'semnota'/.test(v), 'abas Sem nota/Com nota/Entre lojas só para diretoria');
    t.ok(/\$\{ehVG \? '' : '<div id="posVendaBox"/.test(v), 'Ações de acompanhamento some para vendedora/gerente');
    t.ok(/<label class="chk-chip" \$\{ehVG \? 'style="display:none;"' : ''\}><input type="checkbox" id="filtroSemPagamento"/.test(v), 'botão Só sem pagamento some');
    t.ok(/secBv\.insertBefore\(flt, secBv\.querySelector\('\.bv-lista'\)\)/.test(v), 'filtros dentro da seção Buscar venda');
  } },
  { nome: 'Pedidos: sem acompanhamento/só sem pagamento, busca+filtros juntos, ficha com Imprimir e Mudar status, Agenda por botão', bug: 'vendedora/gerente com telas demais em Pedidos', rodar: async ({ t, ler }) => {
    const p = ler('painel-ordens.html'), b = ler('busca-vias.js');
    t.ok(/\$\{ehVG \? '' : '<div id="acompanhamentoOS"/.test(p) && /id="filtroSemPagamento"/.test(p) && /ehVG \? 'style="display:none;"'/.test(p), 'acompanhamento e só sem pagamento somem');
    t.ok(/acoesExtra: ehVG/.test(p) && /rotulo:'Imprimir'/.test(p) && /rotulo:'Mudar status', fn: mudarStatusViaBusca/.test(p) && /trocarStatusOrdem\(ord, novo/.test(p), 'ficha: Editar, Ver, Imprimir, Mudar status (via trocarStatusOrdem)');
    t.ok(/id="btnAgendaPainel"/.test(p) && /id="btnVoltarLancados"/.test(p) && /nivel!=='vendedora' && currentUser\.nivel!=='gerente'\) t\.push\(\{ id:'agenda'/.test(p), 'Agenda vira botão em Lançados');
    t.ok(/opts\.acoesExtra/.test(b) && /opts\.rotuloVer/.test(b), 'busca-vias aceita ações extras');
  } },
  { nome: 'Tipos de ordem tem cabeçalho de colunas', bug: 'lista sem títulos', rodar: async ({ t, ler }) => {
    const d = ler('index.html');
    t.ok(/class="tord-cab"/.test(d) && /Prazo de entrega \(dias\)<\/span><span style="width:210px/.test(d) && /tord-col-vagas/.test(d), 'cabeçalho Tipos de ordem (R-142)');
  } },
  { nome: 'Tipos de ordem: grupos compartilham vagas; sem texto "soma do grupo"', bug: 'vagas por grupo erradas', rodar: async ({ t, ler }) => {
    const d = ler('index.html'), p = ler('painel-ordens.html');
    t.ok(!/soma do grupo/.test(d) && /Vagas por dia do grupo/.test(d) && /Vagas do grupo \$\{escapeHtml/.test(d), 'tela sem "soma do grupo", com "Vagas por dia do grupo" (R-143)');
    t.ok(/return config\.serviceTypes\.filter\(s=>s\.grupoId===st\.grupoId\)/.test(p) && /'g:'\+stO\.grupoId/.test(p), 'agenda e lançamento somam as vias do grupo (R-143)');
  } },
] };
