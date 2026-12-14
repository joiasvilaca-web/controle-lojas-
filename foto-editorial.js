/* R-326: acabamento editorial das fotos de joia (padrão de vitrine: ouro e prata de verdade, pedras vivas, chapa polida).
   Só mexe em COR e LUZ, pixel a pixel — nunca em forma (sem filtro de nitidez, sem distorção). Roda no navegador.
   FotoEditorial.realcar(imageData, { metal:'auto'|'ouro'|'prata', forca:0..1 })  /  FotoEditorial.luz(imageData) */
(function(g){
  function rgb2hsv(r, gg, b){ const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), d = mx - mn; let h = 0;
    if(d > 0){ if(mx === r) h = ((gg - b) / d) % 6; else if(mx === gg) h = (b - r) / d + 2; else h = (r - gg) / d + 4; h *= 60; if(h < 0) h += 360; }
    return [h, mx === 0 ? 0 : d / mx, mx / 255]; }
  function hsv2rgb(h, s, v){ const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c; let r = 0, g2 = 0, b = 0;
    if(h < 60){ r = c; g2 = x; } else if(h < 120){ r = x; g2 = c; } else if(h < 180){ g2 = c; b = x; } else if(h < 240){ g2 = x; b = c; } else if(h < 300){ r = x; b = c; } else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g2 + m) * 255), Math.round((b + m) * 255)]; }
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const curvaS = (v, k) => v + k * (smooth(v, 0, 1) - v);   // contraste em S (brilho de espelho nas chapas)
  const bell = (h, c, w) => { const d = Math.abs(h - c); return d >= w ? 0 : 0.5 * (1 + Math.cos(Math.PI * d / w)); };
  function realcar(img, o){
    o = o || {}; const k = clamp(o.forca == null ? 0.8 : o.forca, 0, 1), metal = o.metal || 'auto', d = img.data;
    for(let i = 0; i < d.length; i += 4){
      const r = d[i], gg = d[i + 1], b = d[i + 2]; if(d[i + 3] < 8) continue;
      if(r > 247 && gg > 247 && b > 247) continue;                       // fundo branco: não mexe
      let [h, s, v] = rgb2hsv(r, gg, b);
      const brilho = smooth(v, 0.25, 0.6);                                // sombras profundas ficam como estão
      const dourado = bell(h, 43, 24) * smooth(s, 0.16, 0.38) * brilho;   // ouro amarelo
      const prata = (1 - smooth(s, 0.06, 0.2)) * smooth(v, 0.28, 0.5);    // metal neutro (prata/ródio/aço)
      const rose = (h < 24 || h > 345) && s > 0.18 && s < 0.5 ? 0.6 * brilho : 0;   // ouro rosé: só dá brilho, mantém o tom
      const pedraCor = (metal === 'prata' ? 1 : 1) * smooth(s, 0.4, 0.62) * (1 - Math.max(bell(h, 43, 24), 0)) * (rose ? 0 : 1) * smooth(v, 0.18, 0.4);
      const brancaPedra = smooth(v, 0.86, 0.96) * (1 - smooth(s, 0.05, 0.14));
      if(metal !== 'prata' && dourado > 0){
        h += (43 - h) * 0.4 * dourado * k;                                // tom de ouro de verdade
        s = clamp(s + (0.74 - s) * 0.16 * dourado * k, 0, 1);
        v = curvaS(v, 0.5 * k * dourado) * (1 - 0) ;
      }
      if(metal !== 'ouro' && prata > 0){
        s *= 1 - 0.55 * prata * k;                                        // prata sem tom sujo
        v = curvaS(v, 0.6 * k * prata);                                   // polido e espelhado
      }
      if(rose > 0) v = curvaS(v, 0.35 * k * rose);
      if(pedraCor > 0){ s = clamp(s + 0.22 * (1 - s) * pedraCor * k, 0, 1); v = clamp(v + 0.06 * (1 - v) * pedraCor * k, 0, 1); }   // pedra colorida mais viva
      if(brancaPedra > 0 && metal !== 'ouro-puro'){ v = clamp(v + (1 - v) * 0.55 * brancaPedra * k, 0, 1); s *= 1 - 0.7 * brancaPedra * k; }   // pedra branca branca, com faísca
      const n = hsv2rgb(h, s, v); d[i] = n[0]; d[i + 1] = n[1]; d[i + 2] = n[2];
    }
    return img;
  }
  /* só iluminação: estica os níveis (1%–99%) e ajusta o meio-tom; não muda cor nem forma */
  function luz(img){
    const d = img.data, hist = new Uint32Array(256); let n = 0;
    for(let i = 0; i < d.length; i += 4){ if(d[i + 3] < 8) continue; hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++; n++; }
    if(!n) return img; let lo = 0, hi = 255, acc = 0;
    for(let t = 0; t < 256; t++){ acc += hist[t]; if(acc >= n * 0.01){ lo = t; break; } }
    acc = 0; for(let t = 255; t >= 0; t--){ acc += hist[t]; if(acc >= n * 0.01){ hi = t; break; } }
    if(hi - lo < 40){ lo = Math.max(0, lo - 10); hi = Math.min(255, hi + 10); }
    let soma = 0; for(let t = 0; t < 256; t++) soma += hist[t] * t; const media = soma / n / 255;
    const gama = clamp(Math.log(0.5) / Math.log(clamp((media * 255 - lo) / Math.max(1, hi - lo), 0.15, 0.85)), 0.7, 1.4);   // puxa o meio-tom para o centro, sem exagero
    const lut = new Uint8ClampedArray(256); for(let t = 0; t < 256; t++){ lut[t] = Math.round(255 * Math.pow(clamp((t - lo) / Math.max(1, hi - lo), 0, 1), 1 / gama)); }
    for(let i = 0; i < d.length; i += 4){ d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
    return img;
  }
  const api = { realcar, luz, _rgb2hsv: rgb2hsv };
  if(typeof module !== 'undefined' && module.exports) module.exports = api; else g.FotoEditorial = api;
})(typeof window !== 'undefined' ? window : globalThis);
