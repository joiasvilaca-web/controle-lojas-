/* provador-ao-vivo v1 (R-199) — espelho ao vivo do Provador (vilaca.app/provador).
   A câmera abre, o rosto/mão é lido NO APARELHO (MediaPipe) e a joia é colocada na hora, na proporção certa.
   A pessoa ajusta com o dedo (arrasta = move, pinça ou +/− = tamanho) e tira a foto.
   NADA é enviado para servidor e NADA é gravado: o vídeo e a foto ficam só no aparelho (R-182).
   Funções puras (geometria, removerFundo) ficam à parte para teste. */
(function (raiz) {
  'use strict';
  var MP_VER = '1.3.0';
  var MP_JS = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VER + '/vision_bundle.mjs';
  var MP_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VER + '/wasm';
  var MODELO_ROSTO = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  var MODELO_MAO = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  var MODELO_RECORTE = 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite';
  var TIPOS_ROSTO = { colar: 1, brinco: 1 };
  var TIPOS_MAO = { anel: 1, pulseira: 1, relogio: 1 };
  function suportado(tipo) { return !!(TIPOS_ROSTO[tipo] || TIPOS_MAO[tipo]); }

  // ───────── geometria (pura) ─────────
  // lm = lista de pontos {x,y} normalizados (0..1) do MediaPipe; vw/vh = tamanho do vídeo em pixels.
  // Devolve peças: { x, y, larg (px), rot (rad), ancora:'topo'|'centro', lado? } em pixels do vídeo (sem espelho).
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function geometria(tipo, lm, vw, vh) {
    if (!lm || !lm.length) return [];
    var P = function (i) { return { x: lm[i].x * vw, y: lm[i].y * vh }; };
    var out = [];
    if (TIPOS_ROSTO[tipo]) {
      if (lm.length < 455) return [];
      var esq = P(234), dir = P(454), queixo = P(152);
      var W = dist(esq, dir); if (!(W > 8)) return [];
      var roll = Math.atan2(dir.y - esq.y, dir.x - esq.x);
      var baixo = { x: -Math.sin(roll), y: Math.cos(roll) };      // "para baixo" na altura do rosto inclinado
      var lado = { x: Math.cos(roll), y: Math.sin(roll) };         // esquerda → direita do rosto
      if (tipo === 'brinco') {
        // lóbulo: abaixo e um pouco para dentro do contorno da orelha
        out.push({ x: esq.x + baixo.x * 0.22 * W + lado.x * 0.03 * W, y: esq.y + baixo.y * 0.22 * W + lado.y * 0.03 * W, larg: 0.13 * W, rot: roll, ancora: 'topo', lado: 'e' });
        out.push({ x: dir.x + baixo.x * 0.22 * W - lado.x * 0.03 * W, y: dir.y + baixo.y * 0.22 * W - lado.y * 0.03 * W, larg: 0.13 * W, rot: roll, ancora: 'topo', lado: 'd' });
      } else {
        out.push({ x: queixo.x + baixo.x * 0.5 * W, y: queixo.y + baixo.y * 0.5 * W, larg: 0.9 * W, rot: roll, ancora: 'topo' });
      }
      return out;
    }
    if (TIPOS_MAO[tipo]) {
      if (lm.length < 21) return [];
      var palma = dist(P(5), P(17)); if (!(palma > 8)) return [];
      if (tipo === 'anel') {
        var a = P(13), b = P(14);
        var ang = Math.atan2(b.y - a.y, b.x - a.x);
        out.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, larg: 0.3 * palma, rot: ang + Math.PI / 2, ancora: 'centro' });
        return out;
      }
      var pulso = P(0), meio = P(9);
      var dx = pulso.x - meio.x, dy = pulso.y - meio.y, n = Math.hypot(dx, dy) || 1;
      var avanco = tipo === 'relogio' ? 0.2 : 0.14;                 // sobe um pouco para o antebraço
      out.push({
        x: pulso.x + dx / n * avanco * palma, y: pulso.y + dy / n * avanco * palma,
        larg: (tipo === 'relogio' ? 0.8 : 0.95) * palma,
        rot: Math.atan2(dy, dx) - Math.PI / 2, ancora: 'centro'
      });
      return out;
    }
    return out;
  }

  // suaviza uma lista de peças contra a anterior (evita tremer)
  function suavizar(ant, nov, k) {
    if (!ant || ant.length !== nov.length) return nov;
    return nov.map(function (p, i) {
      var q = ant[i], m = function (a, b) { return a + (b - a) * k; };
      return { x: m(q.x, p.x), y: m(q.y, p.y), larg: m(q.larg, p.larg), rot: m(q.rot, p.rot), ancora: p.ancora, lado: p.lado };
    });
  }

  // ───────── recorte do fundo da joia (puro, em RGBA) ─────────
  // Tira o fundo liso ligado às bordas da foto (fotos de joia costumam ter fundo branco/liso). Devolve { ok, x0,y0,x1,y1 } da caixa útil.
  function removerFundo(d, w, h) {
    var i, n = 0, sr = 0, sg = 0, sb = 0, borda = [];
    function pega(x, y) { var o = (y * w + x) * 4; borda.push([d[o], d[o + 1], d[o + 2], d[o + 3]]); }
    for (i = 0; i < w; i++) { pega(i, 0); pega(i, h - 1); }
    for (i = 1; i < h - 1; i++) { pega(0, i); pega(w - 1, i); }
    borda.forEach(function (c) { if (c[3] < 250) return; n++; sr += c[0]; sg += c[1]; sb += c[2]; });
    if (!n) { return caixa(d, w, h, true); }                        // já transparente
    var mr = sr / n, mg = sg / n, mb = sb / n, v = 0;
    borda.forEach(function (c) { if (c[3] < 250) return; v += Math.abs(c[0] - mr) + Math.abs(c[1] - mg) + Math.abs(c[2] - mb); });
    v /= n;
    if (v > 60) return { ok: false, x0: 0, y0: 0, x1: w - 1, y1: h - 1 };   // fundo irregular: não mexe
    var TOL = 44, SUAVE = 30;
    var visto = new Uint8Array(w * h), fila = new Int32Array(w * h), ini = 0, fim = 0;
    function distC(p) { var o = p * 4; return Math.abs(d[o] - mr) + Math.abs(d[o + 1] - mg) + Math.abs(d[o + 2] - mb); }
    function entra(p) { if (visto[p]) return; var dd = distC(p); if (dd > TOL + SUAVE) return; visto[p] = 1; fila[fim++] = p; }
    for (i = 0; i < w; i++) { entra(i); entra((h - 1) * w + i); }
    for (i = 0; i < h; i++) { entra(i * w); entra(i * w + w - 1); }
    while (ini < fim) {
      var p = fila[ini++], x = p % w, y = (p / w) | 0;
      var dd = distC(p), o = p * 4;
      d[o + 3] = dd <= TOL ? 0 : Math.round(255 * (dd - TOL) / SUAVE);
      if (x > 0) entra(p - 1); if (x < w - 1) entra(p + 1); if (y > 0) entra(p - w); if (y < h - 1) entra(p + w);
    }
    return caixa(d, w, h, true);
  }
  function caixa(d, w, h, ok) {
    var x0 = w, y0 = h, x1 = -1, y1 = -1, x, y;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return { ok: false, x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
    return { ok: ok, x0: x0, y0: y0, x1: x1, y1: y1 };
  }
  // R-201: aplica a máscara da IA (quem tem o mesmo valor do ponto tocado é a joia). Puro, em RGBA.
  function aplicarMascara(d, w, h, mask, mw, mh, px, py) {
    var mx = Math.min(mw - 1, Math.max(0, Math.round(px * (mw - 1)))), my = Math.min(mh - 1, Math.max(0, Math.round(py * (mh - 1))));
    var fg = mask[my * mw + mx], x, y, dentro = 0;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var m = mask[Math.min(mh - 1, Math.floor(y * mh / h)) * mw + Math.min(mw - 1, Math.floor(x * mw / w))] === fg;
      d[(y * w + x) * 4 + 3] = m ? 255 : 0; if (m) dentro++;
    }
    var cob = dentro / (w * h);
    if (cob < 0.02 || cob > 0.92) return { ok: false, cob: cob, x0: 0, y0: 0, x1: w - 1, y1: h - 1 };   // pegou nada ou a foto toda
    var c = caixa(d, w, h, true); c.cob = cob; return c;
  }
  function segmentadorIA() {
    if (!cache.seg) cache.seg = carregarMP().then(function (o) {
      var opc = function (del) { return { baseOptions: { modelAssetPath: MODELO_RECORTE, delegate: del }, outputCategoryMask: true, outputConfidenceMasks: false }; };
      return o.m.InteractiveSegmenter.createFromOptions(o.f, opc('GPU')).catch(function () { return o.m.InteractiveSegmenter.createFromOptions(o.f, opc('CPU')); });
    });
    return cache.seg;
  }
  function recortarIA(canvas, w, h, ponto) {      // → máscara aplicada no canvas, ou null
    return segmentadorIA().then(function (seg) {
      return new Promise(function (ok) {
        var feito = false, fim = function (v) { if (!feito) { feito = true; ok(v); } };
        setTimeout(function () { fim(null); }, 12000);
        try {
          seg.segment(canvas, { keypoint: { x: ponto.x, y: ponto.y } }, function (r) {
            try {
              var m = r && r.categoryMask; if (!m) return fim(null);
              var arr = m.getAsUint8Array(), g = canvas.getContext('2d'), im = g.getImageData(0, 0, w, h);
              var c = aplicarMascara(im.data, w, h, arr, m.width, m.height, ponto.x, ponto.y);
              if (c.ok) g.putImageData(im, 0, 0);
              try { m.close(); } catch (e) {}
              fim(c.ok ? c : null);
            } catch (e) { fim(null); }
          });
        } catch (e) { fim(null); }
      });
    }).catch(function () { return null; });
  }
  // navegador: Promise<canvas com a joia sem fundo, justa à caixa>. ponto = onde a pessoa tocou na joia (padrão: centro).
  // _semFundo = true quando recortou (IA ou fundo liso); false = não deu: NÃO desenhar quadrado.
  function recortar(src, ponto) {
    ponto = ponto || { x: 0.5, y: 0.5 };
    return new Promise(function (ok, falha) {
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
        var w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
        function fecha(r, via) {
          var bw = r.x1 - r.x0 + 1, bh = r.y1 - r.y0 + 1;
          var c2 = document.createElement('canvas'); c2.width = bw; c2.height = bh;
          c2.getContext('2d').drawImage(c, r.x0, r.y0, bw, bh, 0, 0, bw, bh);
          c2._semFundo = !!r.ok; c2._via = via; ok(c2);
        }
        // R-230: foto já recortada (fundo transparente) — usa como está, sem IA (a IA trocaria o recorte pelo fundo)
        var a0 = g.getImageData(0, 0, w, h), tr = 0, tot = 0; for (var q = 3; q < a0.data.length; q += 16) { tot++; if (a0.data[q] < 200) tr++; }
        if (tot && tr / tot > 0.05) { var cx = caixa(a0.data, w, h, true); if (cx.ok) return fecha(cx, 'png'); }
        recortarIA(c, w, h, ponto).then(function (r) {
          if (r) return fecha(r, 'ia');
          g.drawImage(img, 0, 0, w, h);                       // IA falhou: volta à foto original e tenta fundo liso
          var im = g.getImageData(0, 0, w, h), r2 = removerFundo(im.data, w, h);
          if (r2.ok) g.putImageData(im, 0, 0);
          fecha(r2, r2.ok ? 'cor' : 'nenhum');
        });
      };
      img.onerror = falha; img.src = src;
    });
  }

  // ───────── MediaPipe (carrega só quando abre o espelho) ─────────
  var cache = {};
  function carregarMP() {
    if (!cache.mp) cache.mp = import(MP_JS).then(function (m) { return m.FilesetResolver.forVisionTasks(MP_WASM).then(function (f) { return { m: m, f: f }; }); });
    return cache.mp;
  }
  function criar(tipo) {
    var mao = !!TIPOS_MAO[tipo], chave = mao ? 'mao' : 'rosto';
    if (!cache[chave]) cache[chave] = carregarMP().then(function (o) {
      var opc = function (del) {
        var base = { baseOptions: { modelAssetPath: mao ? MODELO_MAO : MODELO_ROSTO, delegate: del }, runningMode: 'VIDEO' };
        if (mao) base.numHands = 1; else base.numFaces = 1;
        return base;
      };
      var C = mao ? o.m.HandLandmarker : o.m.FaceLandmarker;
      return C.createFromOptions(o.f, opc('GPU')).catch(function () { return C.createFromOptions(o.f, opc('CPU')); });
    });
    return cache[chave];
  }

  // ───────── tela do espelho ─────────
  var CSS = '.pva{position:fixed;inset:0;z-index:9999;background:#000;display:flex;flex-direction:column;color:#fff;font-family:inherit}' +
    '.pva .topo{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;gap:8px}' +
    '.pva .topo b{font-size:15px;font-weight:600}' +
    '.pva button{font:inherit;border:0;border-radius:999px;background:rgba(255,255,255,.16);color:#fff;min-width:48px;min-height:48px;padding:0 16px;font-size:16px}' +
    '.pva .pal{flex:1;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden;touch-action:none}' +
    '.pva canvas{max-width:100%;max-height:100%;touch-action:none}' +
    '.pva .dica{position:absolute;left:12px;right:12px;bottom:10px;text-align:center;font-size:14px;background:rgba(0,0,0,.55);border-radius:12px;padding:8px 10px}' +
    '.pva .base{display:flex;justify-content:center;align-items:center;gap:14px;padding:12px 14px calc(14px + env(safe-area-inset-bottom))}' +
    '.pva .foto{width:72px;height:72px;min-width:72px;background:#fff;border:5px solid #c9a24a;padding:0}' +
    '.pva .mini{position:absolute;z-index:3;top:64px;left:12px;width:84px;background:rgba(255,255,255,.92);border-radius:12px;padding:4px;line-height:0;touch-action:none}' +
    '.pva .mini img{width:100%;max-height:96px;object-fit:contain;border-radius:8px}' +
    '.pva .mini i{position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;border:2px solid #0b6b4f;border-radius:50%;background:rgba(11,107,79,.25);pointer-events:none}' +
    '.pva video{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}';

  function abrir(o) {
    // o = { joia: src dataURL, tipo, titulo?, aoCapturar(foto), aoFechar?() }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('Seu aparelho não deixa abrir a câmera aqui.'));
    if (!suportado(o.tipo)) return Promise.reject(new Error('Esse tipo de joia usa a foto.'));
    if (!document.getElementById('pva-css')) { var s = document.createElement('style'); s.id = 'pva-css'; s.textContent = CSS; document.head.appendChild(s); }
    var raizEl = document.createElement('div'); raizEl.className = 'pva';
    raizEl.innerHTML = '<div class="topo"><button type="button" data-x aria-label="Fechar">✕</button><b>Espelho ao vivo</b><button type="button" data-vira aria-label="Virar câmera">⟲</button></div>' +
      '<div class="mini" data-mini title="Toque na joia para o recorte"><img alt="Sua joia"><i data-mira></i></div><div class="pal"><video playsinline muted autoplay></video><canvas></canvas><div class="dica" data-dica>Abrindo a câmera…</div></div>' +
      '<div class="base"><button type="button" data-menos aria-label="Diminuir">−</button><button type="button" class="foto" data-foto aria-label="Tirar foto"></button><button type="button" data-mais aria-label="Aumentar">+</button></div>';
    document.body.appendChild(raizEl);
    var $ = function (q) { return raizEl.querySelector(q); };
    var video = $('video'), cv = $('canvas'), g = cv.getContext('2d'), dica = $('[data-dica]');
    var estado = { viva: true, facing: 'user', stream: null, joia: null, lm: null, pecas: null, ultimo: 0, adj: { dx: 0, dy: 0, k: 1 }, det: null, ts: -1 };

    function fim() {
      if (!estado.viva) return;
      estado.viva = false;
      if (estado.stream) estado.stream.getTracks().forEach(function (t) { t.stop(); });
      if (raizEl.parentNode) raizEl.parentNode.removeChild(raizEl);
      if (o.aoFechar) o.aoFechar();
    }
    function msg(t) { dica.textContent = t || ''; dica.style.display = t ? 'block' : 'none'; }
    function ligarCamera() {
      if (estado.stream) estado.stream.getTracks().forEach(function (t) { t.stop(); });
      return navigator.mediaDevices.getUserMedia({ video: { facingMode: estado.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }).then(function (s) {
        estado.stream = s; video.srcObject = s;
        return video.play().catch(function () {});
      });
    }
    function espelhado() { return estado.facing === 'user'; }

    function desenhar() {
      if (!estado.viva) return;
      requestAnimationFrame(desenhar);
      var vw = video.videoWidth, vh = video.videoHeight;
      if (!vw || !vh) return;
      if (cv.width !== vw || cv.height !== vh) { cv.width = vw; cv.height = vh; }
      var esp = espelhado();
      g.save(); if (esp) { g.translate(vw, 0); g.scale(-1, 1); } g.drawImage(video, 0, 0, vw, vh); g.restore();
      if (estado.det && estado.joia && video.currentTime !== estado.ultimo) {
        estado.ultimo = video.currentTime;
        var ts = performance.now(); if (ts <= estado.ts) ts = estado.ts + 1; estado.ts = ts;
        try {
          var r = estado.det.detectForVideo(video, ts);
          var pts = (r.faceLandmarks && r.faceLandmarks[0]) || (r.landmarks && r.landmarks[0]) || null;
          estado.lm = pts;
          var nov = pts ? geometria(o.tipo, pts, vw, vh) : [];
          estado.pecas = nov.length ? suavizar(estado.pecas, nov, 0.55) : null;
          estado.semRosto = nov.length ? 0 : (estado.semRosto || 0) + 1;
        } catch (e) { estado.pecas = null; }
      }
      var manual = estado.joia && !estado.semCorte && !estado.pecas && (estado.semDet || (estado.semRosto || 0) > 45);
      if (manual) {
        if (!estado.pecaManual) estado.pecaManual = { x: vw / 2, y: vh * (TIPOS_ROSTO[o.tipo] ? 0.62 : 0.5), larg: vw * (o.tipo === 'colar' ? 0.5 : 0.28), rot: 0, ancora: 'centro', manual: true };
        msg(estado.tocou ? '' : 'Não achei ' + (TIPOS_MAO[o.tipo] ? 'a mão' : 'o rosto') + ': arraste a joia até o lugar · pinça ou +/− muda o tamanho');
        peca(estado.pecaManual, vw, false);
      } else if (estado.pecas && estado.joia && !estado.semCorte) {
        msg(estado.tocou ? '' : 'Fique na mesma posição da foto da joia · arraste para mover · pinça ou +/− muda o tamanho');
        estado.pecas.forEach(function (p) { peca(p, vw, esp); });
      } else if (estado.det) {
        msg(TIPOS_MAO[o.tipo] ? 'Mostre a mão para a câmera, com os dedos abertos.' : 'Mostre o rosto de frente, com boa luz.');
      }
    }
    function peca(p, vw, esp) {
      var J = estado.joia, k = estado.adj.k;
      var larg = p.larg * k, alt = larg * J.height / J.width;
      var x = (esp ? vw - p.x : p.x) + estado.adj.dx * vw, y = p.y + estado.adj.dy * vw;
      var rot = esp ? -p.rot : p.rot;
      if (p.ancora === 'topo' && !p.manual) { var vh2 = cv.height; if (y + alt > vh2 * 0.98) y = Math.max(alt * 0.1, vh2 * 0.98 - alt); }   // R-230: o pingente não some embaixo
      g.save(); g.translate(x, y); g.rotate(rot);
      if (p.lado === 'd') g.scale(-1, 1);                           // brinco da direita espelhado (par)
      if (p.ancora === 'topo') g.drawImage(J, -larg / 2, 0, larg, alt); else g.drawImage(J, -larg / 2, -alt / 2, larg, alt);
      g.restore();
    }

    // arrastar / pinçar
    var ptrs = {}, base = null, pal = $('.pal');
    function cvXY(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; }
    pal.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('[data-mini]')) return; try { pal.setPointerCapture(e.pointerId); } catch (x) {} ptrs[e.pointerId] = cvXY(e); base = null; estado.tocou = true; });
    pal.addEventListener('pointermove', function (e) {
      if (!ptrs[e.pointerId]) return;
      var ant = ptrs[e.pointerId], atual = cvXY(e), ids = Object.keys(ptrs);
      var ar = cv.height / cv.width;
      if (ids.length === 1) { estado.adj.dx += atual.x - ant.x; estado.adj.dy += (atual.y - ant.y) * ar; }
      else if (ids.length >= 2) {
        var outro = ptrs[ids.filter(function (i) { return i != e.pointerId; })[0]];
        var d0 = Math.hypot((ant.x - outro.x), (ant.y - outro.y) * ar), d1 = Math.hypot((atual.x - outro.x), (atual.y - outro.y) * ar);
        if (d0 > 0.01) estado.adj.k = Math.max(0.3, Math.min(3, estado.adj.k * d1 / d0));
      }
      ptrs[e.pointerId] = atual;
    });
    function solta(e) { delete ptrs[e.pointerId]; }
    pal.addEventListener('pointerup', solta); pal.addEventListener('pointercancel', solta); pal.addEventListener('lostpointercapture', solta);
    pal.addEventListener('wheel', function (e) { e.preventDefault(); estado.adj.k = Math.max(0.3, Math.min(3, estado.adj.k * (e.deltaY < 0 ? 1.08 : 1 / 1.08))); }, { passive: false });
    $('[data-mais]').onclick = function () { estado.adj.k = Math.min(3, estado.adj.k * 1.12); };
    $('[data-menos]').onclick = function () { estado.adj.k = Math.max(0.3, estado.adj.k / 1.12); };
    $('[data-x]').onclick = fim;
    $('[data-vira]').onclick = function () { estado.facing = estado.facing === 'user' ? 'environment' : 'user'; ligarCamera().catch(function () { msg('Não consegui virar a câmera.'); }); };
    $('[data-foto]').onclick = function () {
      var d = cv.toDataURL('image/jpeg', 0.92);
      var foto = { mime: 'image/jpeg', base64: d.split(',')[1], src: d };
      fim(); o.aoCapturar(foto);
    };

    msg('Abrindo a câmera…');
    var mini = $('[data-mini]'), miniImg = mini.querySelector('img'), mira = mini.querySelector('[data-mira]');
    miniImg.src = o.joia;
    function posMira(p) { var r = miniImg.getBoundingClientRect(), m = mini.getBoundingClientRect(); mira.style.left = (r.left - m.left + p.x * r.width) + 'px'; mira.style.top = (r.top - m.top + p.y * r.height) + 'px'; }
    function refazer(p) {
      estado.joia = null; estado.semCorte = false; msg('Recortando a joia…');
      return recortar(o.joia, p).then(function (c) { estado.joia = c; estado.semCorte = !c._semFundo; posMira(p); if (estado.semCorte) msg('Não consegui separar a joia. Toque nela na miniatura ao lado, ou use uma foto da joia solta.'); });
    }
    miniImg.addEventListener('load', function () { posMira(estado.ponto || { x: .5, y: .5 }); });
    mini.addEventListener('click', function (e) {
      var r = miniImg.getBoundingClientRect(); if (!r.width) return;
      var p = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
      estado.ponto = p; refazer(p);
    });
    estado.ponto = { x: .5, y: .5 };
    var pronta = recortar(o.joia, estado.ponto).then(function (c) { estado.joia = c; estado.semCorte = !c._semFundo; posMira(estado.ponto); });
    return ligarCamera().then(function () {
      desenhar(); msg('Preparando o espelho…');
      return Promise.all([pronta, criar(o.tipo).then(function (det) { estado.det = det; }).catch(function () { estado.semDet = true; })]);
    }).then(function () { msg(estado.semCorte ? 'Não consegui separar a joia. Toque nela na miniatura ao lado, ou use uma foto da joia solta.' : ''); }).catch(function (e) {
      var m = (e && e.name === 'NotAllowedError') ? 'Permita o uso da câmera para usar o espelho.' : 'Não consegui abrir o espelho agora. Use a foto.';
      fim(); throw new Error(m);
    });
  }

  var API = { aplicarMascara: aplicarMascara, abrir: abrir, suportado: suportado, geometria: geometria, suavizar: suavizar, removerFundo: removerFundo, recortar: recortar };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  raiz.ProvadorVivo = API;
})(typeof window !== 'undefined' ? window : globalThis);
