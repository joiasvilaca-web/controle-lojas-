/* Venda no PDV: do balcão até "Lançar venda". Roda no banco de TESTE (a venda fica lá, marcada pelo robô). */
const { sessao, abrirModulo, abrirSub } = require('./lib');
async function novaVenda(c, nivel) {
  const p = await sessao(c, nivel);
  await abrirModulo(p, 'PDV');
  const f = await abrirSub(p, 'pdv', /vendas/);
  await f.click('#btnNovaVendaLista'); await p.waitForTimeout(2000);
  return { p, f };
}
async function adicionarItem(f, p, termo) {
  await f.fill('#pacInp_0', termo); await p.waitForTimeout(2200);
  await f.locator('.prod-ac-item').first().click(); await p.waitForTimeout(600);
  await f.getByRole('button', { name: /^Adicionar$/ }).first().click(); await p.waitForTimeout(900);
}
/* cliente do robô: CPF de teste válido (529.982.247-25), telefone fictício; cadastro rápido dentro da venda */
async function clienteRobo(f, p) {
  await f.click('#cliAcCadastrar'); await p.waitForTimeout(1500);
  await f.fill('#sel_cpf', '52998224725'); await f.fill('#sel_cliente', 'ROBO CLIENTE TESTE');
  await f.fill('#sel_telefoneDDD', '32'); await f.fill('#sel_telefoneNum', '900000001'); await f.fill('#sel_email', 'robo@teste.invalid');
  await f.click('#btnConfirmarSelecaoCliente'); await p.waitForTimeout(2500);
}
module.exports = {
  titulo: 'Venda no PDV',
  casos: [
    { nome: 'lançar venda não deixa passar sem item nem pagamento', rodar: async c => {
      const { p, f } = await novaVenda(c, 'vendedora');
      await f.click('#btnSalvarVenda'); await p.waitForTimeout(1500);
      c.t.ok(await f.locator('#btnSalvarVenda').isVisible(), 'continua na tela da venda (não lançou vazia)');
    } },
    { nome: 'busca de produto acha o item e põe na venda com o preço', rodar: async c => {
      const { p, f } = await novaVenda(c, 'vendedora');
      await adicionarItem(f, p, 'F0,1 ALIANÇA OURO');
      const itens = await f.evaluate(() => document.body.innerText);
      c.t.ok(/Na venda \(1 item\)/.test(itens), 'item entrou na venda');
      c.t.ok(/F0,1 ALIANÇA OURO 18K/.test(itens), 'nome do produto aparece');
      c.t.ok(/Total dos itens\s*R\$\s*[\d.,]+/.test(itens), 'total dos itens calculado');
    } },
    { nome: 'venda completa à vista (gerente): lança e aparece na lista', rodar: async c => {
      const { p, f } = await novaVenda(c, 'gerente');
      await clienteRobo(f, p);
      c.t.ok(/ROBO CLIENTE TESTE/i.test(await f.evaluate(() => document.body.innerText + [...document.querySelectorAll('input')].map(i => i.value).join(' '))), 'cliente cadastrado e escolhido na venda');
      await adicionarItem(f, p, 'F0,1 ALIANÇA OURO');
      // forma de pagamento: primeira opção real
      await f.click('#btnAddPagamento'); await p.waitForTimeout(800);
      const sel = f.locator('select').filter({ has: f.locator('option', { hasText: /DINHEIRO|PIX/i }) }).last();
      const opts = await sel.locator('option').allTextContents();
      c.t.ok(opts.some(o => /DINHEIRO|PIX/i.test(o)), 'formas de pagamento carregadas: ' + opts.slice(0, 6).join(', '));
      const alvo = opts.find(o => /^\s*DINHEIRO/i.test(o)) || opts.find(o => /PIX/i.test(o));
      await sel.selectOption({ label: alvo.trim() }).catch(async () => { await sel.selectOption({ index: 1 }); });
      const total = await f.evaluate(() => { const m = document.body.innerText.match(/Falta cobrir R\$\s*([\d.,]+)/); return m ? m[1] : null; });
      c.t.ok(!!total, 'mostra quanto falta cobrir (' + total + ')');
      await f.getByRole('button', { name: /^Adicionar$/ }).last().click(); await p.waitForTimeout(900);
      const ok = await f.evaluate(() => !/Falta cobrir/.test(document.body.innerText));
      c.t.ok(ok, 'pagamento cobre o total (some o aviso "Falta cobrir")');
      await f.evaluate(() => document.getElementById('pagNotaNao').click()); await p.waitForTimeout(300);
      await f.click('#btnSalvarVenda'); await p.waitForTimeout(1500);
      // o sistema pergunta "Deseja continuar com esta conta?" antes de lançar (regra de confirmar quem está vendendo)
      const confirma = p.getByRole('button', { name: /Sim, continuar/ });
      c.t.ok(await confirma.isVisible().catch(() => false), 'pergunta quem está logado antes de lançar ("Deseja continuar com esta conta?")');
      await confirma.click().catch(() => {}); await p.waitForTimeout(5000);
      const txt = await f.evaluate(() => document.body.innerText);
      c.t.ok(!/Falta cobrir|obrigat/i.test(txt) || /Lançadas|Vendas/.test(txt), 'venda lançada sem erro de validação');
      await f.getByText(/Voltar para a lista de vendas/).first().click(); await p.waitForTimeout(3500);
      const lista = await f.evaluate(() => document.body.innerText);
      c.t.ok(/ROBO CLIENTE/.test(lista) && /R\$ 65,00/.test(lista) && /Sem nota/.test(lista), 'a venda lançada aparece na lista do dia (cliente, valor R$ 65,00 recebido, sem nota)');
    } },
  ],
};
