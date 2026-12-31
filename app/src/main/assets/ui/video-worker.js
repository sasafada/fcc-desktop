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
  let spec = null, seed = 1;
  self.video = (s) => { spec = s; };
  /* mesmo sorteio em todo quadro: Math.random() dentro de draw() não faz a imagem tremer */
  Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const num = (x, d) => (Number.isFinite(+x) && +x > 0 ? +x : d);

  function normalize() {
    if (!spec || typeof spec.draw !== 'function') throw new Error('A cena não chamou video({ ..., draw(c, t, v) { ... } }).');
    let w = num(spec.width, 1080), h = num(spec.height, 1920);
    const k = Math.min(1, 1920 / Math.max(w, h), 1088 / Math.min(w, h));
    return { w, h, k, fps: clamp(Math.round(num(spec.fps, 30)), 10, 30), dur: clamp(num(spec.duration, 8), 1, 60), bg: spec.background || '#000', images: spec.images || {} };
  }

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
  function audioTrack(o) {
    const notes = Array.isArray(spec.notes) ? spec.notes : null, fn = typeof spec.sound === 'function' ? spec.sound : null;
    if (!notes && !fn) return null;
    const N = Math.round(o.dur * SR), a = new Float32Array(N), TAU = 2 * Math.PI;
    if (fn) for (let i = 0; i < N; i++) { const s = +fn(i / SR); a[i] = s === s ? s : 0; }
    (notes || []).slice(0, 4000).forEach(q => {
      const n = Array.isArray(q) ? { t: q[0], n: q[1], d: q[2], v: q[3], type: q[4] } : { t: q.t || 0, n: q.note != null ? q.note : q.freq, d: q.dur, v: q.vol, type: q.type };
      const f = freq(n.n), d = clamp(num(n.d, .3), .02, 20), vol = clamp(n.v == null ? .3 : +n.v || 0), s0 = Math.max(0, Math.round((+n.t || 0) * SR)), len = Math.min(N - s0, Math.round((d + .12) * SR));
      let ph = 0, ns = 1;
      for (let i = 0; i < len; i++) {
        const x = i / SR; let s;
        switch (n.type) {
          case 'kick': ph += (45 + 110 * Math.exp(-x * 28)) / SR; s = Math.sin(TAU * ph) * Math.exp(-x * 9); break;
          case 'hat': case 'noise': case 'snare': ns = (ns * 16807) % 2147483647; s = (ns / 1073741823 - 1) * Math.exp(-x * (n.type === 'hat' ? 60 : n.type === 'snare' ? 18 : 3)); break;
          default: { ph = (ph + f / SR) % 1; s = n.type === 'square' ? (ph < .5 ? .5 : -.5) : n.type === 'sawtooth' || n.type === 'saw' ? (2 * ph - 1) * .6 : n.type === 'triangle' ? 1 - 4 * Math.abs(ph - .5) : Math.sin(TAU * ph); s *= Math.min(1, x / .012) * Math.min(1, Math.max(0, (d + .12 - x) / .12)); }
        }
        a[s0 + i] += s * vol;
      }
    });
    const fo = Math.min(N, SR * .4);
    for (let i = 0; i < N; i++) { let s = Math.tanh(a[i]); if (i > N - fo) s *= (N - i) / fo; a[i] = s; }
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
    const list = [], br = (w, h) => Math.round(clamp(w * h * o.fps * .11, 1.5e6, 9e6));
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
  async function render(o, vc, imgs, pcm, ac) {
    const { width: W, height: H } = vc.cfg, cv = new OffscreenCanvas(W, H), c = cv.getContext('2d', { alpha: false });
    const M = self.Mp4Muxer, target = new M.ArrayBufferTarget();
    const mux = new M.Muxer({ target, fastStart: 'in-memory', firstTimestampBehavior: 'offset', video: { codec: vc.mux, width: W, height: H, frameRate: o.fps }, ...(pcm && ac ? { audio: { codec: ac.mux, numberOfChannels: 2, sampleRate: SR } } : {}) });
    let fail = null; const total = Math.round(o.dur * o.fps), v = helpers(c, o, imgs);
    const enc = new VideoEncoder({ output: (ch, meta) => mux.addVideoChunk(ch, meta), error: e => { fail = e; } });
    enc.configure(vc.cfg);
    try {
      for (let i = 0; i < total; i++) {
        if (fail) throw fail;
        v.t = i / o.fps; v.p = total > 1 ? i / (total - 1) : 1; seed = 1;
        if (c.reset) c.reset(); else cv.width = W;
        c.fillStyle = o.bg; c.fillRect(0, 0, W, H); c.scale(W / o.w, H / o.h);
        try { spec.draw(c, v.t, v); } catch (e) { throw new SceneError((e && e.message || e) + ' (no segundo ' + v.t.toFixed(1) + ')'); }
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

  let go = null;
  self.onmessage = e => { if (go) go(e.data); };
  self.__start = async () => {
    try {
      if (!self.VideoEncoder || !self.OffscreenCanvas) throw new Error('SEM_CODEC');
      const o = normalize();
      const inp = await new Promise(r => { go = r; post({ k: 'need', images: o.images }); });
      if (inp.font && self.FontFace) try { const f = new FontFace('Figtree', inp.font, { weight: '300 900' }); await f.load(); self.fonts.add(f); } catch (e) { /* usa a fonte do sistema */ }
      let pcm = null, ac = null;
      try { pcm = audioTrack(o); } catch (e) { throw new SceneError('som: ' + e.message); }
      if (pcm) ac = await pickAudio();
      const tries = await pickVideo(o); if (!tries.length) throw new Error('SEM_CODEC');
      let last = null;
      for (const vc of tries) {
        try {
          const r = await render(o, vc, inp.images, pcm, ac);
          post({ k: 'done', buf: r.buf, w: r.W, h: r.H, dur: o.dur, codec: vc.mux, audio: pcm ? (ac ? ac.mux : 'nenhum') : '' }, [r.buf]); return;
        } catch (e) { if (e instanceof SceneError) throw e; last = e; }
      }
      throw last;
    } catch (e) { post({ k: 'err', scene: e instanceof SceneError || /A cena/.test(e.message), msg: String(e && e.message || e) }); }
  };
})();
