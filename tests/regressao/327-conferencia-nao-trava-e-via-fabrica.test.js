/* 29/12 (Felipe). R-410: a conferência do peso (Concordo / Não concordo) NÃO trava mais a via — a Fábrica recebe e confere quando puder;
 * ao liberar sem conferir, vale Concordo automático. R-411: via da Fábrica sem código de barras e com data/título em cima e endereço embaixo. */
module.exports = { casos: [
  { nome: 'R-410 liberar sem conferir = Concordo automático; conferida não muda', bug: 'a via ficava presa até a Fábrica conferir o peso', rodar: async ({ t, abrir, ler }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const via = x => Object.assign({ id: 'o' + Math.random(), pesoObrigatorio: true, status: 'oficina_pronto', historico: [], itens: [{ id: 'i1', produto: '1 - SERVIÇO OURO SOLDA', tipoItem: 'servico', pesoEntrada: 2 }] }, x);
      const a = via({}), b = via({ pesoConferidoFabrica: { em: 1, por: 'ANA', concordou: false } }), c = via({ status: 'em_producao' }), d = via({ itens: [{ id: 'i1', produto: '8 ANEL OURO', tipoItem: 'produto', acessorio: 'nao' }] }), e = via({ pesoObrigatorio: false });
      [a, b, c, d, e].forEach(o => sincronizarLocalPorStatus(o));
      return { a: a.pesoConferidoFabrica, hist: JSON.stringify(a.historico || []), b: b.pesoConferidoFabrica, c: c.pesoConferidoFabrica || null, d: d.pesoConferidoFabrica || null, e: e.pesoConferidoFabrica || null, trava: bloqueioPesoStatus(via({ status: 'enviado_fabrica' }), 'em_producao') };
    });
    t.ok(r.a && r.a.concordou === true && r.a.auto === true && /automático ao liberar/.test(r.hist), 'liberada sem conferir: concordo automático, com registro no histórico');
    t.ok(r.b.por === 'ANA' && r.b.concordou === false, 'quem já conferiu (não concordou) continua como estava');
    t.ok(r.c === null && r.d === null && r.e === null, 'não marca antes de liberar, nem via sem peso, nem via antiga');
    t.igual(r.trava, '', 'mudar para EM PRODUÇÃO não é barrado pela conferência');
    const api = ler('insumos-api.ts'), ins = ler('insumos.html');
    t.ok(/o\.status === "oficina_pronto"\) \{\s*o\.pesoConferidoFabrica = \{ em: agora, por: quem\.nome, concordou: true, auto: true \}/.test(api), 'servidor: concordo automático ao liberar');
    t.ok(/\["enviado_fabrica", "em_producao", "pendencia"\]\.includes\(String\(o\.status/.test(api) && /mudou\.push\("peso conferido"\)/.test(api), 'servidor: conferência aceita depois, sem mudar o status');
    t.ok(/data-acao="conferir"/.test(ins) && /if\(acao==='conferir'\)/.test(ins), 'Fábrica › Vias: botão CONFERIR PESO');
  } },
  { nome: 'R-411 via da Fábrica: código de barras do próprio site e folha sem margem também na tela principal', bug: 'via sem código de barras, com data/título em cima, endereço embaixo e papel sobrando', rodar: async ({ t, abrir, ler }) => {
    const c = ler('cupom.js');
    t.ok(/<script src="'\+JSB_LOCAL\+'" onerror=/.test(c) && /'jsbarcode\.min\.js'/.test(c) && /cdn\.jsdelivr\.net\/npm\/jsbarcode/.test(c), 'código de barras carrega do site; a internet de fora fica de reserva');
    t.ok(ler('jsbarcode.min.js').length > 30000 && /CODE128/.test(ler('jsbarcode.min.js')), 'arquivo do código de barras está no site');
    t.ok(/window\.top\.document\.head\.appendChild\(pgTopo\)/.test(c) && /if\(pgTopo\) pgTopo\.remove\(\)/.test(c), 'regra da folha (sem margem, altura exata) vai também para a tela principal e sai depois');
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    await p.route('**cdn.jsdelivr.net/**', r => r.abort());   // sem internet de fora
    const r = await p.evaluate(async () => {
      const o = { id: 'o1', codigoVia: 'MC391S', cliente: 'TESTE', lojaId: (config.lojas[0] || {}).id, data: '2027-01-05', serviceTypeName: 'FABRICAÇÃO', vendedora: 'PATY', status: 'aguardando', descricao: 'OBS TESTE', itens: [{ produto: '8 ANEL OURO 18K', quantidade: 1, tipoItem: 'produto', acessorio: 'nao' }] };
      let frame = null;
      new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.tagName === 'IFRAME') { frame = n; n.contentWindow.print = () => { n.__ok = true; }; } }))).observe(document.body, { childList: true });
      printOrder(o, 'fabrica');
      await new Promise(r => setTimeout(r, 2500));
      const d = frame && frame.contentDocument;
      return d ? { imprimiu: !!frame.__ok, barras: d.getElementById('barcodeSvg').childElementCount, texto: d.body.innerText, pagina: [...d.querySelectorAll('style')].map(s => s.textContent).join(' ') } : null;
    });
    t.ok(r && r.imprimiu && r.barras > 0, 'código de barras desenhado mesmo sem a internet de fora');
    t.ok(/@page\{ size:\d+mm \d+mm; margin:0; \}/.test(r.pagina), 'folha na altura exata e sem margem');
    t.ok(/DESENHO:/.test(r.texto) && /VIA MC391S/.test(r.texto) && /Obs\.: OBS TESTE/.test(r.texto) && !/vilaca\.app/.test(r.texto), 'via sem cabeçalho nem rodapé nossos além do desenho, do código e da obs');
    await p.context().close();
  } },
] };
