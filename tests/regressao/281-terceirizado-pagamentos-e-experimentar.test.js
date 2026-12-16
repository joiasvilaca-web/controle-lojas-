/* 16/12 (Felipe, REGRAS.md R-364): Pagamentos por terceirizado (chaves do banco), app do cliente (descrição/observação), Experimentar sem espelho/vídeo/WhatsApp, logo em cor fixa. */
module.exports = { casos: [
  { nome: 'R-364: Voltar nas telas, seletor de terceirizado em Pagamentos e chaves do banco (débito do Antônio sumia)', bug: 'o débito do Antônio (R$ 200) não aparecia em Pagamentos: sem chave entre terc_itens e terc_lotes o embed do PostgREST falhava', rodar: async ({ t, ler }) => {
    const h = ler('os-terceirizada.html'), sql = ler('sql/terceirizada.sql');
    t.ok(/id="mVoltar"/.test(h) && /function voltarSobre/.test(h), 'botão Voltar dentro de toda tela');
    t.ok(/id="pgTerc"/.test(h) && /id="pgReceber"/.test(h) && /id="pgFeitos"/.test(h), 'seletor de terceirizado, a receber e pagamentos feitos');
    t.ok(/terc_itens_lote_fk[\s\S]*references public\.terc_lotes\(id\)/.test(sql) && /terc_lotes_terc_fk/.test(sql), 'chaves estrangeiras no SQL');
  } },
  { nome: 'R-364: app do cliente — sem "Pronta entrega", descrição/observação só se preenchidas; cadastro tem os campos', bug: 'frase fixa de pronta entrega e sem descrição própria no app', rodar: async ({ t, ler }) => {
    const l = ler('loja.html'), pa = ler('produtos-app.html'), api = ler('app-produtos-api.ts'), pub = ler('online-public.ts');
    t.ok(!/Pronta entrega: sai do estoque/.test(l) && /if\(p\.observacao\)/.test(l), 'frase removida; observação só se existir');
    t.ok(/id="aDesc"/.test(pa) && /id="aObs"/.test(pa) && /a\.descricao = /.test(api) && /a\.observacao = /.test(api), 'cadastro grava descrição e observação');
    t.ok(/descricao: ap \? String\(ap\.descricao/.test(pub) && /observacao: ap \?/.test(pub), 'servidor público devolve só o texto do app');
  } },
  { nome: 'R-364: Experimentar — sem espelho, sem vídeo, sem "provar outra", carrinho no lugar do WhatsApp e convite opcional', bug: 'pedido do Felipe de simplificar o Experimentar', rodar: async ({ t, ler }) => {
    const p = ler('provador.html'), c = ler('cli/cli.css');
    t.ok(!/id="btVivo"/.test(p) && !/id="btOutra"/.test(p) && !/id="btComo"/.test(p) && !/abrirIntro\(\);\s*\}/.test(p.replace(/function abrirIntro[\s\S]*?\n  \}/, '')), 'sem espelho, sem "provar outra", sem vídeo ao abrir');
    t.ok(/Colocar no carrinho/.test(p) && !/Quero essa joia/.test(p) && /Sacola\.adicionar\(st\.pecaId/.test(p), 'Colocar no carrinho no lugar do WhatsApp');
    t.ok(/id="joiaEntrada"/.test(p) && /\$\('joiaEntrada'\)\.style\.display = 'none'/.test(p), 'envio de foto/link some na loja e na promoção');
    t.ok(/function convite\(/.test(p) && /Agora não/.test(p) && /Entrar com o Google/.test(p) && /Criar conta/.test(p), 'convite opcional de cadastro');
    t.ok(!/--lg:linear-gradient\(\d+deg/.test(c), 'logo em cor fixa (sem degradê de brilho)');
  } },
] };
