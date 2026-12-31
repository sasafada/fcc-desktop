/* Vídeos da conversa: acha os blocos ```video, gera o MP4 no aparelho, mostra, salva e compartilha. */
(function () {
  'use strict';
  const FENCE = /```video[^\n]*\n([\s\S]*?)(\n```|$)/g;
  let H = null, running = null, base = null;
  const jobs = new Map(), queue = [];
  const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';
  const wsUrl = (conv, path) => '/ws/' + encodeURIComponent(conv) + '/' + path.split('/').map(encodeURIComponent).join('/');

  /* separa o texto da resposta em partes: texto comum e cenas de vídeo */
  function split(text) {
    const out = []; let i = 0, m; FENCE.lastIndex = 0;
    while ((m = FENCE.exec(text))) { if (m.index > i) out.push({ text: text.slice(i, m.index) }); out.push({ code: m[1], closed: !!m[2] }); i = FENCE.lastIndex; if (!m[2]) break; }
    if (i < text.length) out.push({ text: text.slice(i) });
    return out;
  }
  function jobOf(conv, msgId, n, code) {
    const t = /title\s*:\s*(["'`])(.*?)\1/.exec(code), title = t ? t[2] : 'Vídeo';
    const path = 'videos/' + slug(title) + '-' + String(msgId).replace(/[^\w]/g, '').slice(-6) + (n ? '-' + n : '') + '.mp4', key = conv + '|' + path;
    let j = jobs.get(key);
    if (!j) { j = { key, conv, path, title, code, st: 'ask', pct: 0, el: H.el('div', 'vcard') }; jobs.set(key, j); paint(j); H.N.post({ a: 'stat', conv, path }); }
    j.code = code; return j;
  }
  function button(label, icon, cls, fn) { const b = H.el('button', 'btn ' + cls, (icon ? H.ic(icon) : '') + H.esc(label)); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function paint(j) {
    const e = j.el; e.textContent = '';
    const head = H.el('div', 'v-head', H.ic('film', 'acc') + '<span class="rt"><b>' + H.esc(j.title) + '</b><small></small></span>'), sub = H.el('div', 'btns');
    const say = s => { head.querySelector('small').textContent = s; };
    if (j.st === 'done') { const v = document.createElement('video'); v.src = j.url; v.controls = true; v.playsInline = true; v.loop = true; v.preload = 'auto'; v.addEventListener('loadedmetadata', () => H.changed(), { once: true }); e.appendChild(v); }
    e.appendChild(head);
    if (j.st === 'ask') say('Vídeo MP4');
    if (j.st === 'none') { say('Ainda não foi gerado'); sub.append(button('Gerar vídeo', 'play', 'primary', () => start(j))); }
    if (j.st === 'wait') say('Na fila…');
    if (j.st === 'run') { say('Gravando o vídeo… ' + Math.round(j.pct * 100) + '%'); const b = H.el('div', 'v-bar', '<i></i>'); b.firstChild.style.width = j.pct * 100 + '%'; e.appendChild(b); sub.append(button('Cancelar', '', '', () => cancel(j))); }
    if (j.st === 'saving') say('Salvando…');
    if (j.st === 'saved') { say('MP4 pronto'); sub.append(button('Assistir', 'play', 'primary', () => load(j))); }
    if (j.st === 'done') say(j.info || 'MP4 pronto');
    if (j.st === 'saved' || (j.st === 'done' && j.kept)) sub.append(button('Salvar na galeria', 'down2', j.st === 'done' ? 'primary' : '', () => H.N.post({ a: 'videoExport', conv: j.conv, path: j.path, share: false })), button('Compartilhar', 'share', '', () => H.N.post({ a: 'videoExport', conv: j.conv, path: j.path, share: true })));
    if (j.st === 'err') {
      say('Não deu para gerar o vídeo'); e.appendChild(H.el('p', 'v-err', H.esc(j.err)));
      if (j.scene) sub.append(button('Pedir correção à IA', '', 'primary', () => H.send('O vídeo deu este erro: "' + j.err + '". Corrija e mande o bloco de vídeo completo de novo.')));
      sub.append(button('Tentar de novo', '', '', () => start(j)));
    }
    if (sub.childNodes.length) e.appendChild(sub);
  }
  function set(j, st, more) { Object.assign(j, { st }, more); paint(j); H.changed(); }

  async function load(j) {
    try { const r = await fetch(wsUrl(j.conv, j.path)); if (!r.ok) throw 0; j.url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' })); set(j, 'done', { kept: true, info: 'MP4 pronto' }); const v = j.el.querySelector('video'); v.play().catch(() => {}); }
    catch (e) { H.toast('Não encontrei o arquivo do vídeo.'); set(j, 'none'); }
  }
  function start(j) { if (j.st === 'run' || j.st === 'wait') return; if (j.url) { URL.revokeObjectURL(j.url); j.url = null; } queue.push(j); set(j, 'wait'); next(); }
  function cancel(j) { if (running && running.j === j) finish(() => set(j, 'none')); }
  const awake = on => H.N.post({ a: 'awake', on });
  function finish(fn) { const r = running; running = null; if (!queue.length) awake(false); if (r) { clearTimeout(r.dog); r.w.terminate(); URL.revokeObjectURL(r.u); Object.values(r.clips || {}).forEach(c => { c.v.removeAttribute('src'); c.v.load(); URL.revokeObjectURL(c.u); }); } fn(); next(); }
  async function get(u, kind) { if (window.__inline && window.__inline[u] != null) return window.__inline[u]; const r = await fetch(u); if (!r.ok) throw new Error(u); return r[kind](); }

  /* ---------- material da cena: fotos, vídeos, música e narração ---------- */
  const oneAudio = async buf => { try { const b = await new OfflineAudioContext(1, 48000, 48000).decodeAudioData(buf), L = b.getChannelData(0), out = new Float32Array(L); if (b.numberOfChannels > 1) { const R = b.getChannelData(1); for (let i = 0; i < out.length; i++) out[i] = (L[i] + R[i]) / 2; } return out; } catch (e) { return null; } };
  const wsBlob = async (conv, p) => { const q = await fetch(wsUrl(conv, String(p).replace(/^\/workspace\//, '').replace(/^\.\//, ''))); if (!q.ok) throw new Error('Arquivo não encontrado: ' + p); return q.blob(); };
  async function picture(conv, p) { const bl = await wsBlob(conv, p); let im; try { im = await createImageBitmap(bl); } catch (e) { throw new Error('Não consegui abrir a imagem: ' + p); } const m = Math.max(im.width, im.height); return m > 2400 ? createImageBitmap(bl, { resizeWidth: Math.round(im.width * 2400 / m), resizeHeight: Math.round(im.height * 2400 / m), resizeQuality: 'high' }) : im; }
  function clipOf(bl, p) { return new Promise((ok, no) => { const v = document.createElement('video'), u = URL.createObjectURL(bl); v.muted = true; v.playsInline = true; v.preload = 'auto'; const t = setTimeout(() => no(new Error('O vídeo demorou para abrir: ' + p)), 20000); v.onloadeddata = () => { clearTimeout(t); ok({ v, u, dur: v.duration || 0 }); }; v.onerror = () => { clearTimeout(t); no(new Error('Este celular não consegue abrir o vídeo: ' + p)); }; v.src = u; }); }
  function frameAt(c, t) { return new Promise(ok => { const v = c.v; let done = false; const grab = async () => { if (done) return; done = true; clearTimeout(z); v.onseeked = null; try { const m = Math.max(v.videoWidth, v.videoHeight), k = Math.min(1, 1920 / m); ok(await createImageBitmap(v, { resizeWidth: Math.round(v.videoWidth * k), resizeHeight: Math.round(v.videoHeight * k) })); } catch (e) { ok(null); } }; const z = setTimeout(grab, 3000); if (Math.abs(v.currentTime - t) < .004) { grab(); return; } v.onseeked = grab; v.currentTime = t; }); }
  const said = new Map(), waitTts = new Map(); let ttsId = 0;
  function speak({ text, rate, pitch }) { const k = rate + '|' + pitch + '|' + text; if (!said.has(k)) said.set(k, new Promise(r => { const id = 't' + (++ttsId); const z = setTimeout(() => { waitTts.delete(id); r(null); }, 40000); waitTts.set(id, async b64 => { clearTimeout(z); waitTts.delete(id); if (!b64) { said.delete(k); r(null); return; } const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); r(await oneAudio(u.buffer)); }); H.N.raw({ a: 'tts', id, text, rate, pitch }); })); return said.get(k); }
  async function gather(r, d, tick) {
    const j = r.j, images = {}, clips = {}, audio = {}; r.clips = {};
    for (const [n, p] of Object.entries(d.named || {})) { tick('Abrindo fotos…'); images[n] = await picture(j.conv, p); }
    for (const [p, kind] of Object.entries(d.media || {})) { tick('Abrindo ' + p.split('/').pop() + '…'); if (kind === 'image') images[p] = await picture(j.conv, p); else { const bl = await wsBlob(j.conv, p), c = await clipOf(bl, p); r.clips[p] = c; clips[p] = { dur: c.dur }; const a = await oneAudio(await bl.arrayBuffer()); if (a) audio[p] = a; } }
    if (d.music) { tick('Abrindo a música…'); const a = await oneAudio(await (await wsBlob(j.conv, d.music)).arrayBuffer()); if (!a) throw new Error('Não consegui abrir a música: ' + d.music); audio[d.music] = a; }
    const voice = []; for (let i = 0; i < d.say.length; i++) { tick('Gravando as vozes… ' + (i + 1) + '/' + d.say.length); const p = await speak(d.say[i]); voice.push(p ? new Float32Array(p) : null); }
    return { images, clips, audio, voice };
  }

  async function next() {
    if (running || !queue.length) return;
    const j = queue.shift(), r = running = { j, w: { terminate() {} }, u: '', dog: 0 };
    awake(true); set(j, 'run', { pct: 0 });
    const bad = (err, scene) => { if (running !== r) return; finish(() => set(j, 'err', { err, scene: !!scene })); if (scene && j.auto) { j.auto = false; H.autofix(j.conv, err); } };
    try {
      if (!base) { const [m, w, font] = await Promise.all([get('vendor/mp4-muxer.js', 'text'), Promise.all([get('../skills/criar-jogo/three.min.js', 'text'), get('video-toon.js', 'text'), get('video-3d.js', 'text'), get('video-kit.js', 'text'), get('video-worker.js', 'text')]).then(x => x.join('\n;')), get('fonts/figtree.woff2', 'arrayBuffer')]); base = { src: m + '\n;' + w + '\n;', font }; }
      if (running !== r) return;
      const off = base.src.split('\n').length;
      r.u = URL.createObjectURL(new Blob([base.src, '(function(){\n', j.code, '\n})();\n;__start();'], { type: 'text/javascript' }));
      r.w = new Worker(r.u);
      const alive = () => { clearTimeout(r.dog); r.dog = setTimeout(() => bad('A cena travou ou ficou pesada demais. Peça uma versão mais simples.', true), 45000); };
      alive();
      r.w.onerror = e => { e.preventDefault && e.preventDefault(); bad((e.message || 'erro na cena').replace(/^Uncaught /, '') + (e.lineno > off ? ' (linha ' + (e.lineno - off) + ')' : ''), true); };
      r.w.onmessage = async e => {
        if (running !== r) return; const d = e.data; alive();
        if (d.k === 'pct') { j.pct = d.p; if (!j.el.querySelector('.v-bar')) return; const s = j.el.querySelector('small'), b = j.el.querySelector('.v-bar i'); if (s && b) { s.textContent = 'Gravando o vídeo… ' + Math.round(d.p * 100) + '%'; b.style.width = d.p * 100 + '%'; } }
        if (d.k === 'need') {
          const tick = t => { alive(); const s = j.el.querySelector('small'); if (s) s.textContent = t; };
          try { const g = await gather(r, d, tick); if (running !== r) return; r.w.postMessage({ font: base.font, ...g }, Object.values(g.images)); }
          catch (x) { bad(x.message || String(x), true); }
        }
        if (d.k === 'frame') { const c = r.clips[d.src], bmp = c ? await frameAt(c, d.t) : null; if (running === r) r.w.postMessage({ k: 'frame', bmp }, bmp ? [bmp] : []); }
        if (d.k === 'err') bad(d.msg === 'SEM_CODEC' ? 'Este aparelho não conseguiu gravar vídeo pelo app. Atualize o "Android System WebView" na Play Store e tente de novo.' : d.msg, d.scene);
        if (d.k === 'done') {
          const info = Math.round(d.dur) + ' s · ' + d.w + '×' + d.h + ' · ' + H.size(d.buf.byteLength) + (d.codec !== 'avc' ? ' · VP9' : '') + (d.audio === 'nenhum' ? ' · sem som' : '') + (d.mute ? ' · sem voz' : '');
          if (d.mute) H.toast('Este celular não gerou a voz. O vídeo saiu com legendas.');
          j.url = URL.createObjectURL(new Blob([d.buf], { type: 'video/mp4' }));
          finish(() => set(j, 'done', { info, kept: false }));
          upload(j, new Uint8Array(d.buf));
        }
      };
    } catch (e) { bad('Não consegui preparar o gravador: ' + e.message); }
  }
  /* manda o arquivo ao Android em pedaços, para guardar na pasta da conversa */
  async function upload(j, u8) {
    const STEP = 393216, n = Math.ceil(u8.length / STEP);
    for (let i = 0; i < n; i++) {
      let s = ''; const p = u8.subarray(i * STEP, (i + 1) * STEP); for (let k = 0; k < p.length; k += 8192) s += String.fromCharCode.apply(null, p.subarray(k, k + 8192));
      H.N.raw({ a: 'videoPart', conv: j.conv, path: j.path, i, last: i === n - 1, size: u8.length, data: btoa(s) }); await new Promise(r => setTimeout(r, 0));
    }
  }

  window.Video = {
    init(h) { H = h; }, split,
    writing() { return H.el('div', 'vcard', '<div class="v-head"><i class="spin"></i><span class="rt"><b>Escrevendo o vídeo…</b><small>A IA está montando as cenas</small></span></div>'); },
    card(conv, msgId, n, code) { return jobOf(conv, msgId, n, code).el; },
    /* resposta acabou agora: grava sozinho */
    auto(conv, m) { let n = 0; (m.blocks || []).forEach(b => b.kind === 'text' && split(b.text || '').forEach(p => { if (p.code != null) { const j = jobOf(conv, m.id, n++, p.code); if (p.closed && (j.st === 'ask' || j.st === 'none')) { j.auto = true; start(j); } } })); },
    tts(id, b64) { const f = waitTts.get(id); if (f) f(b64); },
    stat(conv, path, size) { const j = jobs.get(conv + '|' + path); if (j && j.st === 'ask') set(j, size > 0 ? 'saved' : 'none'); },
    saved(conv, path, err) { const j = jobs.get(conv + '|' + path); if (err) H.toast('O vídeo não foi salvo: ' + err); else if (j) set(j, j.st, { kept: true }); },
    async open(conv, path) {
      const box = H.el('div', 'vcard'), v = document.createElement('video'); v.controls = true; v.playsInline = true; box.appendChild(v);
      try { const r = await fetch(wsUrl(conv, path)); if (!r.ok) throw 0; v.src = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' })); } catch (e) { H.toast('Não consegui abrir o vídeo.'); return null; }
      return box;
    }
  };
})();
