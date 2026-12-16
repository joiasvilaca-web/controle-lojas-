/* R-201 — recorte por IA (máscara), aviso de foto usada, guia por tipo, popup e vídeos. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const V = require(path.join(RAIZ, 'provador-ao-vivo.js'));
module.exports = { casos: [
  { nome: 'máscara da IA: fica só o objeto tocado, caixa justa', bug: 'espelho ficava com recorte quadrado', rodar: async ({ t }) => {
    const w = 20, h = 20, d = new Uint8ClampedArray(w * h * 4).fill(255), m = new Uint8Array(w * h);
    for (let y = 6; y < 14; y++) for (let x = 6; x < 14; x++) m[y * w + x] = 255;
    const r = V.aplicarMascara(d, w, h, m, w, h, 0.5, 0.5);
    t.ok(r.ok && d[3] === 0 && d[(10 * w + 10) * 4 + 3] === 255, 'fora transparente, joia opaca');
    t.ok(r.x0 === 6 && r.x1 === 13 && r.y0 === 6 && r.y1 === 13, 'caixa justa');
  } },
  { nome: 'máscara que pega a foto toda ou nada é recusada (sem quadrado)', rodar: async ({ t }) => {
    const w = 10, h = 10, d = new Uint8ClampedArray(w * h * 4).fill(255);
    t.ok(V.aplicarMascara(d, w, h, new Uint8Array(w * h).fill(7), w, h, .5, .5).ok === false, 'tudo igual = recusa');
    const m = new Uint8Array(w * h); m[0] = 1;
    t.ok(V.aplicarMascara(d, w, h, m, w, h, .5, .5).ok === false, 'ponto fora da joia (quase nada de joia) = recusa');
  } },
  { nome: 'espelho: miniatura tocável, não desenha sem recorte, usa a IA com plano B', rodar: async ({ t }) => {
    const s = ler('provador-ao-vivo.js');
    t.ok(/magic_touch/.test(s) && /InteractiveSegmenter/.test(s) && /removerFundo\(im\.data/.test(s), 'IA + plano B do fundo liso');
    t.ok(/data-mini/.test(s) && /refazer\(p\)/.test(s), 'toque na miniatura refaz o recorte');
    t.ok(/!estado\.semCorte/.test(s), 'sem recorte não desenha');
    t.ok(!/fetch\(|XMLHttpRequest|localStorage|sessionStorage/i.test(s), 'nada sai do aparelho');
  } },
  { nome: 'api: detectar devolve usada e config devolve só vídeos https', rodar: async ({ t }) => {
    const s = ler('provador-api.ts');
    t.ok(/usada:\s*x\.usada === true/.test(s), 'campo usada');
    t.ok(/videosSeguros/.test(s) && /\^https:/.test(s) && /videos: videosSeguros\(cfg\)/.test(s), 'vídeos só https na config');
  } },
  { nome: 'página: popup 1x, guia por tipo, aviso de foto usada, joia recortada na IA', rodar: async ({ t }) => {
    const h = ler('provador.html');
    // 16/12 (Felipe, R-364): sem pergunta do vídeo ao abrir e sem botão "Como usar"
    t.ok(!/abrirIntro\(\); *\}/.test(h.replace(/function abrirIntro[\s\S]*?\n  \}/, '')) && !/id="btComo"/.test(h), 'sem pergunta do vídeo e sem botão Como usar');
    ['colar', 'brinco', 'anel', 'pulseira', 'relogio', 'piercing'].forEach(k => t.ok(new RegExp(k + ":'").test(h.slice(h.indexOf('var GUIA'))), 'guia de ' + k));
    t.ok(/id="guia"/.test(h) && /mesma posição da foto da joia/.test(h), 'guia na etapa da foto');
    t.ok(/if \(j\.usada\)/.test(h), 'aviso quando a joia está na pessoa');
    t.ok(/joiaParaIA\(\)\.then/.test(h), 'foto realista usa a joia recortada');
    t.ok(/\^https:/.test(h) && !/localStorage|sessionStorage/.test(h), 'vídeo só https; sem storage');
  } },
] };
