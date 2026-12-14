/* R-281 (12/12, Felipe): conferência nos Correios (OK não muda status nem avisa) e e-mail único de postado vindo do rastreio. */
module.exports = { casos: [
{ nome: 'R-281: conferência acha o pedido pelo rastreio (On Line + Promoção) e o OK só registra', bug: 'OK da conferência mudando status ou avisando a cliente', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts'); const i = a.indexOf('op === "postagem_buscar"'); const f = a.slice(i, a.indexOf('if (SO_GESTAO.includes(op)', i));
  t.ok(/\[A-Z\]\{2\}\\d\{9\}\[A-Z\]\{2\}/.test(f) && /in\("origem", \["online", "promo"\]\)/.test(f), 'extrai o rastreio e busca as duas origens');
  t.ok(/!ac\.gestao/.test(f.slice(0, 200)), 'só gerência/diretoria');
  const ok = f.slice(f.indexOf('const { data: pp }'));
  t.ok(/entregueCorreios: \{ em: ag, por: quem \}/.test(ok) && !/status:/.test(ok) && !/avisoPostado|enviarEmail|whatsapp/i.test(ok), 'OK grava só entregueCorreios, sem status e sem aviso');
  t.ok(/cancelado", "expirado"/.test(f) && /já foi conferido/.test(f), 'avisos de cancelado e de repetido');
  t.ok(/op\.startsWith\("postagem_"\)/.test(a), 'rota liberada no painel');
  const h = ler('reforma-admin.html');
  t.ok(/id="olPostagem"/.test(h) && /async function olConferencia/.test(h) && /BarcodeDetector/.test(h) && /postagem_buscar/.test(h) && /postagem_conferencia/.test(h) && /Gerar conferência/.test(h), 'tela com câmera/leitor, nome, item, quantidade e conferência (R-289 trocou o OK por pacote pela lista + Gerar conferência)');
} },
{ nome: 'R-281: postado vem do rastreio; e-mail único, só e-mail, na Loja On Line e na Promoção', bug: 'aviso de postado duplicado, por WhatsApp ou sem vir do Correios', rodar: async ({ t, ler }) => {
  for (const [arq, fn] of [['online-api.ts', 'async function atualizarRastreioPed'], ['promo-api.ts', 'async function atualizarRastreio(']]) {
    const s = ler(arq); const c = s.slice(s.indexOf(fn), s.indexOf(fn) + 1800);
    t.ok(/emailPostadoEm/.test(c) && /evReais\.length > 0/.test(c) && /!p\.envio\.emailPostadoEm/.test(c), arq + ': 1 e-mail, só quando o Correios mostra evento real (R-343)');
    t.ok(/async function avisoPostado/.test(s) && !/whatsapp|graph\.facebook/i.test(s.slice(s.indexOf('async function avisoPostado'), s.indexOf('async function avisoPostado') + 1800)), arq + ': aviso só por e-mail');
  }
  const ag = ler('AGENTS.md'); t.ok(/\(9\) Aviso de pedido postado/.test(ag) && /REGRA FIXA DO DISPARO/.test(ag), 'AGENTS.md lista o disparo 9');
} }
] };
