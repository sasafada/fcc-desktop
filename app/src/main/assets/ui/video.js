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
  function finish(fn) { const r = running; running = null; if (r) { clearTimeout(r.dog); r.w.terminate(); URL.revokeObjectURL(r.u); } fn(); next(); }
  async function get(u, kind) { if (window.__inline && window.__inline[u] != null) return window.__inline[u]; const r = await fetch(u); if (!r.ok) throw new Error(u); return r[kind](); }

  async function next() {
    if (running || !queue.length) return;
    const j = queue.shift(), r = running = { j, w: { terminate() {} }, u: '', dog: 0 };
    set(j, 'run', { pct: 0 });
    const bad = (err, scene) => { if (running === r) finish(() => set(j, 'err', { err, scene: !!scene })); };
    try {
      if (!base) { const [m, w, font] = await Promise.all([get('vendor/mp4-muxer.js', 'text'), get('video-worker.js', 'text'), get('fonts/figtree.woff2', 'arrayBuffer')]); base = { src: m + '\n;' + w + '\n;', font }; }
      if (running !== r) return;
      const off = base.src.split('\n').length;
      r.u = URL.createObjectURL(new Blob([base.src, '(function(){\n', j.code, '\n})();\n;__start();'], { type: 'text/javascript' }));
      r.w = new Worker(r.u);
      const alive = () => { clearTimeout(r.dog); r.dog = setTimeout(() => bad('A cena travou ou ficou pesada demais. Peça uma versão mais simples.', true), 45000); };
      alive();
      r.w.onerror = e => { e.preventDefault && e.preventDefault(); bad((e.message || 'erro na cena').replace(/^Uncaught /, '') + (e.lineno > off ? ' (linha ' + (e.lineno - off) + ')' : ''), true); };
      r.w.onmessage = async e => {
        if (running !== r) return; const d = e.data; alive();
        if (d.k === 'pct') { j.pct = d.p; const s = j.el.querySelector('small'), b = j.el.querySelector('.v-bar i'); if (s && b) { s.textContent = 'Gravando o vídeo… ' + Math.round(d.p * 100) + '%'; b.style.width = d.p * 100 + '%'; } }
        if (d.k === 'need') {
          const images = {};
          for (const k of Object.keys(d.images || {})) {
            try { const q = await fetch(wsUrl(j.conv, String(d.images[k]))); if (!q.ok) throw 0; const bl = await q.blob(); let im = await createImageBitmap(bl); if (Math.max(im.width, im.height) > 2400) { const s = 2400 / Math.max(im.width, im.height); im = await createImageBitmap(bl, { resizeWidth: Math.round(im.width * s), resizeHeight: Math.round(im.height * s) }); } images[k] = im; }
            catch (x) { bad('Imagem não encontrada: ' + d.images[k], true); return; }
          }
          r.w.postMessage({ font: base.font, images }, Object.values(images));
        }
        if (d.k === 'err') bad(d.msg === 'SEM_CODEC' ? 'Este aparelho não conseguiu gravar vídeo pelo app. Atualize o "Android System WebView" na Play Store e tente de novo.' : d.msg, d.scene);
        if (d.k === 'done') {
          const info = Math.round(d.dur) + ' s · ' + d.w + '×' + d.h + ' · ' + H.size(d.buf.byteLength) + (d.codec !== 'avc' ? ' · VP9' : '') + (d.audio === 'nenhum' ? ' · sem som' : '');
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
    auto(conv, m) { let n = 0; (m.blocks || []).forEach(b => b.kind === 'text' && split(b.text || '').forEach(p => { if (p.code != null) { const j = jobOf(conv, m.id, n++, p.code); if (p.closed && (j.st === 'ask' || j.st === 'none')) start(j); } })); },
    stat(conv, path, size) { const j = jobs.get(conv + '|' + path); if (j && j.st === 'ask') set(j, size > 0 ? 'saved' : 'none'); },
    saved(conv, path, err) { const j = jobs.get(conv + '|' + path); if (err) H.toast('O vídeo não foi salvo: ' + err); else if (j) set(j, j.st, { kept: true }); },
    async open(conv, path) {
      const box = H.el('div', 'vcard'), v = document.createElement('video'); v.controls = true; v.playsInline = true; box.appendChild(v);
      try { const r = await fetch(wsUrl(conv, path)); if (!r.ok) throw 0; v.src = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' })); } catch (e) { H.toast('Não consegui abrir o vídeo.'); return null; }
      return box;
    }
  };
})();
