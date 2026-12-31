/* Estúdio de vídeo: fundos, elementos, animações, transições, efeitos e trilha prontos.
 * A IA descreve cenas; aqui elas viram desenho. Tolerante: opção desconhecida cai no padrão em vez de quebrar. */
self.VideoKit = (function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, p) => a + (b - a) * p;
  const n = (x, d) => (x != null && x !== '' && Number.isFinite(+x) ? +x : d), arr = x => (Array.isArray(x) ? x : x == null ? [] : [x]);
  const rnd = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const out3 = p => 1 - Math.pow(1 - p, 3), io = p => (p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2), back = p => 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2);
  const bounce = p => { const k = 7.5625, d = 2.75; if (p < 1 / d) return k * p * p; if (p < 2 / d) return k * (p -= 1.5 / d) * p + .75; if (p < 2.5 / d) return k * (p -= 2.25 / d) * p + .9375; return k * (p -= 2.625 / d) * p + .984375; };
  const elastic = p => (p <= 0 ? 0 : p >= 1 ? 1 : Math.pow(2, -10 * p) * Math.sin((p * 10 - .75) * TAU / 3) + 1);
  const PAL = {
    neon: ['#0b0620', '#3a0ca3', '#f72585', '#4cc9f0', '#ffffff'], sunset: ['#2b0f3a', '#b5305d', '#ff9e5e', '#ffd166', '#fff7ee'], ocean: ['#04182f', '#0b5c8a', '#2ec4d6', '#b8f2e6', '#ffffff'],
    forest: ['#0b1f17', '#1e5b3a', '#8fd14f', '#f4e285', '#ffffff'], fire: ['#1a0505', '#8f1d14', '#ff6b1a', '#ffd23f', '#ffffff'], candy: ['#ff8fc7', '#a78bfa', '#ffffff', '#ffe066', '#2b1640'],
    gold: ['#0f0d0a', '#3a2c12', '#e6b84c', '#fff1c9', '#ffffff'], mono: ['#0c0c0e', '#2a2a30', '#ffffff', '#8f8f99', '#ffffff'], clean: ['#f6f7fb', '#dfe5f5', '#3b5bfd', '#ff7a59', '#15182b'], tech: ['#050b14', '#0a2a43', '#00e5a8', '#38bdf8', '#e8fbff'],
  };
  const palette = p => { const l = Array.isArray(p) && p.length >= 2 ? p.map(String) : PAL[p] || PAL.neon; return { bg: l[0], bg2: l[1], a: l[2] || l[1], b: l[3] || l[2] || l[1], tx: l[4] || (lum(l[0]) > .55 ? '#15182b' : '#ffffff'), all: l }; };
  function rgb(h) { const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})/i.exec(String(h)); if (!m) return [128, 128, 128]; let s = m[1]; if (s.length === 3) s = s.replace(/./g, '$&$&'); return [0, 2, 4].map(i => parseInt(s.substr(i, 2), 16)); }
  const lum = h => { const [r, g, b] = rgb(h); return (r * .299 + g * .587 + b * .114) / 255; }, rgba = (h, a) => { const [r, g, b] = rgb(h); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; };

  /* ---------- fundos ---------- */
  function background(c, e, sc, t) {
    const { w, h, U } = e, P = sc.P, b = typeof sc.bg === 'string' ? (/^#|^rgb/.test(sc.bg) ? { type: 'solid', color: sc.bg } : { type: sc.bg }) : sc.bg || {}, k = b.type || (b.src ? 'media' : 'gradient');
    const cs = arr(b.colors).length > 1 ? arr(b.colors) : [P.bg, P.bg2], A = b.color || P.a, sp = n(b.speed, 1); t *= sp;
    const base = (x, y) => { const a = t * .15 + .8, g = c.createLinearGradient(w / 2 - Math.cos(a) * w * .6, h / 2 - Math.sin(a) * h * .6, w / 2 + Math.cos(a) * w * .6, h / 2 + Math.sin(a) * h * .6); cs.forEach((q, i) => g.addColorStop(i / (cs.length - 1), q)); c.fillStyle = g; c.fillRect(0, 0, w, h); };
    if (k === 'solid') { c.fillStyle = b.color || cs[0]; c.fillRect(0, 0, w, h); return; }
    if (b.src) {
      c.fillStyle = P.bg; c.fillRect(0, 0, w, h); const im = e.media(b, sc, t / sp), z = 1.04 + n(b.zoom, .12) * clamp(t / sp / sc.dur);
      if (im) { cover(c, im, 0, 0, w, h, z, Math.sin(t * .2) * .3); }
      const d = n(b.dim, .35); if (d > 0) { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,' + d * .8 + ')'); g.addColorStop(.45, 'rgba(0,0,0,' + d * .55 + ')'); g.addColorStop(1, 'rgba(0,0,0,' + Math.min(1, d * 1.5) + ')'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
      return;
    }
    base();
    c.save();
    if (k === 'aurora' || k === 'mesh' || k === 'gradient' && b.blobs) { c.globalCompositeOperation = 'screen'; for (let i = 0; i < 5; i++) blob(c, w * (.5 + .45 * Math.sin(t * .35 + i * 1.9)), h * (.5 + .42 * Math.cos(t * .28 + i * 2.4)), Math.max(w, h) * (.34 + .08 * Math.sin(t * .5 + i)), P.all[1 + i % Math.max(1, Math.min(3, P.all.length - 1))], .55); }
    else if (k === 'bokeh') { c.globalCompositeOperation = 'screen'; for (let i = 0; i < 26; i++) { const r = (40 + rnd(i) * 130) * U; blob(c, (rnd(i + 50) * 1.2 - .1 + Math.sin(t * .3 + i) * .03) * w, ((rnd(i + 90) - t * .03 * (1 + rnd(i))) % 1 + 1) % 1 * (h + r * 2) - r, r, i % 2 ? P.a : P.b, .28 + .15 * Math.sin(t + i)); } }
    else if (k === 'stars' || k === 'warp') { c.lineCap = 'round'; for (let i = 0; i < 160; i++) { const z = ((rnd(i) - t * (k === 'warp' ? .55 : .06)) % 1 + 1) % 1, a = rnd(i + 200) * TAU, q = (.05 + rnd(i + 400)) * Math.max(w, h) * .32, r = q / (z + .08), r2 = q / (z + .08 + (k === 'warp' ? .05 : .002)); c.strokeStyle = rgba(i % 5 ? '#ffffff' : P.a, clamp((1 - z) * 1.2)); c.lineWidth = (1 + (1 - z) * 4) * U; c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * r2, h / 2 + Math.sin(a) * r2); c.lineTo(w / 2 + Math.cos(a) * r + .1, h / 2 + Math.sin(a) * r); c.stroke(); } }
    else if (k === 'synth' || k === 'grid') {
      const hz = h * .56; blob(c, w / 2, hz, w * .7, P.a, .5); const R = Math.min(w, h) * .24, sg = c.createLinearGradient(0, hz - R * 1.5, 0, hz); sg.addColorStop(0, P.b); sg.addColorStop(1, P.a); c.save(); c.beginPath(); c.rect(0, 0, w, hz); c.clip(); c.fillStyle = sg; c.beginPath(); c.arc(w / 2, hz - R * .35, R, 0, TAU); c.fill(); c.fillStyle = P.bg; for (let i = 0; i < 6; i++) c.fillRect(0, hz - R * .75 + i * R * .17 + (t * 12 * U) % (R * .17), w, (2 + i * 2.2) * U); c.restore();
      c.fillStyle = P.bg; c.fillRect(0, hz, w, h - hz); c.strokeStyle = rgba(P.a, .8); c.lineWidth = 3 * U; c.beginPath(); for (let i = 0; i < 16; i++) { const y = hz + (h - hz) * Math.pow((i + (t * 1.2) % 1) / 16, 2.4); c.moveTo(0, y); c.lineTo(w, y); } for (let i = -14; i <= 14; i++) { c.moveTo(w / 2 + i * w * .045, hz); c.lineTo(w / 2 + i * w * .42, h); } c.stroke();
    }
    else if (k === 'rays') { c.translate(w / 2, h * n(b.y, .5)); c.rotate(t * .12); c.fillStyle = rgba(A, .2); for (let i = 0; i < 14; i++) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, w + h, i * TAU / 14, i * TAU / 14 + TAU / 28); c.fill(); } }
    else if (k === 'waves') { for (let i = 0; i < 4; i++) { c.fillStyle = rgba(i % 2 ? P.a : P.b, .22 + i * .07); c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= 24; x++) c.lineTo(x / 24 * w, h * (.6 + i * .09) + Math.sin(x * .45 + t * (1 + i * .25) + i * 1.7) * h * .035 + Math.sin(x * .17 - t * .6) * h * .03); c.lineTo(w, h); c.fill(); } }
    else if (k === 'dots') { const s = 90 * U; for (let y = 0, j = 0; y < h + s; y += s, j++) for (let x = 0, i = 0; x < w + s; x += s, i++) { const r = (4 + 9 * (.5 + .5 * Math.sin(t * 2 - Math.hypot(x - w / 2, y - h / 2) / (150 * U)))) * U; c.fillStyle = rgba(A, .4); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } }
    else if (k === 'tunnel') { c.translate(w / 2, h / 2); for (let i = 14; i >= 0; i--) { const z = (i + 1 - (t * 1.4) % 1) / 14, s = Math.pow(1 - z, 2) * Math.max(w, h) * 1.3; if (s < 1) continue; c.save(); c.rotate(z * 2 + t * .25); c.strokeStyle = rgba(i % 2 ? P.a : P.b, clamp(1 - z)); c.lineWidth = (2 + 14 * (1 - z)) * U; rr(c, -s / 2, -s / 2, s, s, s * .15); c.stroke(); c.restore(); } }
    else if (k === 'particles' || k === 'gradient') { const N = k === 'gradient' ? 14 : 70; for (let i = 0; i < N; i++) { const y = ((rnd(i) - t * (.03 + rnd(i + 9) * .06)) % 1 + 1) % 1; c.fillStyle = rgba(i % 3 ? P.tx : A, .1 + .4 * rnd(i + 33) * (k === 'gradient' ? .5 : 1)); c.beginPath(); c.arc((rnd(i + 70) + Math.sin(t * .7 + i) * .02) * w, y * h, (2 + rnd(i + 20) * 8) * U, 0, TAU); c.fill(); } }
    c.restore();
  }
  function blob(c, x, y, r, col, a) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  function rr(c, x, y, w, h, r) { c.beginPath(); r = Math.min(r, w / 2, h / 2); if (c.roundRect) c.roundRect(x, y, w, h, Math.max(0, r)); else c.rect(x, y, w, h); }
  function cover(c, im, x, y, w, h, z = 1, px = 0) { const s = Math.max(w / im.width, h / im.height) * z, iw = im.width * s, ih = im.height * s; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.drawImage(im, x + (w - iw) / 2 + px * (iw - w) / 2, y + (h - ih) / 2, iw, ih); c.restore(); }

  /* ---------- texto ---------- */
  const SIZE = { title: 132, big: 230, subtitle: 72, text: 66, caption: 46, quote: 78, badge: 44, cta: 58, counter: 230, list: 66, code: 40, emoji: 220, card: 56 };
  const font = (e, it, s) => (it.italic ? 'italic ' : '') + n(it.weight, { title: 800, big: 900, counter: 900, badge: 700, cta: 700, quote: 600 }[it.type] || 600) + ' ' + s + 'px Figtree, Roboto, "Noto Color Emoji", sans-serif';
  function wrap(c, str, max) { const L = []; String(str == null ? '' : str).split('\n').forEach(par => { let l = []; const wd = par.split(/\s+/).filter(Boolean); let cur = 0; const sp = c.measureText(' ').width; let hi = false; wd.forEach(raw => { let w0 = raw; if (w0[0] === '*') { hi = true; w0 = w0.slice(1); } const end = /\*([.,!?:;…]*)$/.exec(w0), q = { hi }; if (end) { w0 = w0.replace(/\*([.,!?:;…]*)$/, '$1'); } q.s = w0; q.w = c.measureText(w0).width; if (end) hi = false; if (cur && cur + sp + q.w > max) { L.push(l); l = []; cur = 0; } cur += (cur ? sp : 0) + q.w; l.push(q); }); L.push(l); }); return { L, sp: c.measureText(' ').width }; }
  function layoutText(c, e, it, s, max, maxH) {
    for (let i = 0; i < 14; i++) { c.font = font(e, it, s); const q = wrap(c, it.text, max), widest = Math.max(1, ...q.L.map(l => l.reduce((a, w) => a + w.w, 0) + q.sp * Math.max(0, l.length - 1))), lh = s * n(it.lineHeight, 1.16), H = q.L.length * lh; if ((widest <= max * 1.01 && H <= maxH) || s < 26 * e.U) return { ...q, s, lh, w: widest, h: H }; s *= .9; }
  }
  function drawText(c, e, it, q, x, y, t, P) {
    c.font = font(e, it, q.s); c.textBaseline = 'middle'; c.textAlign = 'left'; const al = it.align || 'center', mode = it.in, fx = arr(it.fx), col = it.color || (it.onMedia ? '#ffffff' : P.tx), hi = it.accent || (lum(P.a) < .3 && lum(P.bg) < .4 ? P.b : P.a), total = q.L.reduce((a, l) => a + l.length, 0); let k = 0, ch = 0;
    const chars = Math.floor(t * n(it.cps, 24));
    q.L.forEach((l, i) => {
      const lw = l.reduce((a, w) => a + w.w, 0) + q.sp * Math.max(0, l.length - 1); let xx = al === 'left' ? x - q.w / 2 : al === 'right' ? x + q.w / 2 - lw : x - lw / 2; const yy = y - q.h / 2 + (i + .5) * q.lh;
      l.forEach(w => {
        c.save(); let s = w.s, a = 1, dx = 0, dy = 0, sc = 1, ro = 0; const d = n(it.stagger, Math.min(.09, 1.1 / Math.max(1, total)));
        if (mode === 'words' || mode === 'pop-words' || mode === 'wave') { const p = clamp((t - k * d) / .4); a = clamp(p * 2); if (mode === 'pop-words') sc = back(p); else dy = (1 - out3(p)) * q.s * .7; if (mode === 'wave') dy += Math.sin(t * 5 + k * .7) * q.s * .06; if (mode === 'words') ro = (1 - out3(p)) * .06; }
        if (mode === 'type') { s = s.slice(0, Math.max(0, chars - ch)); }
        if (mode === 'chars') { const p = clamp((t - ch * .025) / .3); a = p; dy = (1 - out3(p)) * -q.s * .5; }
        ch += w.s.length + 1; k++;
        c.globalAlpha *= a; c.translate(xx + w.w / 2 + dx, yy + dy); if (ro) c.rotate(ro); if (sc !== 1) c.scale(sc, sc); const X = -w.w / 2, C = w.hi ? hi : Array.isArray(col) ? null : col;
        if (s) {
          if (fx.includes('glow') || fx.includes('neon')) { c.shadowColor = w.hi ? hi : it.glow || P.a; c.shadowBlur = q.s * .35; }
          else if (fx.includes('shadow') || it.onMedia) { c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = q.s * .14; c.shadowOffsetY = q.s * .05; }
          if (fx.includes('3d')) { c.fillStyle = rgba(P.bg2, 1); for (let z = 7; z > 0; z--) c.fillText(s, X + z * q.s * .011, z * q.s * .011); }
          if (fx.includes('outline')) { c.lineJoin = 'round'; c.lineWidth = q.s * .14; c.strokeStyle = it.stroke || '#000'; c.lineWidth = q.s * (it.stroke ? .24 : .14); c.strokeText(s, X, 0); }
          if (C) c.fillStyle = C; else { const g = c.createLinearGradient(x - q.w / 2 - xx - w.w / 2, 0, x + q.w / 2 - xx - w.w / 2, 0); col.forEach((z, m) => g.addColorStop(m / Math.max(1, col.length - 1), z)); c.fillStyle = g; }
          if (fx.includes('hollow')) { c.lineWidth = q.s * .035; c.strokeStyle = C || col[0]; c.strokeText(s, X, 0); } else c.fillText(s, X, 0);
          if (fx.includes('glitch') && Math.sin(t * 17) > .55) { c.globalAlpha *= .75; c.globalCompositeOperation = 'screen'; c.fillStyle = '#ff0050'; c.fillText(s, X - q.s * .05, 0); c.fillStyle = '#00e5ff'; c.fillText(s, X + q.s * .05, q.s * .02); }
        }
        c.restore(); xx += w.w + q.sp;
      });
    });
    if (it.underline) { const p = out3(clamp((t - .35) / .5)); c.fillStyle = hi; rr(c, x - q.w / 2, y + q.h / 2 + q.s * .06, q.w * p, q.s * .09, q.s); c.fill(); }
  }

  /* ---------- animação de entrada, saída e contínua ---------- */
  function animate(c, e, kind, p, w, h, inn) {
    if (p >= 1) return; const u = e.U, q = 1 - out3(p), s = inn ? 1 : -1;
    switch (kind) {
      case 'none': case 'words': case 'pop-words': case 'type': case 'chars': case 'wave': if (!inn) c.globalAlpha *= p; return;
      case 'up': c.globalAlpha *= clamp(p * 1.6); c.translate(0, q * 160 * u * s); break; case 'down': c.globalAlpha *= clamp(p * 1.6); c.translate(0, -q * 160 * u * s); break;
      case 'left': c.globalAlpha *= clamp(p * 1.6); c.translate(-q * e.w * .7, 0); break; case 'right': c.globalAlpha *= clamp(p * 1.6); c.translate(q * e.w * .7, 0); break;
      case 'pop': { const z = Math.max(.001, inn ? back(p) : p); c.globalAlpha *= clamp(p * 3); c.scale(z, z); break; } case 'elastic': { const z = Math.max(.001, inn ? elastic(p) : p); c.scale(z, z); break; }
      case 'zoom': { const z = 1 + q * 1.4; c.globalAlpha *= clamp(p * 1.4); c.scale(z, z); break; } case 'spin': { const z = Math.max(.001, out3(p)); c.globalAlpha *= clamp(p * 2); c.rotate(-q * Math.PI * 1.2); c.scale(z, z); break; }
      case 'flip': c.scale(Math.max(.001, Math.sin(p * Math.PI / 2)), 1); break; case 'drop': c.translate(0, -(1 - bounce(p)) * e.h * .6); break;
      case 'wipe': c.beginPath(); c.rect(-w / 2 - 30 * u, -h / 2 - 30 * u, (w + 60 * u) * out3(p), h + 60 * u); c.clip(); break;
      case 'reveal': c.beginPath(); c.rect(-e.w, -h / 2 - 12 * u, e.w * 2, h + 24 * u); c.clip(); c.translate(0, q * (h + 24 * u)); break;
      default: c.globalAlpha *= p;
    }
  }
  function loop(c, e, kind, t, amt) { const a = n(amt, 1), u = e.U; switch (kind) { case 'float': c.translate(0, Math.sin(t * 2) * 16 * u * a); break; case 'pulse': { const z = 1 + Math.sin(t * 5) * .035 * a; c.scale(z, z); break; } case 'beat': { const z = 1 + e.beat() * .1 * a; c.scale(z, z); break; } case 'sway': c.rotate(Math.sin(t * 2) * .05 * a); break; case 'spin': c.rotate(t * a); break; case 'shake': c.translate((rnd(Math.floor(t * 30)) - .5) * 14 * u * a, (rnd(Math.floor(t * 30) + 7) - .5) * 14 * u * a); break; } }

  /* ---------- elementos ---------- */
  const TEXTY = { title: 1, big: 1, subtitle: 1, text: 1, caption: 1, quote: 1, badge: 1, cta: 1 };
  const OVER = { confetti: 1, burst: 1, particles: 1, snow: 1, sparkles: 1, wave: 1, progress: 1, lower: 1, lines: 1 };
  function fmt(x, d) { return x.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function dataOf(it) { return arr(it.data).slice(0, 12).map((d, i) => Array.isArray(d) ? { l: String(d[0]), v: n(d[1], 0) } : typeof d === 'object' && d ? { l: String(d.label != null ? d.label : d.name || ''), v: n(d.value, 0) } : { l: '', v: n(d, 0) }); }
  function measure(c, e, it, k, maxH) {
    const { w, U } = e, s = n(it.size, SIZE[it.type] || 60) * U * k, mw = n(it.maxWidth, .86); const W = mw <= 1.5 ? mw * w : mw; let r;
    if (TEXTY[it.type]) { const pad = it.type === 'badge' ? s * .55 : it.type === 'cta' ? s * .75 : it.box ? s * .5 : 0, q = layoutText(c, e, it, s, W - pad * 2, maxH); return { q, pad, w: q.w + pad * 2, h: q.h + pad * (it.type === 'badge' ? .9 : it.type === 'cta' ? 1.1 : 1.6) + (it.underline ? q.s * .2 : 0) }; }
    const dim = (v, d, tot) => { v = n(v, d); return v <= 1.5 ? v * tot : v * U; };
    switch (it.type) {
      case 'counter': { const d = n(it.decimals, 0); it.text = (it.prefix || '') + fmt(n(it.to, n(it.value, 100)), d) + (it.suffix || ''); const q = layoutText(c, e, it, s, W, maxH), lb = it.label ? 62 * U * k * 1.5 : 0; return { q, w: q.w, h: q.h + lb, lb }; }
      case 'list': { let y = 0, mx = 0; const rows = arr(it.items).slice(0, 8).map(x => { const o = typeof x === 'object' && x ? x : { text: x }, q = layoutText(c, e, { ...it, type: 'list', text: String(o.text != null ? o.text : o.title || '') }, s, W - s * 1.9, maxH), row = { q, y, ic: o.emoji || o.icon || '' }; y += q.h + s * .62; mx = Math.max(mx, q.w); return row; }); return { rows, w: Math.min(W, mx + s * 1.9), h: Math.max(1, y - s * .62), s }; }
      case 'image': case 'clip': { const im = e.media(it, it._sc, 0), asp = im ? im.height / im.width : 1; let iw = dim(it.w, .8, w), ih = it.h != null ? dim(it.h, .5, e.h) : iw * asp; const mh = Math.min(maxH, e.h * .72) * k; if (ih > mh) { if (it.h == null) iw *= mh / ih; ih = mh; } if (it.frame === 'circle') iw = ih = Math.min(iw, ih); return { w: iw, h: ih, im: true, dy: it.frame === 'polaroid' ? 48 * U : 0, xh: it.frame === 'polaroid' ? 200 * U : it.frame === 'phone' ? 50 * U : 0 }; }
      case 'bars': case 'line': case 'chart': return { w: dim(it.w, .84, w), h: dim(it.h, .36, e.h) * k };
      case 'pie': case 'donut': case 'ring': { const z = n(it.size, 560) * U * k; return { w: z, h: z }; }
      case 'emoji': return { w: s * 1.2, h: s * 1.15, s }; case 'shape': return { w: dim(it.w, n(it.size, 260), w), h: dim(it.h, n(it.size, 260), e.h) };
      case 'code': { c.font = '500 ' + s + 'px "Roboto Mono", monospace'; const L = String(it.text || it.code || '').split('\n').slice(0, 14), cw = c.measureText('0').width, mx = Math.max(...L.map(l => l.length), 10), z = Math.min(1, (W - s * 2) / (mx * cw)); return { L, s: s * z, cw: cw * z, w: Math.min(W, mx * cw * z + s * 2), h: L.length * s * z * 1.5 + s * 3 }; }
      case 'card': { const iw = W, q1 = layoutText(c, e, { type: 'title', text: it.title || '' }, s, iw - s * 2, maxH), q2 = it.text ? layoutText(c, e, { type: 'text', text: it.text, weight: 450 }, s * .74, iw - s * 2, maxH) : null, em = it.emoji ? s * 2 : 0; return { q1, q2, em, w: iw, h: s * 1.7 + em + (it.title ? q1.h : 0) + (q2 ? q2.h + s * .35 : 0), s }; }
      default: return { w: 1, h: 1 };
    }
  }
  function element(c, e, it, m, x, y, t, sc) {
    const P = sc.P, u = e.U, A = it.color && !Array.isArray(it.color) ? it.color : P.a, light = lum(P.bg) > .55, panel = light ? 'rgba(255,255,255,.88)' : 'rgba(255,255,255,.11)';
    if (TEXTY[it.type]) {
      if (it.type === 'badge' || it.type === 'cta' || it.box) { const fill = it.box && it.box !== true ? it.box : it.type === 'badge' || it.type === 'cta' ? it.fill || P.a : light ? '#fff' : 'rgba(0,0,0,.5)'; c.save(); if (it.type === 'cta') { c.shadowColor = rgba(fill, .6); c.shadowBlur = 50 * u; } c.fillStyle = fill; rr(c, x - m.w / 2, y - m.h / 2, m.w, m.h, it.box ? 28 * u : m.h / 2); c.fill(); if (it.type === 'cta') { c.clip(); c.shadowBlur = 0; const g = ((t * .6) % 1.8 - .4) * m.w, gr = c.createLinearGradient(x - m.w / 2 + g - 80 * u, 0, x - m.w / 2 + g + 80 * u, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(x - m.w / 2, y - m.h / 2, m.w, m.h); } c.restore(); if (!it.color && /^#/.test(fill)) it = { ...it, color: lum(fill) > .6 ? '#15131f' : '#fff', onMedia: false }; }
      if (it.type === 'quote') { c.fillStyle = rgba(P.a, .9); c.font = '900 ' + m.q.s * 3 + 'px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('“', x, y - m.h / 2 - m.q.s * .3); }
      drawText(c, e, it, m.q, x, y - (it.underline ? m.q.s * .1 : 0), t, P); return;
    }
    const grow = out3(clamp((t - .15) / n(it.time, 1.2)));
    switch (it.type) {
      case 'counter': { const v = lerp(n(it.from, 0), n(it.to, n(it.value, 100)), out3(clamp(t / n(it.time, 1.6)))), txt = (it.prefix || '') + fmt(v, n(it.decimals, 0)) + (it.suffix || ''); c.font = font(e, it, m.q.s); drawText(c, e, { ...it, in: 'none', fx: it.fx || 'glow' }, { ...wrap(c, txt, 1e9), s: m.q.s, lh: m.q.lh, w: m.q.w, h: m.q.lh }, x, y - m.lb / 2, t, P); if (it.label) { const q = layoutText(c, e, { type: 'text', text: it.label }, m.lb / 1.5, e.w * .86, 1e9); drawText(c, e, { type: 'text', text: it.label, onMedia: it.onMedia }, q, x, y + m.h / 2 - m.lb / 2, t, P); } return; }
      case 'list': m.rows.forEach((r, i) => { const p = clamp((t - i * n(it.stagger, .35)) / .5); if (p <= 0) return; c.save(); c.globalAlpha *= clamp(p * 2); c.translate((1 - out3(p)) * -140 * u, 0); const yy = y - m.h / 2 + r.y + r.q.h / 2, x0 = x - m.w / 2; if (r.ic) { c.font = m.s * 1.15 + 'px "Noto Color Emoji", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = P.tx; c.fillText(r.ic, x0 + m.s * .65, yy); } else { const z = back(p); c.fillStyle = A; c.beginPath(); c.arc(x0 + m.s * .65, yy, Math.max(0, m.s * .52 * z), 0, TAU); c.fill(); c.strokeStyle = lum(A) > .6 ? '#15131f' : '#fff'; c.lineWidth = m.s * .13; c.lineCap = c.lineJoin = 'round'; c.beginPath(); if (it.numbers) { c.fillStyle = c.strokeStyle; c.font = '800 ' + m.s * .62 + 'px Figtree'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(i + 1, x0 + m.s * .65, yy); } else { c.moveTo(x0 + m.s * .42, yy); c.lineTo(x0 + m.s * .59, yy + m.s * .18); c.lineTo(x0 + m.s * .9, yy - m.s * .18); c.stroke(); } } drawText(c, e, { type: 'list', align: 'left', color: Array.isArray(it.color) ? it.color : it.text, onMedia: it.onMedia }, r.q, x0 + m.s * 1.6 + r.q.w / 2, yy, 9, P); c.restore(); }); return;
      case 'image': case 'clip': { const im = e.media(it, sc, t), f = it.frame || 'round'; const w = m.w, h = m.h; c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 60 * u; c.shadowOffsetY = 20 * u; if (f === 'polaroid') { c.rotate(n(it.tilt, -.05)); c.fillStyle = '#fff'; c.fillRect(-w / 2 + x - 26 * u, y - h / 2 - 26 * u, w + 52 * u, h + 120 * u); c.shadowColor = 'transparent'; } else if (f === 'phone') { c.fillStyle = '#0b0b10'; rr(c, x - w / 2 - 20 * u, y - h / 2 - 20 * u, w + 40 * u, h + 40 * u, 70 * u); c.fill(); c.shadowColor = 'transparent'; } if (f !== 'none') { rr(c, x - w / 2, y - h / 2, w, h, f === 'circle' ? w / 2 : f === 'polaroid' ? 0 : f === 'phone' ? 52 * u : 36 * u); c.fillStyle = P.bg2; c.fill(); c.shadowColor = 'transparent'; c.clip(); } if (im) cover(c, im, x - w / 2, y - h / 2, w, h, 1.02 + n(it.zoom, .1) * clamp(t / sc.dur)); c.restore(); return; }
      case 'bars': case 'chart': { const D = dataOf(it), mx = Math.max(...D.map(d => Math.abs(d.v)), 1e-9), hz = D.length > 6 || it.horizontal, fs = 40 * u; c.textBaseline = 'middle'; D.forEach((d, i) => { const p = out3(clamp((t - .15 - i * .12) / .8)), col = d.v === mx || D.length < 3 ? A : rgba(P.b, .85), val = (it.prefix || '') + fmt(d.v * p, d.v % 1 ? 1 : 0) + (it.suffix || ''); c.font = '700 ' + fs + 'px Figtree'; if (hz) { const bh = m.h / D.length, yy = y - m.h / 2 + bh * (i + .5), lw = m.w * .3; c.fillStyle = P.tx; c.textAlign = 'right'; c.fillText(d.l, x - m.w / 2 + lw - 18 * u, yy, lw - 20 * u); const bw = Math.max(1, (m.w * .54) * Math.abs(d.v) / mx * p); c.fillStyle = col; rr(c, x - m.w / 2 + lw, yy - bh * .3, bw, bh * .6, 14 * u); c.fill(); c.fillStyle = P.tx; c.textAlign = 'left'; c.fillText(val, x - m.w / 2 + lw + bw + 14 * u, yy); } else { const bw = m.w / D.length, ah = m.h - fs * 3, bh = Math.max(1, ah * Math.abs(d.v) / mx * p), xx = x - m.w / 2 + bw * (i + .5), by = y + m.h / 2 - fs * 1.5; c.fillStyle = col; rr(c, xx - bw * .33, by - bh, bw * .66, bh, 18 * u); c.fill(); c.fillStyle = P.tx; c.textAlign = 'center'; c.fillText(val, xx, by - bh - fs * .75, bw); c.globalAlpha *= .85; c.fillText(d.l, xx, y + m.h / 2 - fs * .6, bw * .95); c.globalAlpha /= .85; } }); return; }
      case 'line': { const D = dataOf(it); if (D.length < 2) return; const vs = D.map(d => d.v), lo = Math.min(...vs, 0), hi = Math.max(...vs, lo + 1e-9), px = i => x - m.w / 2 + m.w * i / (D.length - 1), py = v => y + m.h / 2 - 70 * u - (m.h - 130 * u) * (v - lo) / (hi - lo); c.save(); c.beginPath(); c.rect(x - m.w / 2 - 30 * u, y - m.h / 2 - 40 * u, (m.w + 60 * u) * grow, m.h + 80 * u); c.clip(); c.beginPath(); D.forEach((d, i) => { if (!i) c.moveTo(px(0), py(d.v)); else { const mxx = (px(i - 1) + px(i)) / 2; c.bezierCurveTo(mxx, py(D[i - 1].v), mxx, py(d.v), px(i), py(d.v)); } }); c.strokeStyle = A; c.lineWidth = 11 * u; c.lineCap = 'round'; c.stroke(); c.lineTo(px(D.length - 1), y + m.h / 2 - 70 * u); c.lineTo(px(0), y + m.h / 2 - 70 * u); const g = c.createLinearGradient(0, y - m.h / 2, 0, y + m.h / 2); g.addColorStop(0, rgba(A, .45)); g.addColorStop(1, rgba(A, 0)); c.fillStyle = g; c.fill(); D.forEach((d, i) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(px(i), py(d.v), 11 * u, 0, TAU); c.fill(); }); c.restore(); c.fillStyle = P.tx; c.font = '600 ' + 36 * u + 'px Figtree'; c.textAlign = 'center'; c.textBaseline = 'middle'; D.forEach((d, i) => c.fillText(d.l, px(i), y + m.h / 2 - 22 * u, m.w / D.length)); return; }
      case 'pie': case 'donut': case 'ring': { const R = m.w / 2 * .82; c.lineWidth = R * .42; const r = R - c.lineWidth / 2; if (it.type === 'ring' || it.value != null) { const v = clamp(n(it.value, 75) / n(it.max, 100)); c.strokeStyle = rgba(P.tx, .15); c.lineWidth = R * .22; c.beginPath(); c.arc(x, y, R, 0, TAU); c.stroke(); c.strokeStyle = A; c.lineCap = 'round'; c.beginPath(); c.arc(x, y, R, -TAU / 4, -TAU / 4 + TAU * v * grow + .001); c.stroke(); c.fillStyle = P.tx; c.font = '900 ' + R * .55 + 'px Figtree'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(fmt(n(it.value, 75) * grow, 0) + (it.suffix != null ? it.suffix : '%'), x, y); return; } const D = dataOf(it), sum = D.reduce((a, d) => a + Math.max(0, d.v), 0) || 1, C = [P.a, P.b, P.bg2, P.tx, '#ff8a5b', '#7bdff2']; let a = -TAU / 4; D.forEach((d, i) => { const z = Math.max(0, d.v) / sum * TAU * grow; c.strokeStyle = C[i % C.length]; c.beginPath(); c.arc(x, y, r, a, a + z + .004); c.stroke(); const mid = a + z / 2; c.font = '700 ' + 36 * u + 'px Figtree'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = P.tx; if (grow > .9) c.fillText(d.l + ' ' + Math.round(d.v / sum * 100) + '%', x + Math.cos(mid) * R * 1.32, y + Math.sin(mid) * R * 1.16, e.w * .24); a += z; }); return; }
      case 'emoji': c.font = m.s + 'px "Noto Color Emoji", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = P.tx; c.fillText(it.text || it.emoji || '✨', x, y + m.s * .05); return;
      case 'shape': { const w = m.w, h = m.h, r = Math.min(w, h) / 2; c.fillStyle = c.strokeStyle = A; c.lineWidth = n(it.stroke, 14) * u; c.lineCap = c.lineJoin = 'round'; const k = it.kind || it.shape || 'circle'; c.beginPath(); if (k === 'rect') rr(c, x - w / 2, y - h / 2, w, h, n(it.radius, 28) * u); else if (k === 'triangle') { c.moveTo(x, y - r); c.lineTo(x + r, y + r * .8); c.lineTo(x - r, y + r * .8); c.closePath(); } else if (k === 'star') { for (let i = 0; i < 10; i++) { const q = i % 2 ? r * .45 : r, a = i * TAU / 10 - TAU / 4; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); } else if (k === 'heart') { c.moveTo(x, y + r * .85); c.bezierCurveTo(x - r * 1.6, y - r * .1, x - r * .8, y - r * 1.15, x, y - r * .4); c.bezierCurveTo(x + r * .8, y - r * 1.15, x + r * 1.6, y - r * .1, x, y + r * .85); } else if (k === 'line') { c.moveTo(x - w / 2, y); c.lineTo(x - w / 2 + w * grow, y); c.stroke(); return; } else if (k === 'arrow') { const X = x - w / 2 + w * grow; c.moveTo(x - w / 2, y); c.lineTo(X, y); c.moveTo(X - r * .5, y - r * .5); c.lineTo(X, y); c.lineTo(X - r * .5, y + r * .5); c.stroke(); return; } else c.arc(x, y, r, 0, TAU); if (k === 'ring' || it.outline) c.stroke(); else c.fill(); return; }
      case 'code': { const x0 = x - m.w / 2, y0 = y - m.h / 2, s = m.s; c.fillStyle = '#12131c'; c.save(); c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 60 * u; rr(c, x0, y0, m.w, m.h, 28 * u); c.fill(); c.restore(); ['#ff5f57', '#febc2e', '#28c840'].forEach((q, i) => { c.fillStyle = q; c.beginPath(); c.arc(x0 + s * (1 + i * .8), y0 + s, s * .25, 0, TAU); c.fill(); }); let left = Math.floor(t * n(it.cps, 32)); c.font = '500 ' + s + 'px "Roboto Mono", monospace'; c.textAlign = 'left'; c.textBaseline = 'middle'; m.L.forEach((l, i) => { const q = l.slice(0, Math.max(0, left)); left -= l.length; c.fillStyle = /^\s*(\/\/|#)/.test(l) ? '#7a7f9a' : '#d9e1ff'; c.fillText(q, x0 + s, y0 + s * 2.6 + i * s * 1.5); if (left <= 0 && left > -l.length && t % 1 < .5) { c.fillStyle = P.a; c.fillRect(x0 + s + q.length * m.cw, y0 + s * 2.1 + i * s * 1.5, s * .55, s); } }); return; }
      case 'card': { const s = m.s; c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 50 * u; c.fillStyle = it.fill || (light ? '#fff' : P.bg2); rr(c, x - m.w / 2, y - m.h / 2, m.w, m.h, 40 * u); c.fill(); c.restore(); c.strokeStyle = rgba(P.a, .5); c.lineWidth = 3 * u; c.stroke(); let yy = y - m.h / 2 + s * .85; if (m.em) { c.font = s * 1.6 + 'px "Noto Color Emoji", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = P.tx; c.fillText(it.emoji, x, yy + s * .8); yy += m.em; } if (it.title) { drawText(c, e, { type: 'title', color: it.color || P.tx }, m.q1, x, yy + m.q1.h / 2, 9, P); yy += m.q1.h + s * .35; } if (m.q2) drawText(c, e, { type: 'text', weight: 450, color: rgba(P.tx, .85) }, m.q2, x, yy + m.q2.h / 2, 9, P); return; }
    }
  }
  function overlay(c, e, it, t, sc) {
    const { w, h, U } = e, P = sc.P, C = arr(it.colors).length ? arr(it.colors) : [P.a, P.b, '#ffffff', '#ffd23f']; c.save();
    if (it.type === 'confetti') for (let i = 0; i < 110; i++) { const sp = .35 + rnd(i) * .5, y = -60 * U + t * sp * h * .8 - rnd(i + 5) * h * .7; if (y > h + 40 * U || y < -60 * U) continue; c.save(); c.translate((rnd(i + 11) + Math.sin(t * 2 + i) * .03) * w, y); c.rotate(t * 4 + i); c.scale(Math.cos(t * 6 + i), 1); c.fillStyle = C[i % C.length]; c.fillRect(-12 * U, -8 * U, 24 * U, 16 * U); c.restore(); }
    else if (it.type === 'burst') { const p = clamp(t / 1.1), cx = n(it.x, .5) * w, cy = n(it.y, .5) * h; for (let i = 0; i < 46; i++) { const a = rnd(i) * TAU, r = out3(p) * (.2 + rnd(i + 8) * .6) * Math.min(w, h) * .8; c.globalAlpha = 1 - p; c.fillStyle = C[i % C.length]; c.beginPath(); c.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r + p * p * 160 * U, (6 + rnd(i + 3) * 14) * U * (1 - p * .6), 0, TAU); c.fill(); } }
    else if (it.type === 'snow' || it.type === 'particles') for (let i = 0; i < 90; i++) { const dn = it.type === 'snow' ? 1 : -1, y = ((rnd(i) + dn * t * (.05 + rnd(i + 4) * .1)) % 1 + 1) % 1; c.fillStyle = rgba(it.color || '#ffffff', .25 + .6 * rnd(i + 6)); c.beginPath(); c.arc((rnd(i + 2) + Math.sin(t + i) * .02) * w, y * h, (3 + rnd(i + 9) * 9) * U, 0, TAU); c.fill(); }
    else if (it.type === 'sparkles') for (let i = 0; i < 24; i++) { const f = Math.floor(t * 1.2 + rnd(i)), q = (t * 1.2 + rnd(i)) % 1, s = Math.sin(q * Math.PI) * (16 + 34 * rnd(i + f)) * U, x = rnd(i * 3 + f) * w, y = rnd(i * 5 + f + 1) * h; c.fillStyle = C[i % C.length]; c.beginPath(); for (let k = 0; k < 8; k++) { const r = k % 2 ? s * .18 : s; c.lineTo(x + Math.cos(k * TAU / 8) * r, y + Math.sin(k * TAU / 8) * r); } c.fill(); }
    else if (it.type === 'wave') { const N = 40, bw = w * .84 / N, y = n(it.y, .82) * h; c.fillStyle = it.color || P.a; for (let i = 0; i < N; i++) { const a = e.level(e.time - Math.abs(i - N / 2) * .018) * (1 - Math.abs(i - N / 2) / N * 1.1) * h * .16 + 8 * U; rr(c, w * .08 + i * bw + bw * .2, y - a / 2, bw * .6, a, bw); c.fill(); } }
    else if (it.type === 'lines') { c.strokeStyle = rgba(it.color || '#ffffff', .5); for (let i = 0; i < 46; i++) { const a = rnd(i + Math.floor(t * 14) * 7) * TAU, r = Math.hypot(w, h) / 2; c.lineWidth = (3 + rnd(i) * 9) * U; c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); c.lineTo(w / 2 + Math.cos(a) * r * .72, h / 2 + Math.sin(a) * r * .72); c.stroke(); } }
    else if (it.type === 'progress') { const y = n(it.y, .985) * h; c.fillStyle = rgba(P.tx, .2); c.fillRect(0, y - 6 * U, w, 12 * U); c.fillStyle = it.color || P.a; c.fillRect(0, y - 6 * U, w * clamp(e.time / e.total), 12 * U); }
    else if (it.type === 'lower') { const p = out3(clamp(t / .6)), q = 1 - clamp((t - (sc.dur - .4)) / .4), s = 54 * U, y = n(it.y, .8) * h; c.translate(-(1 - p) * w * .9, 0); c.globalAlpha = q; c.font = '800 ' + s + 'px Figtree'; const W = Math.min(w * .84, Math.max(c.measureText(it.title || it.text || '').width, 0) + 90 * U); c.fillStyle = it.color || P.a; c.fillRect(w * .06, y - 60 * U, 14 * U, 130 * U); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(w * .06 + 14 * U, y - 60 * U, W, 130 * U); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(it.title || it.text || '', w * .06 + 46 * U, y - (it.subtitle ? 18 * U : -5 * U), W - 60 * U); if (it.subtitle) { c.font = '500 ' + s * .62 + 'px Figtree'; c.fillStyle = 'rgba(255,255,255,.8)'; c.fillText(it.subtitle, w * .06 + 46 * U, y + 38 * U, W - 60 * U); } }
    c.restore();
  }

  /* ---------- cena ---------- */
  const pos = (v, d, tot, U) => { v = n(v, d); return Math.abs(v) <= 1.5 ? v * tot : v * U; };
  function drawScene(c, e, sc, t) {
    const { w, h, U } = e; c.save(); const cam = sc.camera || {}, z = Array.isArray(cam.zoom) ? lerp(n(cam.zoom[0], 1), n(cam.zoom[1], 1.1), io(clamp(t / sc.dur))) : n(cam.zoom, 1), beat = cam.beat ? 1 + e.beat() * .035 : 1, hand = cam.shake === true ? 1 : n(cam.shake, 0);
    const move = k => { c.translate(w / 2, h / 2); if (cam.rotate) c.rotate(lerp(0, n(cam.rotate, 0), t / sc.dur) * Math.PI / 180 * k); const q = 1 + (z * beat - 1) * k; c.scale(q, q); if (hand) c.translate((Math.sin(t * 7.3) + Math.sin(t * 13.1)) * 6 * U * hand * k, (Math.cos(t * 6.1) + Math.sin(t * 11.7)) * 6 * U * hand * k); if (cam.pan) c.translate(-n(arr(cam.pan)[0], 0) * w * (t / sc.dur) * k, -n(arr(cam.pan)[1], 0) * h * (t / sc.dur) * k); c.translate(-w / 2, -h / 2); };
    if (sc.toon) { const q3 = { z: z * beat, focus: cam.focus, dx: (hand ? (Math.sin(t * 7.3) + Math.sin(t * 13.1)) * 9 * U * hand : 0) - n(arr(cam.pan)[0], 0) * w * t / sc.dur, dy: hand ? (Math.cos(t * 6.1) + Math.sin(t * 11.7)) * 9 * U * hand : 0 }; if (!sc.d3 || !self.Toon3D || !self.Toon3D.draw(c, e, sc, t, q3)) { const I = sc.toon.insert; if (sc.d3 && I) sc.items.push({ type: 'big', text: String(I.value || I.text || I.who || (I.messages && I.messages[0] && I.messages[0].text) || (typeof I === 'string' ? I : '')).slice(0, 60), in: 'pop', inTime: .4, at: .1, until: 1e9, _sc: sc }); sc.d3 = false; self.Toon.draw(c, e, sc, t, q3); } }
    else { c.save(); move(1); if (z * beat < 1 || hand || cam.pan || cam.rotate) { c.translate(w / 2, h / 2); c.scale(1.12, 1.12); c.translate(-w / 2, -h / 2); } background(c, e, sc, t); c.restore(); }
    c.save(); if (!sc.toon) move(.45);
    const media = !!(sc.toon || sc.bg && sc.bg.src), items = sc.items; items.forEach(it => { it.onMedia = media; });
    const flow = items.filter(it => !OVER[it.type] && it.y == null), top = sc.captions ? .08 : .07, bot = sc.captions ? .74 : .93, room = (bot - top) * h, gap = n(sc.gap, 44) * U;
    if (!sc._m) { let k = 1; for (let i = 0; i < 12; i++) { sc._m = new Map(); items.forEach(it => { if (!OVER[it.type]) sc._m.set(it, measure(c, e, it, k, h * .7)); }); const tot = flow.reduce((a, it) => a + sc._m.get(it).h + (sc._m.get(it).xh || 0), 0) + gap * Math.max(0, flow.length - 1); sc._tot = tot; if (tot <= room) break; k *= .9; } }
    let y = sc.align === 'top' ? top * h : sc.align === 'bottom' ? bot * h - sc._tot : (top + bot) / 2 * h - sc._tot / 2;
    items.forEach((it, i) => {
      if (OVER[it.type]) return; const m = sc._m.get(it), fl = it.y == null, cy = fl ? y + (m.h + (m.xh || 0)) / 2 - (m.dy || 0) : pos(it.y, .5, h, U); if (fl) y += m.h + (m.xh || 0) + gap;
      const half = Math.min(.5, m.w / 2 / w + .02), cx = clamp(pos(it.x, .5, w, U), half * w, w - half * w), lt = t - it.at; if (lt < 0 || t > it.until) return;
      c.save(); c.translate(cx, cy); if (it.rotate) c.rotate(n(it.rotate, 0) * Math.PI / 180); if (it.opacity != null) c.globalAlpha *= clamp(n(it.opacity, 1));
      animate(c, e, it.in, lt / it.inTime, m.w, m.h, true); if (it.out && it.out !== 'none') animate(c, e, it.out, (it.until - t) / .35, m.w, m.h, false); if (it.loop) loop(c, e, it.loop, lt, it.amount);
      element(c, e, it, m, 0, 0, lt, sc); c.restore();
    });
    c.restore();
    items.forEach(it => { if (OVER[it.type] && t >= it.at && t <= it.until) overlay(c, e, it, t - it.at, sc); });
    if (sc.draw) { c.save(); try { e.custom(c, sc, t); } finally { c.restore(); } }
    if (sc.captions) captions(c, e, sc, t);
    c.restore();
  }
  /* legenda do desenho 3D: até 3 palavras por vez, em maiúsculas, com a palavra forte colorida (*assim* no roteiro, ou a mais marcante) */
  const STOP = /^(que|para|porque|quando|onde|como|mais|muito|minha|dele|dela|eles|elas|esse|essa|isso|este|esta|aquele|aquela|estava|depois|antes|ainda|todos|todas|seus|suas|voce|entao|agora|sobre|entre|mesmo|assim|cada|pela|pelo|numa|foram|tinha|será|sera)$/;
  function groupsOf(q) { if (q.groups) return q.groups; const raw = q.raw || q.words, G = []; let cur = [], len = 0, at = 0; const end = () => { if (cur.length) G.push({ at: cur[0].at, words: cur }); cur = []; len = 0; }; raw.forEach((w, i) => { const star = /\*/.test(w), s = w.replace(/\*/g, ''); if (cur.length && (cur.length >= 3 && s.length > 2 || len + s.length > 17)) end(); cur.push({ s, star, at }); len += s.length + 1; at += (q.words[i] || s).length + 1; if (/[.!?,;:…]$/.test(s)) end(); }); end(); const any = raw.some(w => /\*/.test(w));
    G.forEach(g => { if (!any) { let b = null, bl = 4; g.words.forEach(w => { const k = w.s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''); if (!STOP.test(k) && k.length > bl) { bl = k.length; b = w; } }); if (b) b.star = true; } g.text = g.words.map(w => (w.star ? '*' + w.s.toUpperCase().replace(/[.,;:]$/, '') + '*' : w.s.toUpperCase().replace(/[.,;:]$/, ''))).join(' '); }); return (q.groups = G); }
  /* legenda da narração: poucas palavras por vez, a atual em destaque */
  function captions(c, e, sc, t) {
    const q0 = (sc.speech || []).find((x, i) => t >= x.start && t < (sc.speech[i + 1] ? Math.min(sc.speech[i + 1].start, x.start + x.dur + .3) : x.start + x.dur + .3)); if (!q0) return; if (sc.d3) { const G = groupsOf(q0), p = clamp((t - q0.start) / q0.dur) * q0.len; let g = G[0]; for (const x of G) if (p >= x.at) g = x; if (!g) return; const it = { type: 'title', text: g.text, fx: ['outline'], color: '#fff', accent: sc.toon.lines.some(l => /angry|raiva|medo|scared/.test(String(l.emotion))) && q0.emotion ? '#ff5a4d' : '#ffd52e', stroke: '#17101f', weight: 900 }, q = layoutText(c, e, it, 82 * e.U, e.w * .9, e.h * .14), z = .86 + .14 * back(clamp((p - g.at) / q0.len * q0.dur / .13)); c.save(); c.translate(e.w / 2, e.h * (e.h > e.w ? .71 : .88)); c.scale(z, z); drawText(c, e, it, q, 0, 0, 9, sc.P); c.restore(); return; } const w = q0.words, tot = q0.len, G = sc.toon ? 3 : 4; let acc = 0, k = -1; const p = clamp((t - q0.start) / q0.dur) * tot; for (let i = 0; i < w.length; i++) { acc += w[i].length + 1; if (p <= acc) { k = i; break; } } if (k < 0) k = w.length - 1; const g = Math.floor(k / G) * G;
    const it = { type: 'title', text: w.slice(g, g + G).map((x, i) => (!sc.toon && g + i === k ? '*' + x + '*' : x)).join(' '), fx: ['outline'], color: '#fff', accent: '#ffd83d', stroke: sc.toon ? '#1d1430' : '#000', weight: 900 }, q = layoutText(c, e, it, (sc.toon ? 104 : 74) * e.U, e.w * .84, e.h * .16); c.save(); c.translate(e.w / 2, e.h * (sc.toon ? (e.h > e.w ? .72 : .86) : .84)); if (sc.toon) { const age = (p - w.slice(0, g).reduce((a, x) => a + x.length + 1, 0)) / tot * q0.dur, z = .82 + .18 * back(clamp(age / .16)); c.scale(z, z); } drawText(c, e, it, q, 0, 0, 9, sc.P); c.restore();
  }

  /* ---------- transições entre duas camadas prontas ---------- */
  function transition(c, e, kind, A, B, p, W, H, P) {
    const q = io(p), d = (im, x = 0, y = 0, s = 1, a = 1) => { c.globalAlpha = a; c.drawImage(im, W / 2 - W * s / 2 + x, H / 2 - H * s / 2 + y, W * s, H * s); c.globalAlpha = 1; };
    switch (kind) {
      case 'slide': case 'push': case 'left': d(A, -W * q); d(B, W * (1 - q)); break; case 'right': d(A, W * q); d(B, -W * (1 - q)); break; case 'up': d(A, 0, -H * q); d(B, 0, H * (1 - q)); break; case 'down': d(A, 0, H * q); d(B, 0, -H * (1 - q)); break;
      case 'whip': { for (let i = 0; i < 6; i++) d(A, -W * q * 1.1 - i * W * .035 * Math.sin(p * Math.PI), 0, 1, 1 / (i + 1)); if (p > .25) for (let i = 0; i < 6; i++) d(B, W * (1 - q) * 1.1 + i * W * .035 * Math.sin(p * Math.PI), 0, 1, 1 / (i + 1)); break; }
      case 'zoom': case 'punch': d(A, 0, 0, 1 + q * 1.8, 1); d(B, 0, 0, .6 + .4 * q, clamp(p * 2 - .5)); break;
      case 'circle': case 'iris': d(A); c.save(); c.beginPath(); c.arc(W / 2, H / 2, q * Math.hypot(W, H) / 2, 0, TAU); c.clip(); d(B); c.restore(); break;
      case 'wipe': d(A); c.save(); c.beginPath(); c.moveTo(-H * .3, 0); c.lineTo(q * (W + H * .3), 0); c.lineTo(q * (W + H * .3) - H * .3, H); c.lineTo(-H * .3, H); c.clip(); d(B); c.restore(); break;
      case 'blinds': d(A); for (let i = 0; i < 9; i++) { c.save(); c.beginPath(); c.rect(0, H * i / 9, W, H / 9 * clamp(q * 1.5 - i * .055) + .5); c.clip(); d(B); c.restore(); } break;
      case 'flash': d(p < .5 ? A : B); c.fillStyle = 'rgba(255,255,255,' + (1 - Math.abs(p * 2 - 1)) + ')'; c.fillRect(0, 0, W, H); break;
      case 'glitch': { const im = p < .5 ? A : B, k = Math.sin(p * Math.PI), f = Math.floor(p * 9); d(im); for (let i = 0; i < 14; i++) { const y = Math.floor(rnd(i + f * 31) * H), hh = Math.max(2, Math.floor(rnd(i + f * 17) * H * .07)), sh = (rnd(i + f * 5) - .5) * W * .28 * k; c.drawImage(im, 0, y, W, hh, sh, y, W, hh); } c.globalCompositeOperation = 'screen'; c.fillStyle = 'rgba(255,0,80,' + .22 * k + ')'; c.fillRect(0, rnd(f) * H, W, H * .1); c.fillStyle = 'rgba(0,229,255,' + .22 * k + ')'; c.fillRect(0, rnd(f + 3) * H, W, H * .08); c.globalCompositeOperation = 'source-over'; break; }
      case 'color': { d(p < .5 ? A : B); c.fillStyle = P.a; c.fillRect(p < .5 ? 0 : W * io(p * 2 - 1), 0, p < .5 ? W * io(p * 2) : W, H); break; }
      case 'spin': { c.save(); c.translate(W / 2, H / 2); c.rotate(q * Math.PI * (p < .5 ? 1 : -1) + (p < .5 ? 0 : Math.PI)); const s = 1 + Math.sin(p * Math.PI) * .9; c.scale(s, s); c.drawImage(p < .5 ? A : B, -W / 2, -H / 2); c.restore(); break; }
      default: d(A); d(B, 0, 0, 1, q);
    }
  }

  /* ---------- acabamento de imagem ---------- */
  function finish(c, e, fx, sc, t, W, H, tmp, grain) {
    const U = e.U * W / e.w, has = k => fx.includes(k), small = () => { const x = tmp.getContext('2d'); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.drawImage(c.canvas, 0, 0, tmp.width, tmp.height); return tmp; };
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    if (has('bloom') || has('glow')) { const s = small(); c.globalCompositeOperation = 'screen'; c.globalAlpha = lum(sc.P.bg) > .55 ? .08 : .26; c.imageSmoothingQuality = 'high'; c.drawImage(s, 0, 0, W, H); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
    if (has('bw') || has('sepia')) { c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over'; if (has('sepia')) { c.globalCompositeOperation = 'color'; c.globalAlpha = .45; c.fillStyle = '#a8763e'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; } }
    if (has('warm') || has('cold') || has('cinema')) { c.globalCompositeOperation = 'soft-light'; const g = c.createLinearGradient(0, 0, W * .4, H); g.addColorStop(0, has('cold') ? 'rgba(60,140,255,.4)' : 'rgba(255,160,70,.4)'); g.addColorStop(1, has('warm') ? 'rgba(255,90,60,.3)' : 'rgba(0,90,130,.45)'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over'; }
    if (has('leak')) { c.globalCompositeOperation = 'screen'; blob(c, W * (.5 + .7 * Math.sin(t * .5)), H * .1, W * .8, '#ff7a2f', .35); blob(c, W * (.5 - .7 * Math.sin(t * .4)), H * .95, W * .7, '#ff2f7a', .25); c.globalCompositeOperation = 'source-over'; }
    if (has('glitch') && Math.sin(t * 2.7) > .86) { const f = Math.floor(t * 20); for (let i = 0; i < 8; i++) { const y = Math.floor(rnd(i + f) * H), hh = Math.max(2, Math.floor(rnd(i + f + 9) * H * .05)); c.drawImage(c.canvas, 0, y, W, hh, (rnd(i + f + 4) - .5) * W * .12, y, W, hh); } }
    if (has('beat')) { const b = e.beat(); if (b > .02) { c.fillStyle = 'rgba(255,255,255,' + b * .12 + ')'; c.fillRect(0, 0, W, H); } }
    if (has('vignette') || has('cinema')) { const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.hypot(W, H) * .56); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,' + (sc.toon ? .2 : lum(sc.P.bg) > .55 ? .1 : .45) + ')'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    if (has('scanlines') || has('vhs')) { c.fillStyle = 'rgba(0,0,0,.18)'; for (let y = (t * 60) % (8 * U); y < H; y += 8 * U) c.fillRect(0, y, W, 3 * U); }
    if ((has('grain') || has('vhs') || has('cinema')) && grain) { const f = Math.floor(t * 24); c.globalAlpha = .07; const ox = -Math.floor(rnd(f) * 256), oy = -Math.floor(rnd(f + 5) * 256); for (let y = oy; y < H; y += 512) for (let x = ox; x < W; x += 512) c.drawImage(grain, x, y, 512, 512); c.globalAlpha = 1; }
    if (has('letterbox') || has('cinema') && W > H) { c.fillStyle = '#000'; const b = H * (W > H ? .11 : .07); c.fillRect(0, 0, W, b); c.fillRect(0, H - b, W, b); }
  }

  /* ---------- normalização ---------- */
  const ALIAS = { heading: 'title', h1: 'title', headline: 'title', paragraph: 'text', label: 'caption', button: 'cta', number: 'counter', bullets: 'list', photo: 'image', picture: 'image', video: 'clip', bar: 'bars', barchart: 'bars', linechart: 'line', graph: 'line', tag: 'badge', pill: 'badge', stat: 'counter', lowerthird: 'lower', 'lower-third': 'lower', audiobars: 'wave', speedlines: 'lines', terminal: 'code' };
  const isClip = p => /\.(mp4|mov|webm|mkv|3gp|m4v)$/i.test(p || '');
  const AUTO_T = ['whip', 'zoom', 'slide', 'circle', 'wipe', 'flash', 'push', 'glitch'];
  function prepare(spec) {
    const castMap = {}; let prevSet = null;
    const glob = palette(spec.palette || spec.colors); let list = arr(spec.scenes).filter(x => x && typeof x === 'object');
    return list.slice(0, 60).map((s, i) => {
      const sc = { P: s.palette || s.colors ? palette(s.palette || s.colors) : glob, bg: s.bg || s.background || (spec.bg ? spec.bg : ['aurora', 'particles', 'rays', 'waves', 'bokeh'][i % 5]), camera: s.camera === undefined ? { zoom: [1, 1.08] } : s.camera || {}, align: s.align, gap: s.gap, draw: typeof s.draw === 'function' ? s.draw : null, fx: arr(s.fx), say: String(s.say || s.narration || '').trim(), sfx: s.sfx, dur: clamp(n(s.dur, n(s.duration, 3)), .3, 60), audio: s.audio };
      const tr = typeof s.transition === 'object' && s.transition ? s.transition : { type: s.transition }; sc.tr = i ? tr.type || tr.name || (spec.transition || AUTO_T[(i - 1) % AUTO_T.length]) : 'cut'; sc.trDur = sc.tr === 'cut' || sc.tr === 'none' ? 0 : clamp(n(tr.dur, .5), .1, 1.5);
      if (self.Toon && (s.actors || s.characters || s.set || s.place || s.lines || s.dialogue || s.insert || s.objeto)) { sc.toon = self.Toon.prepare(s, spec, castMap); sc.d3 = !!self.Toon3D && !/2d/i.test(String(s.style || spec.style || '')); sc.cam3 = s.camera && typeof s.camera === 'object' ? s.camera : {}; sc.toon.seed = i; if (sc.d3 && s.dur == null && s.duration == null) sc.dur = sc.toon.insert ? 1.5 : sc.say || sc.toon.lines.length ? 1.3 : 2.4; sc.toon.newSet = !i || sc.toon.insert || String(sc.toon.setRaw) !== prevSet; prevSet = sc.toon.insert ? '' : String(sc.toon.setRaw); sc.bg = null; sc.align = sc.align || 'top'; if (!s.palette && !spec.palette) sc.P = palette(['#1d1430', '#3a2466', '#ffd83d', '#ff8fb3', '#ffffff']); if (i && !s.transition && !spec.transition) { sc.tr = sc.d3 ? 'cut' : ['cut', 'fade', 'cut', 'slide'][i % 4]; sc.trDur = sc.tr === 'cut' ? 0 : .4; } }
      if (sc.bg && typeof sc.bg === 'object') { sc.bg = { ...sc.bg }; if (sc.bg.image || sc.bg.clip) sc.bg.src = sc.bg.image || sc.bg.clip; } else if (typeof sc.bg === 'string' && /\.\w{3,4}$/.test(sc.bg)) sc.bg = { src: sc.bg };
      let raw = arr(s.items || s.elements || s.layers); if (!raw.length && (s.title || s.text)) raw = [s.title && { type: 'title', text: s.title }, (s.subtitle || s.text) && { type: 'subtitle', text: s.subtitle || s.text }].filter(Boolean);
      sc.items = raw.filter(Boolean).slice(0, 24).map((x, k) => { const it = typeof x === 'object' ? { ...x } : { type: 'text', text: x }; let ty = String(it.type || (it.src ? (isClip(it.src) ? 'clip' : 'image') : 'text')).toLowerCase(); ty = ALIAS[ty] || ty; if (ty === 'image' && isClip(it.src)) ty = 'clip'; if (!TEXTY[ty] && !OVER[ty] && !{ counter: 1, list: 1, image: 1, clip: 1, bars: 1, line: 1, chart: 1, pie: 1, donut: 1, ring: 1, emoji: 1, shape: 1, code: 1, card: 1 }[ty]) ty = 'text'; it.type = ty; if (TEXTY[ty] && it.text == null) it.text = it.title || it.content || it.label || '';
        const di = { title: 'words', big: 'pop', subtitle: 'up', text: 'up', caption: 'fade', quote: 'words', badge: 'pop', cta: 'elastic', counter: 'pop', list: 'none', image: 'zoom', clip: 'fade', emoji: 'elastic', card: 'up', code: 'up', shape: 'pop' }[ty] || 'fade'; it.in = String(it.in || it.animation || di); it.inTime = clamp(n(it.inTime, .6), .05, 5); it.at = Math.max(0, n(it.at, n(it.delay, k * .18 + .1))); it.until = it.until != null ? n(it.until, 1e9) : it.dur != null ? it.at + n(it.dur, 1e9) : 1e9; it._sc = sc; return it; });
      return sc;
    });
  }
  function sources(spec, scenes) { const set = {}; const add = x => { if (x && typeof x === 'string') set[x] = isClip(x) ? 'clip' : 'image'; }; scenes.forEach(s => { if (s.bg && s.bg.src) add(s.bg.src); s.items.forEach(it => { if (it.type === 'image' || it.type === 'clip') add(it.src); }); }); return set; }

  /* ---------- trilha: acordes, baixo, melodia e bateria por estilo ---------- */
  const STY = {
    happy: { bpm: 118, key: 60, prog: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], pad: 'triangle', lead: 'pluck', drum: 'pop' }, epic: { bpm: 96, key: 50, prog: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], pad: 'saw', lead: 'saw', drum: 'epic' },
    lofi: { bpm: 80, key: 57, prog: [[0, 3, 7, 10], [5, 8, 12, 15], [10, 14, 17, 20], [3, 7, 10, 14]], pad: 'sine', lead: 'pluck', drum: 'lofi' }, electronic: { bpm: 126, key: 57, prog: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], pad: 'saw', lead: 'square', drum: 'house' },
    corporate: { bpm: 108, key: 62, prog: [[0, 4, 7], [5, 9, 12], [9, 12, 16], [7, 11, 14]], pad: 'triangle', lead: 'pluck', drum: 'pop' }, calm: { bpm: 70, key: 60, prog: [[0, 4, 7, 11], [5, 9, 12, 16], [9, 12, 16, 19], [7, 11, 14, 17]], pad: 'sine', lead: 'sine', drum: 'none' },
    tense: { bpm: 100, key: 48, prog: [[0, 3, 6], [1, 5, 8], [0, 3, 6], [11, 14, 17]], pad: 'saw', lead: 'none', drum: 'epic' }, trap: { bpm: 140, key: 53, prog: [[0, 3, 7], [0, 3, 7], [8, 12, 15], [7, 10, 14]], pad: 'sine', lead: 'pluck', drum: 'trap' }, retro: { bpm: 112, key: 57, prog: [[0, 3, 7], [8, 12, 15], [10, 14, 17], [0, 3, 7]], pad: 'saw', lead: 'square', drum: 'house' },
  };
  const SALIAS = { alegre: 'happy', epico: 'epic', 'épico': 'epic', eletronico: 'electronic', edm: 'electronic', corporativo: 'corporate', calmo: 'calm', ambient: 'calm', tenso: 'tense', synthwave: 'retro', pop: 'happy', cinematic: 'epic' };
  const styleOf = m => { const k = String((m && (m.style || m)) || 'happy').toLowerCase(); return STY[k] || STY[SALIAS[k]] || STY.happy; };
  function music(m, dur) {
    const s = styleOf(m), bpm = clamp(n(m && m.bpm, s.bpm), 50, 180), b = 60 / bpm, N = [], f = k => 440 * Math.pow(2, (k - 69) / 12), add = (t, k, d, v, type) => { if (t < dur) N.push([t, k, d, v, type]); }, bars = Math.ceil(dur / (b * 4)), intro = dur > 14 ? 2 : 0;
    for (let i = 0; i < bars; i++) {
      const T = i * b * 4, ch = s.prog[i % 4], full = i >= intro && !(bars > 7 && i === bars - 2);
      ch.forEach((x, k) => add(T, f(s.key + x), b * 3.9, s.pad === 'saw' ? .045 : .075, s.pad === 'saw' ? 'pad' : s.pad));
      if (s.drum !== 'none' || i >= intro) for (const q of s.drum === 'house' ? [0.5, 1.5, 2.5, 3.5] : s.drum === 'epic' ? [0, 1, 2, 3] : [0, 1.5, 2.5]) if (full) add(T + q * b, f(s.key + ch[0] - 24 + (s.key < 52 ? 12 : 0)), b * .45, .26, 'bass');
      if (s.lead !== 'none') for (let q = 0; q < 8; q++) if (rnd(i * 8 + q + s.key) > (full ? .28 : .6)) { const x = ch[[0, 1, 2, 1, 2, 0, 1, 2][q] % ch.length] + (rnd(i * 3 + q) > .75 ? 24 : 12); add(T + q * b / 2, f(s.key + x), b * .42, s.lead === 'saw' ? .05 : .09, s.lead === 'saw' ? 'pad' : s.lead); }
      if (full && s.drum !== 'none') {
        const K = { pop: [0, 2, 2.5], house: [0, 1, 2, 3], lofi: [0, 1.75, 2.5], epic: [0, 1.5, 2], trap: [0, 1.75, 2.75] }[s.drum], Sn = { pop: [1, 3], house: [1, 3], lofi: [1, 3], epic: [3], trap: [2] }[s.drum]; K.forEach(q => add(T + q * b, 0, .3, s.drum === 'lofi' ? .5 : .75, 'kick')); Sn.forEach(q => add(T + q * b, 0, .2, s.drum === 'lofi' ? .16 : .26, 'snare'));
        const step = s.drum === 'trap' ? .25 : s.drum === 'epic' ? 1 : .5; for (let q = 0; q < 4; q += step) add(T + (q + (s.drum === 'house' ? .5 * (step === .5 ? .0 : 1) : 0)) * b, 0, .05, q % 1 ? .1 : .06, 'hat');
        if (i % 4 === 3) for (let q = 0; q < 4; q++) add(T + (3 + q * .25) * b, 0, .1, .1 + q * .04, 'snare');
      }
    }
    return { notes: N, beat: b };
  }
  return { prepare, sources, drawScene, transition, finish, music, styleOf, isClip, clamp, rnd };
})();
