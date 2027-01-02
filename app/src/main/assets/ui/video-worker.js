/* Oficina de vídeo: roda num Worker isolado (sem tela, sem ponte com o Android, sem internet).
 * O app monta: mp4-muxer + este arquivo + a cena escrita pela IA + "__start()". */
(function () {
  'use strict';
  const post = (m, t) => self.postMessage(m, t || []);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const EASE = {
    linear: p => p, in: p => p * p * p, out: p => 1 - Math.pow(1 - p, 3), inOut: p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2,
    back: p => 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2), bounce: p => { const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) return n * (p -= 1.5 / d) * p + .75; if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + .9375; return n * (p -= 2.625 / d) * p + .984375; }
  };
  const K = self.VideoKit, MAX = 120;
  let spec = null, seed = 1;
  self.video = (s) => { spec = s; };
  /* mesmo sorteio em todo quadro: Math.random() dentro de draw() não faz a imagem tremer */
  Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const num = (x, d) => (Number.isFinite(+x) && +x > 0 ? +x : d);

  /* diretor automático: onde o roteiro deixou a cena parada, coloca câmera, reação e gesto. Nunca muda o que foi escrito. */
  function direct(sp) {
    if (sp.auto === false || !Array.isArray(sp.scenes)) return; const L = x => (Array.isArray(x) ? x : x ? [x] : []), id = x => self.Toon ? self.Toon.key(x) : String(x), REACT = { angry: ['scared', 'shiver'], love: ['shy', 'idle'], cry: ['worried', 'idle'], sad: ['worried', 'idle'], joy: ['joy', 'clap'], happy: ['happy', 'yes'], scared: ['worried', 'idle'], surprised: ['confused', 'shrug'], smug: ['angry', 'cross'], confused: ['confused', 'think'] }, LIVE = ['think', 'yes', 'point', 'shrug', 'wave', 'hips']; let same = 0, prev = '';
    sp.scenes.forEach((s, i) => {
      if (!s || typeof s !== 'object' || s.insert || s.objeto || !(s.actors || s.lines || s.set)) return; const lines = L(s.lines || s.dialogue).map(l => (typeof l === 'string' ? { text: l } : l)).filter(Boolean); if (s.actors) s.actors = L(s.actors).map(a => (typeof a === 'string' ? { who: a } : a)).filter(Boolean); const A = s.actors || [], set = String(s.set || ''); same = set === prev ? same + 1 : 0; prev = set;
      const hot = lines.find(l => /angry|raiva|surpris|scared|medo/.test(String(l.emotion || ''))) || A.find(a => /angry|raiva|surpris|scared|medo/.test(String(a.emotion || '')));
      if (s.camera === undefined) { if (hot) s.camera = { zoom: [1.12, 1.42], focus: lines.length ? 'speaker' : hot.who, shake: .6 }; else if (lines.length && (same || i % 2)) s.camera = { zoom: same % 2 ? [1.36, 1.24] : [1.12, 1.3], focus: 'speaker' }; else s.camera = { zoom: i % 3 === 1 ? [1.18, 1] : [1, 1.14] }; }
      A.forEach((a, k) => { if (a.do || a.from != null || a.to != null || a.steps || a.timeline || a.pose) return; const speaks = lines.some(l => id(l.who || '') === id(a.who || '')), other = lines.find(l => id(l.who || '') !== id(a.who || '') && l.emotion);
        if (!speaks && other && REACT[other.emotion]) { const [em, ac] = REACT[other.emotion]; a.do = [{ at: 1.1, emotion: em, ...(a.action ? { action: a.action } : { action: ac }) }]; } else if (!a.action || a.action === 'idle') a.do = [{ at: 1.2 + k * .5, action: a.animal ? 'jump' : LIVE[(i + k * 2) % LIVE.length], ...(a.emotion ? { emotion: a.emotion } : {}) }, { at: 2.7 + k * .5, action: 'idle', ...(a.emotion ? { emotion: a.emotion } : {}) }]; });
    });
  }

  function normalize() {
    if (!spec || typeof spec !== 'object') throw new Error('A cena não chamou video({ ... }).');
    direct(spec); const scenes = K.prepare(spec), custom = typeof spec.draw === 'function';
    if (!scenes.length && !custom) throw new Error('A cena precisa de scenes: [ ... ] ou de draw(c, t, v).');
    let w = num(spec.width, 1080), h = num(spec.height, 1920);
    if (!spec.width && !spec.height && spec.format) { const f = String(spec.format); if (/horiz|16:9|wide/i.test(f)) { w = 1920; h = 1080; } else if (/quad|1:1|square/i.test(f)) h = 1080; }
    scenes.forEach((s, i) => { s._i = i; });
    const k = Math.min(1, 1920 / Math.max(w, h), 1088 / Math.min(w, h));
    return { w, h, k, fps: clamp(Math.round(num(spec.fps, 30)), 10, 30), dur: clamp(num(spec.duration, 8), 1, MAX), bg: spec.background || '#000', images: spec.images || {}, scenes, fx: Array.isArray(spec.fx) ? spec.fx : spec.fx ? [spec.fx] : scenes.some(s => s.toon) ? ['vignette'] : scenes.length ? ['vignette', 'bloom'] : [] };
  }
  /* com as narrações em mãos, fecha os tempos de cada cena */
  /* batida da música anexada: picos de energia, andamento provável e começo do compasso */
  function beatsOf(a) {
    const H = 480, n = Math.floor(Math.min(a.length, SR * MAX) / H); if (n < 400) return null; const f = new Float32Array(n); let lp = 0, pe = 0; for (let i = 0; i < n; i++) { let q = 0; for (let j = i * H; j < (i + 1) * H; j += 2) { lp += (a[j] - lp) * .06; q += lp * lp * 3 + a[j] * a[j] * .3; } const e = Math.log(1e-5 + q / H); f[i] = Math.max(0, e - pe); pe = e; }
    let m = 0; for (let i = 0; i < n; i++) m += f[i] / n; for (let i = 0; i < n; i++) f[i] = Math.max(0, f[i] - m); let best = 0, lag = 0; for (let L = 34; L <= 92; L++) { let q = 0; for (let i = 0; i + 2 * L < n; i++) q += f[i] * (f[i + L] + .5 * f[i + 2 * L] + .25 * (f[i + L - 1] + f[i + L + 1])); q *= Math.exp(-Math.pow(Math.log2(L / 52), 2) * .5) / (n - 2 * L); if (q > best) { best = q; lag = L; } } if (!lag) return null;
    const S = new Float32Array(n), F = new Int32Array(n).fill(-1); for (let i = 0; i < n; i++) { let b = 0, k = -1; for (let L = Math.round(lag * .82); L <= lag * 1.2; L++) if (i - L >= 0) { const q = S[i - L] - 14 * m * Math.pow(Math.log(L / lag), 2) * 8; if (q > b) { b = q; k = i - L; } } S[i] = f[i] + b; F[i] = k; } let i = n - 1; for (let k = Math.max(0, n - lag); k < n; k++) if (S[k] > S[i]) i = k; const out = []; while (i >= 0) { out.push(i * H / SR); i = F[i]; } return out.reverse();
  }
  /* narração pronta (áudio do usuário): distribui o texto das cenas pelos trechos em que há voz */
  function voicedMap(a) {
    const H = 480, n = Math.floor(a.length / H), e = new Float32Array(n); for (let i = 0; i < n; i++) { let q = 0; for (let j = i * H; j < (i + 1) * H; j += 2) q += a[j] * a[j]; e[i] = Math.sqrt(q / H * 2); } const s = Float32Array.from(e).sort(), th = Math.max(.006, s[Math.floor(n * .9)] * .12), V = new Uint8Array(n); for (let i = 0; i < n; i++) V[i] = e[i] > th ? 1 : 0; for (let i = 1; i < n; i++) if (!V[i] && V[i - 1]) { let j = i; while (j < n && !V[j]) j++; if (j - i < 14) for (let k = i; k < j; k++) V[k] = 1; i = j; }
    const C = new Float32Array(n + 1); for (let i = 0; i < n; i++) C[i + 1] = C[i] + V[i]; const tot = C[n] || 1; return (p, end) => { const g = clamp(p) * tot; let lo = 0, hi = n; while (lo < hi) { const k = (lo + hi) >> 1; if (end ? C[k] < g : C[k] <= g) lo = k + 1; else hi = k; } return Math.max(0, (end ? lo : lo - 1)) * H / SR; };
  }
  function schedule(o, voice, inp) {
    if (!o.scenes.length) return; let t = 0; const nar = spec.narration && spec.narration.src && inp && inp.audio[spec.narration.src], mu = spec.music && spec.music.src && inp && inp.audio[spec.music.src];
    if (nar) {
      const at = voicedMap(nar), L = o.scenes.map(s => speechOf(s).map(q => ({ ...q, words: q.text.split(/\s+/).filter(Boolean) }))), W = x => x.text.length + (/[.!?…]$/.test(x.text) ? 3 : 1), tot = L.flat().reduce((a, x) => a + W(x), 0) || 1, D = nar.length / SR; let acc = 0; o.nar = nar;
      o.scenes.forEach((s, i) => { s.speech = L[i].map(q => { const a = at(acc / tot), b = at((acc += W(q)) / tot, true); return { ...q, voice: null, abs: a, dur: Math.max(.3, b - a), len: q.words.reduce((z, x) => z + x.length + 1, 0) }; }); s.captions = spec.captions !== false; s.voice = true; });
      const ST = o.scenes.map((s, i) => (i === 0 ? 0 : s.speech.length ? Math.max(0, s.speech[0].abs - .12) : null)); for (let i = 1; i < ST.length; i++) if (ST[i] == null) { let j = i; while (j < ST.length && ST[j] == null) j++; const b = j < ST.length ? ST[j] : Math.max(D + .6, ST[i - 1] + 2 * (j - i + 1)); for (let k = i; k < j; k++) ST[k] = ST[i - 1] + (b - ST[i - 1]) * (k - i + 1) / (j - i + 1); }
      const end = Math.min(MAX, Math.max(D + .6, ST[ST.length - 1] + 1)); o.scenes.forEach((s, i) => { s.start = ST[i]; s.dur = Math.max(.2, (i + 1 < ST.length ? ST[i + 1] : end) - ST[i]); s.speech.forEach(q => { q.start = q.abs - s.start; }); s.trDur = Math.min(s.trDur, s.dur * .4); }); o.dur = end; return;
    }
    const beats = mu && spec.beat !== false ? beatsOf(spec.music.from ? mu.subarray(Math.round(spec.music.from * SR)) : mu) : null; if (beats && beats.length > 4) { o.beats = beats; o.beatLen = (beats[beats.length - 1] - beats[0]) / (beats.length - 1); }
    let vi = 0;
    o.scenes.forEach(s => {
      const list = speechOf(s); s.speech = []; if (list.length) { let at = .2; list.forEach(q => { const v = voice[vi++] || null, dur = v ? v.length / SR : Math.max(.9, q.text.length / 14.5), words = q.text.split(/\s+/).filter(Boolean); s.speech.push({ ...q, voice: v, start: at, dur, words, len: words.reduce((a, x) => a + x.length + 1, 0) }); at += dur + .16; }); s.voice = s.speech.some(q => q.voice); s.dur = Math.max(s.dur, at + (s.d3 ? .08 : .3)); s.captions = spec.captions !== false; }
      s.start = t; if (o.beats) { const end = t + s.dur, b = o.beats.find(x => x >= end - .12); if (b != null && b - end < .7 && b > t + .3) s.dur = b - t; } t += s.dur;
    });
    if (t > MAX) { const z = MAX / t; o.scenes.forEach(s => { s.start *= z; s.dur *= z; }); t = MAX; }
    o.dur = t;
  }

  /* falas da cena: narrador primeiro, depois os personagens */
  const clean = x => String(x).replace(/\*+/g, ''), speechOf = s => s._sp || (s._sp = speech0(s).map((q, n) => { const k = s._i + '_' + n, E = self.__edits && self.__edits[k]; return { ...q, key: k, orig: String(q.text), text: E == null ? q.text : E }; }).map(q => ({ ...q, raw: String(q.text).split(/\s+/).filter(Boolean), text: clean(q.text) })).filter(q => q.text.trim()));
  const speech0 = s => [s.say ? { who: '', text: s.say, pitch: 1, rate: 1, emotion: '' } : null, ...(s.toon ? s.toon.lines.map(l => { const a = s.toon.actors.find(x => x.id === self.Toon.key(l.who)); return { who: a ? l.who : '', text: l.text, emotion: l.emotion, action: l.action, pitch: a ? a.A.pitch : 1, rate: a ? a.A.rate : 1, fem: !!(a && a.A.fem), age: a ? (a.A.animal ? 'pet' : a.A.baby ? 'baby' : a.A.age || 'adult') : '' }; }) : [])].filter(Boolean);

  function helpers(c, o, imgs) {
    const v = { w: o.w, h: o.h, dur: o.dur, t: 0, p: 0, img: imgs, clamp, lerp, ease: EASE };
    v.seg = (a, b, e) => (EASE[e] || EASE.out)(clamp((v.t - a) / Math.max(1e-6, b - a)));
    v.fade = (a, b, f = .4) => clamp(Math.min((v.t - a) / f, (b - v.t) / f));
    v.scene = (a, b, fn) => {
      if (v.t < a || v.t >= b) return;
      c.save(); c.globalAlpha = Math.min(a <= 0 ? 1 : clamp((v.t - a) / .35), b >= o.dur ? 1 : clamp((b - v.t) / .35));
      try { fn(v.t - a, (v.t - a) / (b - a)); } finally { c.restore(); }
    };
    v.text = (str, x, y, q) => {
      q = q || {}; const size = q.size || Math.round(Math.min(o.w, o.h) * .08), max = q.maxWidth || o.w * .86, lh = size * (q.lineHeight || 1.18);
      c.save(); c.font = (q.italic ? 'italic ' : '') + (q.weight || 700) + ' ' + size + 'px ' + (q.font || 'Figtree') + ', Roboto, "Noto Color Emoji", sans-serif';
      c.textAlign = q.align || 'center'; c.textBaseline = 'middle'; c.fillStyle = q.color || '#fff'; if (q.alpha != null) c.globalAlpha *= clamp(q.alpha);
      const lines = [];
      String(str).split('\n').forEach(par => { let l = ''; par.split(/\s+/).forEach(wd => { const n = l ? l + ' ' + wd : wd; if (l && c.measureText(n).width > max) { lines.push(l); l = wd; } else l = n; }); lines.push(l); });
      lines.forEach((l, i) => { const yy = y + (i - (lines.length - 1) / 2) * lh; if (q.stroke) { c.lineJoin = 'round'; c.lineWidth = q.strokeWidth || size * .12; c.strokeStyle = q.stroke; c.strokeText(l, x, yy, max); } c.fillText(l, x, yy, max); });
      c.restore(); return lines.length * lh;
    };
    v.box = (x, y, w, h, r, color) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r || 0); else c.rect(x, y, w, h); if (color) c.fillStyle = color; c.fill(); };
    v.cover = (im, x, y, w, h, zoom = 1) => { if (!im) return; const s = Math.max(w / im.width, h / im.height) * zoom; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.drawImage(im, x + (w - im.width * s) / 2, y + (h - im.height * s) / 2, im.width * s, im.height * s); c.restore(); };
    return v;
  }

  /* ---------- som: notas simples ou função som(t) ---------- */
  const SR = 48000, SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  function freq(n) { if (typeof n === 'number') return n; const m = /^([a-g])([#b]?)(-?\d)$/i.exec(String(n)); if (!m) return 440; return 440 * Math.pow(2, (SEMI[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) + (+m[3] - 4) * 12 - 9) / 12); }
  function voiceNote(a, q) {
    const N = a.length, TAU = 2 * Math.PI, z = Array.isArray(q) ? { t: q[0], n: q[1], d: q[2], v: q[3], type: q[4] } : { t: q.t || 0, n: q.note != null ? q.note : q.freq, d: q.dur, v: q.vol, type: q.type };
    const f = freq(z.n), ty = z.type, tail = ty === 'pad' ? .5 : .12, d = clamp(num(z.d, .3), .02, 20), vol = clamp(z.v == null ? .3 : +z.v || 0), s0 = Math.round((+z.t || 0) * SR), len = Math.min(N - s0, Math.round((d + tail) * SR)); if (s0 < 0 || len <= 0) return;
    let ph = 0, p2 = 0, p3 = 0, ns = 12345 + (s0 % 9973), lp = 0;
    for (let i = 0; i < len; i++) {
      const x = i / SR; let s; const env = at => Math.min(1, x / at) * Math.min(1, Math.max(0, (d + tail - x) / tail)), noise = () => { ns = (ns * 16807) % 2147483647; return ns / 1073741823 - 1; };
      switch (ty) {
        case 'kick': ph += (46 + 130 * Math.exp(-x * 30)) / SR; s = Math.sin(TAU * ph) * Math.exp(-x * 9) * 1.3; break;
        case 'boom': ph += (30 + 60 * Math.exp(-x * 5)) / SR; s = (Math.sin(TAU * ph) + noise() * .15 * Math.exp(-x * 9)) * Math.exp(-x * 2.6) * 1.4; break;
        case 'hat': s = noise(); lp += (s - lp) * .5; s = (s - lp) * Math.exp(-x * 70) * 1.6; break;
        case 'snare': case 'clap': ph += 185 / SR; s = (noise() * .9 + Math.sin(TAU * ph) * .5) * Math.exp(-x * 19); break;
        case 'noise': s = noise() * Math.exp(-x * 3); break;
        case 'whoosh': { const p = Math.min(1, x / d), cut = .02 + .35 * Math.sin(p * Math.PI) ** 2; lp += (noise() - lp) * cut; s = lp * Math.sin(p * Math.PI) ** 1.5 * 2.4; break; }
        case 'riser': { const p = Math.min(1, x / d); ph += (220 + 900 * p * p) / SR; lp += (noise() - lp) * (.03 + .4 * p); s = (lp * 1.4 + Math.sin(TAU * ph) * .18) * p * p * (x < d ? 1 : 0); break; }
        case 'ding': s = (Math.sin(TAU * 1318 * x) + .5 * Math.sin(TAU * 2637 * x) + .25 * Math.sin(TAU * 3951 * x)) * Math.exp(-x * 5) * .5; break;
        case 'pop': ph += (300 + 900 * Math.min(1, x / .06)) / SR; s = Math.sin(TAU * ph) * Math.exp(-x * 38); break;
        case 'pad': ph = (ph + f / SR) % 1; p2 = (p2 + f * 1.006 / SR) % 1; p3 = (p3 + f * .5 / SR) % 1; s = (2 * ph - 1) + (2 * p2 - 1) + Math.sin(TAU * p3); lp += (s - lp) * .09; s = lp * env(.12); break;
        case 'bass': ph = (ph + f / SR) % 1; s = 2 * ph - 1; lp += (s - lp) * (.05 + .12 * Math.exp(-x * 8)); s = (lp + Math.sin(TAU * ph) * .5) * env(.006); break;
        case 'pluck': ph = (ph + f / SR) % 1; p2 = (p2 + f * 2 / SR) % 1; s = ((1 - 4 * Math.abs(ph - .5)) + Math.sin(TAU * p2) * .3) * Math.exp(-x * 6) * env(.004) * 1.3; break;
        default: ph = (ph + f / SR) % 1; s = (ty === 'square' ? (ph < .5 ? .5 : -.5) : ty === 'sawtooth' || ty === 'saw' ? (2 * ph - 1) * .6 : ty === 'triangle' ? 1 - 4 * Math.abs(ph - .5) : Math.sin(TAU * ph)) * env(.012);
      }
      a[s0 + i] += s * vol;
    }
  }
  /* chuva e passos */
  function rainBed(a, t0, d) { let ns = 7919, l1 = 0, l2 = 0; const s0 = Math.round(t0 * SR), n = Math.min(a.length - s0, Math.round(d * SR)), f = SR * .25; for (let i = 0; i < n; i++) { ns = (ns * 16807) % 2147483647; const w = ns / 1073741823 - 1; l1 += (w - l1) * .32; l2 += (w - l2) * .03; a[s0 + i] += ((l1 - l2) * .085 + (ns % 2600 === 7 ? w * .25 : 0)) * Math.min(1, i / f, (n - i) / f); } }
  function mix(a, src, at, vol, from, max) { if (!src) return; const s0 = Math.round(at * SR), f0 = Math.round((from || 0) * SR), n = Math.min(src.length - f0, a.length - s0, max ? Math.round(max * SR) : 1e12), e = SR * .04; for (let i = 0; i < n; i++) a[s0 + i] += src[f0 + i] * vol * Math.min(1, i / e, (n - i) / e); }
  function audioTrack(o, inp) {
    const notes = Array.isArray(spec.notes) ? spec.notes : null, fn = typeof spec.sound === 'function' ? spec.sound : null, m = spec.music === undefined && o.scenes.length && !notes && !fn ? 'happy' : spec.music, S = o.scenes;
    if (!notes && !fn && !m && !S.length) return null;
    const N = Math.round(o.dur * SR), mus = new Float32Array(N), a = new Float32Array(N), vox = new Float32Array(N), src = m && m.src;
    if (fn) for (let i = 0; i < N; i++) { const s = +fn(i / SR); mus[i] = s === s ? s : 0; }
    (notes || []).slice(0, 6000).forEach(q => voiceNote(mus, q));
    if (src) mix(mus, inp.audio[src], 0, 1, m.from); else if (m && m !== 'none') { const g = K.music(m, o.dur); if (!o.beats) o.beatLen = g.beat; g.notes.forEach(q => voiceNote(mus, q)); }
    if (m && !src) { const dl = Math.round((o.beatLen || .5) * .75 * SR); for (let i = dl; i < N; i++) mus[i] += mus[i - dl] * .22; }
    const norm = (b, t) => { let p = 0; for (let i = 0; i < b.length; i += 3) { const x = Math.abs(b[i]); if (x > p) p = x; } if (p > 1e-4) { const g = t / p; for (let i = 0; i < b.length; i++) b[i] *= g; } };
    if (m) norm(mus, .62 * clamp(num(m.volume, 1), 0, 1.5));
    if (o.nar) { let p = 1e-4; for (let i = 0; i < o.nar.length; i += 5) p = Math.max(p, Math.abs(o.nar[i])); mix(a, o.nar, 0, .95 / p); mix(vox, o.nar, 0, .95 / p); }
    const talk = S.some(s => s.voice);
    S.forEach((s, i) => {
      (s.speech || []).forEach(q => { if (q.voice) { mix(a, q.voice, s.start + q.start, 1); mix(vox, q.voice, s.start + q.start, 1); } });
      if (s.toon && s.toon.insert && spec.sfx !== false) { voiceNote(a, [s.start + .1, 0, .4, .4, 'whoosh']); voiceNote(a, [s.start + .5, 0, .8, .4, 'boom']); } if (s.toon && spec.sfx !== false) s.toon.actors.forEach(x => x.steps.forEach(q => { const t = s.start + q.at; if (q.act === 'fall') voiceNote(a, [t + .4, 0, 1, .5, 'boom']); else if (q.act === 'hug' || q.act === 'kneel' || q.em === 'love') voiceNote(a, [t + .1, 0, .8, .22, 'ding']); else if (q.em === 'surprised' || q.act === 'jump') voiceNote(a, [t, 0, .1, .3, 'pop']); else if (q.act === 'run') voiceNote(a, [t, 0, .7, .3, 'whoosh']); if ((q.act === 'walk' || q.act === 'run') && s.d3) { const st = q.act === 'run' ? .185 : .315; for (let z = 0; z < Math.min(s.dur - q.at, 4); z += st) voiceNote(a, [t + z, 0, .07, .12, s.toon.weather === 'rain' ? 'snare' : 'kick']); } }));
      if (s.magic && spec.sfx !== false) s.magic.forEach(m => { const t = s.start + Math.min(m.at, Math.max(0, s.dur - Math.min(m.dur, 1.4))); if (m.k === 'burst') { voiceNote(a, [Math.max(0, t - .5), 0, .5, .25, 'riser']); voiceNote(a, [t, 0, 1.4, .6, 'boom']); voiceNote(a, [t + .05, 0, 1, .2, 'ding']); } else if (m.k === 'appear') { voiceNote(a, [t, 0, m.dur * .62, .3, 'riser']); voiceNote(a, [t + m.dur * .62, 0, 1, .28, 'ding']); } else { voiceNote(a, [t, 0, 1.1, .3, 'whoosh']); [0, 4, 7, 12, 16].forEach((n, i) => voiceNote(a, [t + .12 + i * .09, 880 * Math.pow(2, n / 12), .5, .1, 'pluck'])); } });
      if (s.toon && s.d3 && spec.sfx !== false && s.toon.weather === 'rain') rainBed(a, s.start, s.dur);
      const clips = [s.bg && s.bg.src && K.isClip(s.bg.src) ? s.bg : null, ...s.items.filter(x => x.type === 'clip')].filter(Boolean); if (s.audio !== false) clips.forEach(c => { if (c.audio === false || c.mute || !inp.audio[c.src]) return; s.loud = true; if (!c.speed || +c.speed === 1) mix(a, inp.audio[c.src], s.start + (c.at || 0), clamp(c.volume == null ? .9 : +c.volume || 0, 0, 1.5), +c.from || 0, s.dur - (c.at || 0)); });
      if (spec.sfx !== false && s.sfx !== false) {
        if (i && s.trDur) voiceNote(a, [Math.max(0, s.start - .12), 0, s.trDur + .25, s.tr === 'fade' ? .1 : .3, 'whoosh']);
        s.items.forEach(it => { const t = s.start + it.at; if (it.sfx) voiceNote(a, [t, 0, it.sfx === 'riser' ? 1.5 : .8, .4, it.sfx === true ? 'pop' : String(it.sfx)]); else if (it.type === 'burst' || it.type === 'big') voiceNote(a, [t, 0, 1, .35, 'boom']); else if (it.type === 'badge' || it.type === 'emoji' || it.type === 'cta') voiceNote(a, [t, 0, .1, .22, 'pop']); else if (it.type === 'list') (it.items || []).slice(0, 8).forEach((x, k) => voiceNote(a, [t + k * (+it.stagger || .35), 0, .1, .2, 'pop'])); });
        if (typeof s.sfx === 'string') voiceNote(a, [s.start, 0, 1.2, .45, s.sfx]);
      }
    });
    /* a música abaixa sozinha quando alguém fala */
    let g = 1; const step = 480; for (let i = 0; i < N; i += step) { const t = i / SR, s = S.find(x => t >= x.start && t < x.start + x.dur), goal = s && ((s.voice && (s.speech || []).some(q => t > s.start + q.start - .1 && t < s.start + q.start + q.dur + .2)) || s.loud) ? .3 : 1; g += (goal - g) * .06; for (let j = i; j < Math.min(N, i + step); j++) a[j] += mus[j] * (talk ? g * .85 : g); }
    const fo = Math.min(N, SR * .8); for (let i = 0; i < N; i++) { let s = Math.tanh(a[i]); if (i > N - fo) s *= (N - i) / fo; a[i] = s; }
    /* volume ao longo do tempo: move as barras de som e a batida */
    const L = Math.ceil(N / 1600), lv = new Float32Array(L); let mx = 1e-6; for (let i = 0; i < L; i++) { let q = 0; for (let j = i * 1600; j < Math.min(N, (i + 1) * 1600); j += 4) q += a[j] * a[j]; lv[i] = Math.sqrt(q / 400); if (lv[i] > mx) mx = lv[i]; } for (let i = 0; i < L; i++) lv[i] /= mx; o.levels = lv;
    if (talk) { const vl = new Float32Array(L); for (let i = 0; i < L; i++) { let q = 0; for (let j = i * 1600; j < Math.min(N, (i + 1) * 1600); j += 4) q += vox[j] * vox[j]; vl[i] = Math.min(1, Math.sqrt(q / 400) * 5.5); } o.vlev = vl; }
    return a;
  }
  async function pickAudio() {
    if (!self.AudioEncoder) return null;
    for (const [codec, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
      const cfg = { codec, sampleRate: SR, numberOfChannels: 2, bitrate: 128000 };
      try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { cfg, mux }; } catch (e) { /* tenta o próximo */ }
    }
    return null;
  }

  /* tamanhos múltiplos de 16: exigência comum dos codificadores de celular */
  async function pickVideo(o) {
    const list = [], br = (w, h) => Math.round(clamp(w * h * o.fps * .1, 2.5e6, 10e6));
    for (const [codec, mux] of [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42e028', 'avc'], ['avc1.42001f', 'avc'], ['vp09.00.40.08', 'vp9']])
      for (const s of [1, 2 / 3]) {
        const width = Math.max(16, Math.round(o.w * o.k * s / 16) * 16), height = Math.max(16, Math.round(o.h * o.k * s / 16) * 16);
        const cfg = { codec, width, height, framerate: o.fps, bitrate: br(width, height), latencyMode: 'quality' };
        if (mux === 'avc') cfg.avc = { format: 'avc' };
        try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) list.push({ cfg, mux }); } catch (e) { /* não suportado */ }
      }
    return list;
  }

  class SceneError extends Error {}
  async function render(o, vc, inp, pcm, ac) {
    const imgs = inp.images;
    const { width: W, height: H } = vc.cfg, cv = new OffscreenCanvas(W, H), c = cv.getContext('2d', { alpha: false });
    const M = self.Mp4Muxer, target = new M.ArrayBufferTarget();
    const mux = new M.Muxer({ target, fastStart: 'in-memory', firstTimestampBehavior: 'offset', video: { codec: vc.mux, width: W, height: H, frameRate: o.fps }, ...(pcm && ac ? { audio: { codec: ac.mux, numberOfChannels: 2, sampleRate: SR } } : {}) });
    let fail = null; const total = Math.round(o.dur * o.fps), v = Object.assign(helpers(c, o, imgs), { at() {} }), T = o.scenes.length ? timeline(o, W, H, inp, v) : null;
    const enc = new VideoEncoder({ output: (ch, meta) => mux.addVideoChunk(ch, meta), error: e => { fail = e; } });
    enc.configure(vc.cfg);
    try {
      for (let i = 0; i < total; i++) {
        if (fail) throw fail;
        v.t = i / o.fps; v.p = total > 1 ? i / (total - 1) : 1; seed = 1;
        v.dur = o.dur; if (c.reset) c.reset(); else cv.width = W;
        c.fillStyle = o.bg; c.fillRect(0, 0, W, H); c.scale(W / o.w, H / o.h);
        if (T) await T.load(v.t);
        try { if (T) T.frame(c, v.t); if (typeof spec.draw === 'function') { c.save(); v.at(c); spec.draw(c, v.t, v); c.restore(); } if (T) T.finish(c, v.t); } catch (e) { throw new SceneError((e && e.message || e) + ' (no segundo ' + v.t.toFixed(1) + ')'); }
        const f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / o.fps), duration: Math.round(1e6 / o.fps) });
        enc.encode(f, { keyFrame: i % (o.fps * 2) === 0 }); f.close();
        if (i % 5 === 0) post({ k: 'pct', p: i / total });
        while (enc.encodeQueueSize > 4 && !fail) await new Promise(r => setTimeout(r, 4));
      }
      await enc.flush(); if (fail) throw fail;
      if (pcm && ac) {
        let af = null; const ae = new AudioEncoder({ output: (ch, meta) => mux.addAudioChunk(ch, meta), error: e => { af = e; } }); ae.configure(ac.cfg);
        for (let i = 0; i < pcm.length && !af; i += SR / 10) {
          const mono = pcm.subarray(i, i + SR / 10), d = new Float32Array(mono.length * 2); d.set(mono); d.set(mono, mono.length);
          const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: mono.length, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / SR), data: d }); ae.encode(ad); ad.close();
        }
        await ae.flush(); if (af) throw af; ae.close();
      }
      mux.finalize(); return { buf: target.buffer, W, H };
    } finally { if (enc.state !== 'closed') enc.close(); }
  }

  let go = null, gotFrame = null;
  self.onmessage = e => { if (e.data && e.data.k === 'frame') { if (gotFrame) gotFrame(e.data.bmp); } else if (go) go(e.data); };
  const askFrame = (src, t) => new Promise(r => { gotFrame = r; post({ k: 'frame', src, t }); });

  /* junta cenas, transições e acabamento */
  function timeline(o, W, H, inp, v) {
    const S = o.scenes, mk = (w, h) => new OffscreenCanvas(w, h), U = Math.min(o.w, o.h) / 1080; S.forEach(s => { s._m = null; if (s.toon) s.toon.bg = null; }); let LA = null, LB = null; const tmp = mk(Math.max(8, W >> 3), Math.max(8, H >> 3)), gr = mk(256, 256), gx = gr.getContext('2d'), id = gx.createImageData(256, 256);
    for (let i = 0; i < id.data.length; i += 4) { const q = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = q; id.data[i + 3] = 255; } gx.putImageData(id, 0, 0);
    const held = new Map(), e = { w: o.w, h: o.h, U, k: W / o.w, voice: t => (o.vlev ? o.vlev[clamp(Math.floor(t * 30), 0, o.vlev.length - 1)] : .25 + .7 * Math.abs(Math.sin(t * 13) * Math.sin(t * 5.3 + 1))), time: 0, total: o.dur, media: it => K.isClip(it.src) ? (held.get(it) || {}).bmp || null : inp.images[it.src] || null, level: t => o.levels ? o.levels[clamp(Math.floor(t * 30), 0, o.levels.length - 1)] : 0, beat: () => o.beats ? (() => { let k = 0; while (k + 1 < o.beats.length && o.beats[k + 1] <= e.time) k++; return e.time < o.beats[0] ? 0 : Math.exp(-(e.time - o.beats[k]) * 9); })() : o.beatLen ? Math.exp(-((e.time % o.beatLen) / o.beatLen) * 5) : e.level(e.time) * .6 };
    e.custom = (c, sc, t) => { const g = [v.t, v.p, v.dur]; v.t = t; v.p = clamp(t / sc.dur); v.dur = sc.dur; try { sc.draw(c, t, v); } finally { [v.t, v.p, v.dur] = g; } };
    const at = t => { let i = S.length - 1; while (i > 0 && t < S[i].start) i--; const s = S[i], lt = t - s.start, tr = i && lt < s.trDur; return { s, lt, prev: tr ? S[i - 1] : null, p: tr ? lt / s.trDur : 1 }; };
    const paint = (L, s, t) => { const x = L.getContext('2d', { alpha: false }); if (x.reset) x.reset(); else L.width = W; x.scale(W / o.w, H / o.h); K.drawScene(x, e, s, t); };
    return {
      async load(t) {
        const a = at(t); for (const [s, lt] of [[a.s, a.lt], a.prev ? [a.prev, a.prev.dur + a.lt] : null].filter(Boolean)) for (const it of [s.bg && s.bg.src ? s.bg : null, ...s.items]) {
          if (!it || !it.src || !K.isClip(it.src)) continue; const inf = inp.clips[it.src]; if (!inf) continue; let q = (+it.from || 0) + Math.max(0, lt - (it.at || 0)) * num(it.speed, 1); const span = Math.max(.1, inf.dur - (+it.from || 0)); if (q > inf.dur - .05) q = (+it.from || 0) + ((q - (+it.from || 0)) % span); q = Math.max(0, Math.min(q, inf.dur - .04));
          const h = held.get(it); if (h && Math.abs(h.t - q) < .012) continue; const bmp = await askFrame(it.src, q); if (bmp) { if (h && h.bmp) h.bmp.close(); held.set(it, { t: q, bmp }); }
        }
      },
      frame(c, t) { e.time = t; const a = at(t); if (!a.prev) { K.drawScene(c, e, a.s, a.lt); return; } LA = LA || mk(W, H); LB = LB || mk(W, H); paint(LA, a.prev, a.prev.dur + a.lt); paint(LB, a.s, a.lt); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); K.transition(c, e, a.s.tr, LA, LB, a.p, W, H, a.s.P); c.restore(); },
      finish(c, t) { const a = at(t); K.finish(c, e, o.fx.concat(a.s.fx), a.s, t, W, H, tmp, gr); }
    };
  }
  /* só a lista de falas, para a tela de edição (inclui as que foram apagadas) */
  self.__lines = () => { try { const o = normalize(); post({ k: 'lines', say: o.scenes.flatMap(s => speech0(s).map((q, n) => ({ key: s._i + '_' + n, who: q.who, orig: String(q.text) }))) }); } catch (e) { post({ k: 'err', msg: String(e && e.message || e) }); } };
  self.__start = async () => {
    try {
      if (!self.VideoEncoder || !self.OffscreenCanvas) throw new Error('SEM_CODEC');
      const o = normalize();
      const m = spec.music, inp = await new Promise(r => { go = r; post({ k: 'need', named: o.images, media: K.sources(spec, o.scenes), music: m && m.src ? String(m.src) : '', narration: spec.narration && spec.narration.src ? String(spec.narration.src) : '', say: spec.narration && spec.narration.src ? [] : o.scenes.flatMap(speechOf).map(q => ({ key: q.key, who: q.who, fem: q.fem, age: q.age, emotion: q.emotion || '', orig: q.orig, text: q.text, pitch: q.pitch, rate: q.rate * (+spec.voiceRate || 1) })) }); });
      schedule(o, inp.voice || [], inp);
      if (inp.font && self.FontFace) try { const f = new FontFace('Figtree', inp.font, { weight: '300 900' }); await f.load(); self.fonts.add(f); } catch (e) { /* usa a fonte do sistema */ }
      let pcm = null, ac = null;
      try { pcm = audioTrack(o, inp); } catch (e) { throw new SceneError('som: ' + e.message); }
      if (pcm) ac = await pickAudio();
      const tries = await pickVideo(o); if (!tries.length) throw new Error('SEM_CODEC');
      let last = null;
      for (const vc of tries) {
        try {
          const r = await render(o, vc, inp, pcm, ac);
          post({ k: 'done', buf: r.buf, w: r.W, h: r.H, dur: o.dur, codec: vc.mux, audio: pcm ? (ac ? ac.mux : 'nenhum') : '', mute: o.scenes.some(s => s.speech && s.speech.length) && !o.scenes.some(s => s.voice) }, [r.buf]); return;
        } catch (e) { if (e instanceof SceneError) throw e; last = e; }
      }
      throw last;
    } catch (e) { post({ k: 'err', scene: e instanceof SceneError || /A cena/.test(e.message), msg: String(e && e.message || e) }); }
  };
})();
