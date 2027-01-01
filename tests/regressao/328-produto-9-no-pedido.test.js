/* R-412 (29/12, Felipe): produto de código 9 (peça pronta) pode entrar no PEDIDO para montagem/ajuste, junto com um serviço ou produto 8.
 * Abre aviso; sozinho é venda (não salva); não entra no controle de peso nem na produção/comissão da Fábrica (fechamento por item). */
const vm = require('vm');
const ts = require('typescript');
module.exports = { casos: [
  { nome: 'pedido aceita o 9 acompanhado, barra o 9 sozinho e avisa ao escolher', bug: 'pedido só listava produto 8; ajuste em peça 9 pedia duas vias', rodar: async ({ t, abrir, ler }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const msgs = []; window.showToast = m => msgs.push(m);
      const it = x => Object.assign({ id: 'i' + Math.random(), _modo: 'ok', quantidade: 1, valorUnitario: 500, produtoEstoqueId: 'p1' }, x);
      const nove = it({ produto: '9 ANEL OURO 18K', tipoItem: 'produto' }), oito = it({ produto: '8 ANEL F1,0 OURO 18K', tipoItem: 'produto', acessorio: 'nao' }), serv = it({ produto: '1 - SERVIÇO OURO AJUSTE DE ARO', tipoItem: 'servico', pesoEntrada: 3 });
      const out = { so9: bloqueioItemNove([nove]), com8: bloqueioItemNove([nove, oito]), comServ: bloqueioItemNove([nove, serv]), sem9: bloqueioItemNove([oito]), serv9: bloqueioItemNove([it({ produto: '9 SERVIÇO X', tipoItem: 'servico' })]),
        salvaSo9: validarValorItensOs({ itens: [nove] }), salvaComServ: validarValorItensOs({ itens: [nove, serv] }),
        metal9: pesoMetalDoItem(nove), semMetal9: semMetalDoItem(nove), metal8: pesoMetalDoItem(oito), pesoOk: validarPesoEntradaOs({ itens: [nove, serv] }) };
      out.classe9 = classeItemAgenda(nove); out.classeServ = classeItemAgenda(serv);
      const tipoServ = (config.serviceTypes || []).find(x => /^SERVI/i.test(x.nome)); const idsMistos = idsAgendaPermitidos([nove, serv]);
      out.agendaOk = !tipoServ || (Array.isArray(idsMistos) && idsMistos.includes(tipoServ.id));
      avisoItemNove('9 ANEL OURO 18K');
      out.aviso = (document.getElementById('avisoItemNove') || {}).innerText || '';
      document.getElementById('avisoItemNoveOk').click();
      out.fechou = !document.getElementById('avisoItemNove');
      return { out, msgs };
    });
    const o = r.out;
    t.ok(/sozinho é VENDA/.test(o.so9) && o.com8 === '' && o.comServ === '' && o.sem9 === '' && o.serv9 === '', '9 sozinho é barrado; com produto 8 ou com serviço passa');
    t.ok(o.salvaSo9 === false && o.salvaComServ === true && r.msgs.some(m => /lance em Vendas/.test(m)), 'ao salvar: 9 sozinho não salva e explica; 9 + serviço salva');
    t.ok(o.metal9 === '' && o.semMetal9 === true && o.metal8 === 'ouro' && o.pesoOk === true, '9 no pedido fica fora do controle de peso (não pede "O que vai para a Fábrica?"); o 8 continua');
    t.ok(/montagem ou ajuste na Fábrica/.test(o.aviso) && /Vendas/.test(o.aviso) && o.fechou, 'aviso explica e fecha no Entendi: ' + o.aviso.replace(/\s+/g, ' ').slice(0, 120));
    t.ok(o.classe9 === null && o.classeServ === 'servico' && o.agendaOk, '9 + serviço cabem na mesma via: o 9 fica fora da regra de vias separadas e da agenda (R-023)');
    const s = ler('painel-ordens.html');
    t.ok(/map\(classeItemAgenda\)\.filter\(Boolean\)\);\s*if\(_cl\.size > 1\)/.test(s) && /const outros = itemNove\(it\) \? \[\]/.test(s), 'salvar e incluir item não barram o 9 junto de serviço ou de produto 8');
    t.ok(/\/\^\[89\]\/\.test\(String\(p\.nome\|\|''\)\.trim\(\)\)/.test(s) && /if\(itemNove\(it\)\)\{[^\n]*avisoItemNove\(produto\.nome\)/.test(s), 'lista do pedido mostra 8 e 9; escolher um 9 abre o aviso');
    await p.context().close();
  } },
  { nome: 'fechamento: o 9 do pedido entra em Representante; serviço e produto 8 seguem o tipo de ordem', bug: 'o valor inteiro do pedido ia para a categoria do tipo de ordem (comissão da Fábrica)', rodar: async ({ t, ler }) => {
    const api = ler('lancamentos-api.ts');
    const pega = (a, b) => { const i = api.indexOf(a), j = api.indexOf(b, i); if (i < 0 || j < 0) throw new Error('trecho não achado: ' + a); return api.slice(i, j); };
    const src = ts.transpileModule('const nb = (v: any) => Number(v) || 0; const semAcento = (s: any) => String(s || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toUpperCase().trim();\n'
      + pega('function catDoItemVenda', '// Mesma lógica de dp.html'), { compilerOptions: { target: 'es2022' } }).outputText;
    const ctx = {}; vm.createContext(ctx); vm.runInContext(src + '\nthis.fatias = fatias;', ctx);
    const base = { prods: { r: { tv: 'joiaRepresentanteOuro', cat: '' }, rp: { tv: 'joiaRepresentantePrata', cat: '' }, v: { tv: 'joiaVilacaOuro', cat: '' } }, cats: {} };
    const f = (tipo, itens) => JSON.parse(JSON.stringify(ctx.fatias({ serviceTypeName: tipo, itens }, 'os', base)));
    t.igual(JSON.stringify(f('SERVIÇO SEM CRAVAÇÃO', [{ tipoItem: 'servico', quantidade: 1, valorUnitario: 100 }])), '{"SERVICO":1}', 'sem item 9: igual a antes');
    t.igual(JSON.stringify(f('FABRICAÇÃO', [{ produtoEstoqueId: 'v', tipoItem: 'produto', quantidade: 1, valorUnitario: 900 }])), '{"FABRICACAO":1}', 'só produto 8: igual a antes');
    const a = f('SERVIÇO SEM CRAVAÇÃO', [{ produtoEstoqueId: 'r', tipoItem: 'produto', quantidade: 1, valorUnitario: 900 }, { tipoItem: 'servico', quantidade: 1, valorUnitario: 100 }]);
    t.ok(Math.abs(a.REPRES_OURO - 0.9) < 1e-9 && Math.abs(a.SERVICO - 0.1) < 1e-9 && Object.keys(a).length === 2, '9 de ouro + serviço: 90% Representante ouro, 10% Serviço — ' + JSON.stringify(a));
    const b = f('FABRICAÇÃO COM CRAVAÇÃO', [{ produtoEstoqueId: 'rp', tipoItem: 'produto', quantidade: 2, valorUnitario: 100 }, { produtoEstoqueId: 'v', tipoItem: 'produto', quantidade: 1, valorUnitario: 800 }]);
    t.ok(Math.abs(b.REPRES_PRATA - 0.2) < 1e-9 && Math.abs(b.FABRICACAO - 0.8) < 1e-9, '9 de prata + produto 8: 20% Representante prata, 80% Fabricação — ' + JSON.stringify(b));
    const d = f('SERVIÇO', [{ produtoEstoqueId: 'r', tipoItem: 'produto', quantidade: 1, valorUnitario: 900, devolvido: true }, { tipoItem: 'servico', quantidade: 1, valorUnitario: 100 }]);
    t.igual(JSON.stringify(d), '{"SERVICO":1}', 'item 9 devolvido não conta');
  } },
] };
