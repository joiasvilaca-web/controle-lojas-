/* R-230 (10/12, Felipe): código visível no card, botão Entregar, Disparar código (cartão) e espelho ao vivo. */
module.exports = { casos: [
{ nome: 'R-230: código, Entregar, Disparar código e espelho', bug: 'código pouco visível; entrega escondida em Mudar status; espelho sem joia/pinça', rodar: async ({ t, ler }) => {
  const rp = ler('retirada-publica.js'), bv = ler('busca-vias.js'), po = ler('painel-ordens.html'), rt = ler('retirada-terceiro.js'), pv = ler('provador-ao-vivo.js'), ph = ler('provador.html');
  t.ok((rp.match(/border:2px solid #6b1f2f/g) || []).length === 2 && /\.rp-rot\{[^}]*color:#111 !important;background:#fff !important/.test(rp), 'código em quadro branco com números pretos');
  t.ok(/botaoExtra2/.test(bv) && /rotulo:'Entregar'/.test(po) && /async function entregarGuiado\(ord\)/.test(po) && /trocarStatusOrdem\(ord, 'entregue'/.test(po), 'botão Entregar usa o caminho da entrega');
  t.ok(/data-disp/.test(rt) && /Disparar código/.test(rt) && /texto:link/.test(rt), 'Disparar código manda só o cartão (link da via)');
  t.ok(/fecha\(cx, 'png'\)/.test(pv) && /pal\.addEventListener\('pointermove'/.test(pv) && /pecaManual/.test(pv) && /estado\.semDet = true/.test(pv), 'espelho: PNG sem IA, gestos na área toda, modo manual');
  t.ok(/function saidaCanvas/.test(ph) && /image\/png/.test(ph), 'provador mantém PNG transparente');
} },
] };
