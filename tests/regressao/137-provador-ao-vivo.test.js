/* R-199 — Provador: espelho ao vivo (geometria, recorte do fundo, privacidade, ligação na página). */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const V = require(path.join(RAIZ, 'provador-ao-vivo.js'));
// rosto sintético 1000x1000: orelhas em (300,500) e (700,500), queixo (500,800)
const rosto = () => { const lm = Array.from({ length: 478 }, () => ({ x: .5, y: .5 })); lm[234] = { x: .3, y: .5 }; lm[454] = { x: .7, y: .5 }; lm[152] = { x: .5, y: .8 }; return lm; };
const mao = () => { const lm = Array.from({ length: 21 }, () => ({ x: .5, y: .5 })); lm[5] = { x: .4, y: .4 }; lm[17] = { x: .6, y: .4 }; lm[13] = { x: .55, y: .35 }; lm[14] = { x: .55, y: .25 }; lm[0] = { x: .5, y: .7 }; lm[9] = { x: .5, y: .4 }; return lm; };
module.exports = { casos: [
  { nome: 'brinco: dois, abaixo das orelhas e com largura proporcional ao rosto', rodar: async ({ t }) => {
    const p = V.geometria('brinco', rosto(), 1000, 1000);
    t.ok(p.length === 2, 'um brinco por orelha');
    t.ok(p[0].y > 500 && p[1].y > 500, 'abaixo da orelha');
    t.ok(Math.abs(p[0].larg - 0.13 * 400) < 1, 'largura = 13% da largura do rosto');
    t.ok(p[0].x > 300 && p[1].x < 700, 'um pouco para dentro do contorno');
  } },
  { nome: 'colar: abaixo do queixo, centrado, mais largo que o rosto pela metade', rodar: async ({ t }) => {
    const p = V.geometria('colar', rosto(), 1000, 1000);
    t.ok(p.length === 1 && Math.abs(p[0].x - 500) < 1 && p[0].y > 800, 'centrado abaixo do queixo');
    t.ok(p[0].larg > 300 && p[0].larg < 400, 'largura proporcional');
  } },
  { nome: 'rosto inclinado gira a joia junto', rodar: async ({ t }) => {
    const lm = rosto(); lm[454] = { x: .7, y: .6 };
    t.ok(Math.abs(V.geometria('colar', lm, 1000, 1000)[0].rot) > 0.1, 'rotação segue a inclinação');
  } },
  { nome: 'anel, pulseira e relógio na mão; sem pontos não desenha', rodar: async ({ t }) => {
    const a = V.geometria('anel', mao(), 1000, 1000)[0], pu = V.geometria('pulseira', mao(), 1000, 1000)[0], re = V.geometria('relogio', mao(), 1000, 1000)[0];
    t.ok(a && Math.abs(a.y - 300) < 1 && a.larg > 0, 'anel entre as juntas do dedo anelar');
    t.ok(pu && pu.y > 700 && pu.larg > re.larg, 'pulseira no pulso, mais larga que o relógio');
    t.ok(V.geometria('brinco', null, 1000, 1000).length === 0 && V.geometria('anel', [], 1000, 1000).length === 0, 'sem pontos, nada');
    t.ok(!V.suportado('piercing') && V.suportado('anel'), 'piercing segue pela foto');
  } },
  { nome: 'recorte tira o fundo liso e mantém a joia', rodar: async ({ t }) => {
    const w = 20, h = 20, d = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) { const o = (y * w + x) * 4; d[o] = 200; d[o + 1] = 150; d[o + 2] = 20; }
    const r = V.removerFundo(d, w, h);
    t.ok(r.ok && d[3] === 0, 'canto virou transparente');
    t.ok(d[(10 * w + 10) * 4 + 3] === 255, 'joia continua opaca');
    t.ok(r.x0 === 8 && r.x1 === 11 && r.y0 === 8 && r.y1 === 11, 'caixa justa na joia');
  } },
  { nome: 'fundo irregular não é mexido', rodar: async ({ t }) => {
    const w = 10, h = 10, d = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let i = 0; i < w * h; i++) { const v = i % 2 ? 0 : 255; d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; }
    t.ok(V.removerFundo(d, w, h).ok === false, 'sem recorte quando o fundo não é liso');
  } },
  { nome: 'privacidade e ligação na página', bug: 'foto/vídeo do cliente nunca sai do aparelho (R-182)', rodar: async ({ t }) => {
    const s = ler('provador-ao-vivo.js'), h = ler('provador.html');
    t.ok(!/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|supabase/i.test(s), 'o espelho não envia nada nem guarda');
    // 16/12 (Felipe, R-364): o botão "Espelho ao vivo" foi RETIRADO de todos os locais; o script continua só para o recorte da joia (ProvadorVivo.recortar)
    t.ok(!/id="btVivo"/.test(h) && /provador-ao-vivo\.js/.test(h) && /ProvadorVivo\.recortar/.test(h), 'sem botão de espelho; script ligado só para o recorte');
    t.ok(/getTracks\(\)\.forEach\(function \(t\) \{ t\.stop\(\)/.test(s), 'câmera desliga ao fechar');
    t.ok(/R-199/.test(ler('REGRAS.md')), 'regra escrita');
  } },
] };
