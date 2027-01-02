/* 02/01/2027 (Felipe, REGRAS.md R-431): Lote 6 da auditoria — vagas da agenda em todas as lojas e código de encaixe na edição. */
const { abrir } = require('../lib/harness');
module.exports = { casos: [
  { nome: 'Código de encaixe só é consumido ao gravar; servidor devolve a ocupação sem dados de cliente', bug: 'código perdido quando um aviso barrava o salvamento; vendedora via vaga livre em dia lotado por outra loja', rodar: async ({ t, ler }) => {
    const po = ler('painel-ordens.html'), gw = ler('db-gateway.ts');
    t.ok(!/codeObj\.usado = true;\s*codeObj\.usadoEm = Date\.now\(\);\s*encaixe = true;/.test(po), 'a edição não consome mais o código na hora');
    t.ok(po.indexOf('if(_codEncaixeEd){') > po.indexOf('_codEncaixeEd = codeObj;') && /if\(_codEncaixeEd\)\{[\s\S]{0,420}await saveCodes\(\);\s*\}\s*await saveOrders\(\);/.test(po), 'consome logo antes de gravar a via');
    t.ok(/const countDay = viasQueOcupamVaga\(\)\.filter/.test(po), 'a contagem usa as vias de todas as lojas');
    const op = gw.slice(gw.indexOf('if (op==="agendaOcupacao")'), gw.indexOf('if (!table||!(table in TABELAS_PERMITIDAS))'));
    t.ok(op.length > 100 && op.length < 1200 && !/cliente|telefone|valorTotal|cpf/.test(op.replace(/\/\/[^\n]*/g, '')), 'a operação não devolve cliente, telefone nem valor');
    t.ok(gw.indexOf('if (op==="agendaOcupacao")') > gw.indexOf('const user = comLojaExtra(userBase,senha);'), 'só responde depois de conferir a sessão');
  } },
  { nome: 'Vaga ocupada por outra loja conta para a vendedora', bug: 'contava só as vias da própria loja', rodar: async ({ t, browser }) => {
    const page = await abrir(browser, 'painel-ordens.html', {}); await page.waitForTimeout(800);
    try {
      const r = await page.evaluate(() => {
        const st = config.serviceTypes[0]; const dia = '2031-03-10';
        const antes = checkSlot(st.id, dia, null, 1);
        agendaOutrasLojas = [{ id: 'outra_loja_1', data: dia, status: 'em_producao', serviceTypeId: st.id, vagas: 2, vagasTipo: null }];
        const depois = checkSlot(st.id, dia, null, 1);
        agendaOutrasLojas = agendaOutrasLojas.concat([{ id: 'outra_loja_2', data: dia, status: 'entregue', serviceTypeId: st.id, vagas: 5 }]);
        const entregue = checkSlot(st.id, dia, null, 1);
        return { antes: antes.ocupadas, depois: depois.ocupadas, entregue: entregue.ocupadas };
      });
      t.igual(r.depois - r.antes, 2, 'as 2 vagas da outra loja entram na conta');
      t.igual(r.entregue, r.depois, 'via já entregue não ocupa vaga');
    } finally { await page.context().close(); }
  } },
] };
