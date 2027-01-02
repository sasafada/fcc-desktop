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
    if (j.st === 'saved' || (j.st === 'done' && j.kept) || j.st === 'none') sub.append(button('Editar falas', 'edit', '', () => edit(j)));
    if (j.st === 'done' && j.kept && j.tip) { const t = H.el('button', 'v-tip', H.ic('mic') + '<span>Quer uma voz mais natural? Use a voz de IA</span>'); t.type = 'button'; t.addEventListener('click', () => H.voiceSheet(() => { if (H.voice().mode === 'ai' && H.voice().hasKey) start(j); })); e.appendChild(t); }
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
  const said = new Map(), waitTts = new Map(), waitAi = new Map(); let ttsId = 0;
  const bytes = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  /* tira o silêncio das pontas e deixa todas as vozes no mesmo volume */
  function tidy(x) {
    if (!x || !x.length) return null; const B = 480; let pk = 0; const E = []; for (let i = 0; i < x.length; i += B) { let s = 0, n = Math.min(B, x.length - i); for (let j = 0; j < n; j++) { const v = x[i + j]; s += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); } E.push(Math.sqrt(s / n)); }
    if (pk < .004) return null; const top = Math.max(...E), th = top * .035; let a = 0, b = E.length - 1; while (a < b && E[a] < th) a++; while (b > a && E[b] < th) b--; const y = x.slice(Math.max(0, (a - 3) * B), Math.min(x.length, (b + 7) * B)), on = E.filter(v => v > top * .12), rms = Math.sqrt(on.reduce((q, v) => q + v * v, 0) / on.length), g = Math.min(.93 / pk, .14 / rms); for (let i = 0; i < y.length; i++) y[i] *= g; const f = Math.min(240, y.length >> 1); for (let i = 0; i < f; i++) { y[i] *= i / f; y[y.length - 1 - i] *= i / f; } return y;
  }
  function speak({ text, rate, pitch }) { const k = rate + '|' + pitch + '|' + text; if (!said.has(k)) said.set(k, new Promise(r => { const id = 't' + (++ttsId); const z = setTimeout(() => { waitTts.delete(id); said.delete(k); r(null); }, 40000); waitTts.set(id, async b64 => { clearTimeout(z); waitTts.delete(id); if (!b64) { said.delete(k); r(null); return; } r(tidy(await oneAudio(bytes(b64)))); }); H.N.raw({ a: 'tts', id, text, rate, pitch }); })); return said.get(k); }

  /* ---------- voz por IA: um pedido por personagem, depois separa as falas pelas pausas ---------- */
  const VOX = { m: ['Achird', 'Orus', 'Zubenelgenubi', 'Iapetus', 'Fenrir', 'Schedar'], f: ['Aoede', 'Despina', 'Laomedeia', 'Kore', 'Callirrhoe', 'Autonoe'], mo: ['Algenib', 'Charon'], fo: ['Gacrux', 'Vindemiatrix'], k: ['Leda', 'Zephyr'] };
  const FEEL = { angry: 'angry and indignant', cry: 'tearful and dramatic', sad: 'sad and wistful', joy: 'thrilled and laughing', happy: 'cheerful', love: 'tender and in love', surprised: 'astonished', scared: 'frightened', worried: 'worried', confused: 'confused', sleepy: 'sleepy', smug: 'smug and sly', shy: 'shy' };
  function castVoices(say, narr) {
    const G = new Map(), used = new Set([narr]); say.forEach((q, i) => { const id = q.who || ''; if (!G.has(id)) { let v = narr, up = 1; if (id) { const old = q.age === 'old', kid = /kid|baby|pet/.test(q.age), L = kid ? VOX.k : old ? (q.fem ? VOX.fo : VOX.mo) : q.fem ? VOX.f : VOX.m; v = L.find(x => !used.has(x)) || L[G.size % L.length]; up = q.age === 'baby' || q.age === 'pet' ? 1.16 : kid ? 1.07 : 1; } used.add(v); G.set(id, { id, voice: v, up, at: [], emo: {} }); } const g = G.get(id); g.at.push(i); if (q.emotion) g.emo[q.emotion] = (g.emo[q.emotion] || 0) + 1; });
    return [...G.values()].map(g => { const e = Object.entries(g.emo).sort((a, b) => b[1] - a[1]).map(x => FEEL[x[0]]).filter(Boolean)[0]; return { ...g, style: g.id ? 'expressive cartoon character, ' + (e || 'lively') : 'energetic viral storyteller, fast-paced, curious and suspenseful' }; });
  }
  /* corta o áudio em n falas: procura a combinação de pausas que melhor bate com o tamanho de cada texto */
  function cut(x, texts) {
    const n = texts.length; if (n === 1) return [x]; const B = 480, E = []; for (let i = 0; i < x.length; i += B) { let s = 0; const m = Math.min(B, x.length - i); for (let j = 0; j < m; j++) s += x[i + j] * x[i + j]; E.push(Math.sqrt(s / m)); } const th = Math.max(...E) * .045; let a = 0, b = E.length - 1; while (a < b && E[a] < th) a++; while (b > a && E[b] < th) b--;
    const P = []; for (let i = a; i <= b; i++) if (E[i] < th) { let j = i; while (j <= b && E[j] < th) j++; if (j - i >= 18) P.push([i, j]); i = j; } if (P.length < n - 1) return null;
    const L = texts.map(t => t.length + 4), voiced = (b - a + 1) - P.reduce((s, p) => s + Math.min(60, p[1] - p[0]) * .8, 0), un = voiced / L.reduce((s, v) => s + v, 0), pmax = Math.max(...P.map(p => p[1] - p[0])), M = P.length, INF = 1e9;
    /* D[k][j]: melhor custo com a fala k terminando na pausa j (M = fim) */
    const s0 = j => (j < 0 ? a : P[j][1]), e0 = j => (j === M ? b + 1 : P[j][0]), cost = (k, i, j) => { const d = Math.log((e0(j) - s0(i)) / (L[k] * un)), pen = j === M ? 0 : 1.3 * (1 - (P[j][1] - P[j][0]) / pmax); return d * d + pen; }; const D = Array.from({ length: n }, () => new Array(M + 1).fill(INF)), W = Array.from({ length: n }, () => new Array(M + 1).fill(-1)); for (let j = 0; j <= M; j++) D[0][j] = cost(0, -1, j);
    for (let k = 1; k < n; k++) for (let j = k; j <= M; j++) for (let i = k - 1; i < j; i++) { const c = D[k - 1][i] + cost(k, i, j); if (c < D[k][j]) { D[k][j] = c; W[k][j] = i; } } if (D[n - 1][M] / n > 1.1) return null;
    const out = new Array(n); let j = M; for (let k = n - 1; k >= 0; k--) { const i = k ? W[k][j] : -1; out[k] = x.slice(s0(i) * B, e0(j) * B); j = i; } return out;
  }
  const ask = (text, voice, style, engine) => new Promise((ok, no) => { const id = 'a' + (++ttsId), z = setTimeout(() => { waitAi.delete(id); no(new Error('A voz de IA demorou demais.')); }, 200000); waitAi.set(id, d => { clearTimeout(z); waitAi.delete(id); if (d.error) { const e = new Error(d.error); e.wait = d.wait || 0; no(e); } else ok(d.data); }); H.N.post({ a: 'aiTts', id, text, voice, style, engine }); });
  async function askWait(t, v, s, tick) { for (let n = 0; ; n++) try { return await oneAudio(bytes(await ask(t, v, s))); } catch (e) { if (!e.wait || n > 2) throw e; for (let k = e.wait; k > 0; k--) { tick('O Google pediu uma pausa: ' + k + ' s'); await new Promise(r => setTimeout(r, 1000)); } } }
  const faster = (x, k) => { if (k === 1) return x; const y = new Float32Array(Math.floor(x.length / k)); for (let i = 0; i < y.length; i++) { const p = i * k, a = p | 0; y[i] = x[a] + ((x[a + 1] || 0) - x[a]) * (p - a); } return y; };
  const dot = t => t.trim() + (/[.!?…]$/.test(t.trim()) ? '' : '.');
  async function aiVoices(say, out, tick, live) {
    const todo = say.map((q, i) => i).filter(i => !out[i]), G = castVoices(say, H.voice().narrator).map(g => ({ ...g, at: g.at.filter(i => todo.includes(i)) })).filter(g => g.at.length); let n = 0;
    for (const g of G) { if (!live()) return; tick('Criando as vozes… ' + (++n) + '/' + G.length); const T = g.at.map(i => dot(say[i].text)); let parts = null; const x = await askWait(T.join(' <long pause>\n'), g.voice, g.style, tick); if (!x) throw new Error('O áudio da IA veio com defeito.'); parts = cut(x, T); if (!parts) { parts = []; for (let k = 0; k < T.length; k++) { if (!live()) return; tick('Criando as vozes… ' + n + '/' + G.length + ' (' + (k + 1) + ')'); parts.push(await askWait(T[k], g.voice, g.style, tick)); } } g.at.forEach((i, k) => { const y = tidy(parts[k]); out[i] = y && faster(y, g.up); }); }
  }
  const same = t => plain(t).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  /* ElevenLabs: uma fala por vez, com a emoção marcada no texto; cada personagem ganha outra voz da conta */
  const TAG = { angry: 'angry', cry: 'crying', sad: 'sad', joy: 'excited', happy: 'happy', love: 'warmly', surprised: 'surprised', scared: 'scared', worried: 'worried', confused: 'confused', sleepy: 'sleepy', smug: 'mischievously', shy: 'shyly' };
  function castEleven(say, narr, list) {
    const C = new Map([['', narr]]), used = new Set([narr]), me = list.find(v => v.id === narr), std = !me || me.std, pool = list.filter(v => (std ? v.std : true)); say.forEach(q => { const id = q.who || ''; if (C.has(id)) return; const old = q.age === 'old', young = /kid|baby|pet/.test(q.age), g = pool.filter(v => v.fem === !!q.fem), L = [...g.filter(v => old ? /old/.test(v.age) && !/middle/.test(v.age) : young ? /young/.test(v.age) : !/^old$/.test(v.age)), ...g, ...pool], v = L.find(x => !used.has(x.id)) || L[0]; if (v) { used.add(v.id); C.set(id, v.id); } else C.set(id, narr); });
    return say.map(q => ({ voice: C.get(q.who || ''), text: (TAG[q.emotion] ? '[' + TAG[q.emotion] + '] ' : '') + dot(plain(q.text)), up: q.age === 'baby' || q.age === 'pet' ? 1.2 : q.age === 'kid' ? 1.12 : 1 }));
  }
  async function elevenVoices(say, out, tick, live) {
    const d = await new Promise(ok => H.elevenList(ok)); if (d.error) throw new Error(d.error); const L = castEleven(say, H.voice().elevenVoice, d.list), todo = say.map((q, i) => i).filter(i => !out[i]);
    for (const [n, i] of todo.entries()) { if (!live()) return; tick('Gravando com a ElevenLabs… ' + (n + 1) + '/' + todo.length); const x = await oneAudio(bytes(await ask(L[i].text, L[i].voice, '', 'eleven'))); if (!x) throw new Error('O áudio da ElevenLabs veio com defeito.'); const y = tidy(x); out[i] = y && faster(y, L[i].up); }
  }
  async function voices(j, say, tick, live) {
    const out = new Array(say.length).fill(null); for (let i = 0; i < say.length; i++) if (j.rec && j.rec[say[i].key]) { try { out[i] = tidy(await oneAudio(await (await wsBlob(j.conv, recPath(j, say[i].key))).arrayBuffer())); } catch (e) { /* usa a outra voz */ } }
    /* falas que a pessoa já gravou em outra versão deste vídeo */
    for (let i = 0; i < say.length; i++) if (!out[i] && j.lib) { const p = j.lib[same(say[i].text)]; if (p) try { out[i] = tidy(await oneAudio(await (await wsBlob(j.conv, p)).arrayBuffer())); } catch (e) { /* segue com a outra voz */ } }
    j.voz = out.some(Boolean) ? 'mic' : 'phone'; const V = H.voice();
    if (H.elevenOn() && out.some(v => !v)) { try { await elevenVoices(say, out, tick, live); j.voz = 'ai'; } catch (e) { H.toast(e.message + ' Completei com a voz do celular.'); } }
    else if (V.mode === 'ai' && V.hasKey && out.some(v => !v)) { const mine = out.slice(); try { await aiVoices(say, out, tick, live); j.voz = 'ai'; } catch (e) { for (let i = 0; i < out.length; i++) out[i] = mine[i]; H.toast(e.message + ' Usei a voz do celular.'); } }
    for (let i = 0; i < say.length; i++) if (!out[i] && live()) { tick('Gravando as vozes… ' + (i + 1) + '/' + say.length); const p = await speak(say[i]); out[i] = p; } return out.map(p => (p ? new Float32Array(p) : null));
  }
  const recPath = (j, k) => j.path.replace(/\.mp4$/, '-voz/' + k + '.wav');

  /* ---------- editar: trocar falas e gravar com a própria voz, sem gastar IA ---------- */
  function linesOf(j) { return new Promise(async (ok, no) => { try { await prepare(); } catch (e) { no(e); return; } const u = URL.createObjectURL(new Blob([base.src, '(function(){\n', j.code, '\n})();\n;__lines();'], { type: 'text/javascript' })), w = new Worker(u), z = setTimeout(() => end(no, new Error('Demorou demais para ler o roteiro.')), 15000), end = (f, v) => { clearTimeout(z); w.terminate(); URL.revokeObjectURL(u); f(v); }; w.onerror = e => { e.preventDefault(); end(no, new Error('O roteiro tem um erro.')); }; w.onmessage = e => { if (e.data.k === 'lines') end(ok, e.data.say); else if (e.data.k === 'err') end(no, new Error(e.data.msg)); }; }); }
  let ed = null;
  async function edit(j) {
    if (j.st === 'run' || j.st === 'wait') { H.toast('Espere a gravação terminar.'); return; } let L; try { L = await linesOf(j); } catch (e) { H.toast(e.message); return; } if (!L.length) { H.toast('Este vídeo não tem falas.'); return; }
    const box = H.el('div', 'falas'), V = H.voice(), top = H.el('button', 'row vz', H.ic('mic') + '<span class="rt"><b>' + (H.elevenOn() ? 'Voz da ElevenLabs' : V.mode === 'ai' && V.hasKey ? 'Voz de IA' : 'Voz do celular') + '</b><small>Toque para trocar a voz</small></span>' + H.ic('next', 'dim')); top.type = 'button'; top.addEventListener('click', () => { keep(); H.voiceSheet(() => edit(j)); }); box.appendChild(top); ed = { j, rows: {}, on: null };
    const rows = ed.rows; let was = null; const keep = () => { const m = {}, all = {}; L.forEach(q => { const t = rows[q.key].ta.value.trim(); all[q.key] = { who: q.who || 'Narrador', de: plain(q.orig), para: t }; if (t !== plain(q.orig)) m[q.key] = t; }); j.lines = m; const now = JSON.stringify([all, j.rec]); if (now === was) return; was = now; H.N.post({ a: 'videoEdit', conv: j.conv, path: j.path, lines: m, all }); };
    L.forEach(q => { const r = H.el('div', 'fala', '<label>' + H.esc(q.who || 'Narrador') + '</label>'), ta = H.el('textarea', 'field'), b = H.el('div', 'btns'); ta.rows = 2; ta.maxLength = 600; ta.setAttribute('aria-label', 'Fala de ' + (q.who || 'Narrador')); ta.value = j.lines && j.lines[q.key] != null ? j.lines[q.key] : plain(q.orig); r.append(ta, b); box.appendChild(r); ed.rows[q.key] = { ta, b }; drawRec(q.key); }); ed.keep = keep;
    H.openSheet({ title: 'Editar vídeo', node: box, onClose: () => { if (ed && ed.on) H.N.post({ a: 'recStop' }); keep(); }, actions: [{ label: 'Gravar vídeo de novo', kind: 'primary', icon: 'film', onClick: () => { if (ed.on) H.N.post({ a: 'recStop' }); keep(); setTimeout(() => start(j), ed.on ? 700 : 0); } }] });
  }
  const plain = t => String(t).replace(/\*+/g, '');
  function drawRec(k) {
    if (!ed || !ed.rows[k]) return; const j = ed.j, b = ed.rows[k].b, has = j.rec && j.rec[k]; b.textContent = '';
    if (ed.on === k) { b.append(button('Parar', 'stop', 'danger', () => H.N.post({ a: 'recStop' }))); b.append(H.el('small', 'rec', '<i></i>Gravando')); return; }
    b.append(button(has ? 'Regravar' : 'Gravar minha voz', 'mic', '', () => { if (ed.on) return; H.N.post({ a: 'recStart', conv: j.conv, path: j.path, key: k }); }));
    if (has) b.append(button('Ouvir', 'play', '', async () => { try { const u = URL.createObjectURL(await wsBlob(j.conv, recPath(j, k))), a = new Audio(u); a.onended = () => URL.revokeObjectURL(u); await a.play(); } catch (e) { H.toast('Não consegui tocar.'); } }), button('Apagar', 'trash', '', () => H.N.post({ a: 'recDel', conv: j.conv, path: j.path, key: k })));
  }
  async function gather(r, d, tick) {
    const j = r.j, images = {}, clips = {}, audio = {}; r.clips = {};
    for (const [n, p] of Object.entries(d.named || {})) { tick('Abrindo fotos…'); images[n] = await picture(j.conv, p); }
    for (const [p, kind] of Object.entries(d.media || {})) { tick('Abrindo ' + p.split('/').pop() + '…'); if (kind === 'image') images[p] = await picture(j.conv, p); else { const bl = await wsBlob(j.conv, p), c = await clipOf(bl, p); r.clips[p] = c; clips[p] = { dur: c.dur }; const a = await oneAudio(await bl.arrayBuffer()); if (a) audio[p] = a; } }
    if (d.music) { tick('Abrindo a música…'); const a = await oneAudio(await (await wsBlob(j.conv, d.music)).arrayBuffer()); if (!a) throw new Error('Não consegui abrir a música: ' + d.music); audio[d.music] = a; }
    if (d.narration) { tick('Abrindo a narração…'); const a = await oneAudio(await (await wsBlob(j.conv, d.narration)).arrayBuffer()); if (!a) throw new Error('Não consegui abrir a narração: ' + d.narration); audio[d.narration] = a; }
    const voice = await voices(j, d.say, tick, () => running === r);
    return { images, clips, audio, voice };
  }

  async function prepare() {
    if (!base) { const [m, w, font] = await Promise.all([get('vendor/mp4-muxer.js', 'text'), Promise.all([get('../skills/criar-jogo/three.min.js', 'text'), get('video-toon.js', 'text'), get('video-cine.js', 'text'), get('video-3d.js', 'text'), get('video-kit.js', 'text'), get('video-worker.js', 'text')]).then(x => x.join('\n;')), get('fonts/figtree.woff2', 'arrayBuffer')]); base = { src: m + '\n;' + w + '\n;', font }; }
  }
  async function next() {
    if (running || !queue.length) return;
    const j = queue.shift(), r = running = { j, w: { terminate() {} }, u: '', dog: 0 };
    awake(true); set(j, 'run', { pct: 0 });
    const bad = (err, scene) => { if (running !== r) return; finish(() => set(j, 'err', { err, scene: !!scene })); if (scene && j.auto) { j.auto = false; H.autofix(j.conv, err); } };
    try {
      await prepare();
      if (running !== r) return;
      const off = base.src.split('\n').length;
      r.u = URL.createObjectURL(new Blob([base.src, 'self.__edits = ' + JSON.stringify(j.lines || {}) + ';(function(){\n', j.code, '\n})();\n;__start();'], { type: 'text/javascript' }));
      r.w = new Worker(r.u);
      const alive = () => { clearTimeout(r.dog); r.dog = setTimeout(() => bad('A cena travou ou ficou pesada demais. Peça uma versão mais simples.', true), 45000); };
      alive();
      r.w.onerror = e => { e.preventDefault && e.preventDefault(); bad((e.message || 'erro na cena').replace(/^Uncaught /, '') + (e.lineno > off ? ' (linha ' + (e.lineno - off) + ')' : ''), true); };
      r.w.onmessage = async e => {
        if (running !== r) return; const d = e.data; alive();
        if (d.k === 'pct') { j.pct = d.p; if (!j.el.querySelector('.v-bar')) return; const s = j.el.querySelector('small'), b = j.el.querySelector('.v-bar i'); if (s && b) { s.textContent = 'Gravando o vídeo… ' + Math.round(d.p * 100) + '%'; b.style.width = d.p * 100 + '%'; } }
        if (d.k === 'need') {
          const beat = setInterval(() => { if (running === r) alive(); else clearInterval(beat); }, 15000), tick = t => { alive(); const s = j.el.querySelector('small'); if (s) s.textContent = t; };
          try { const g = await gather(r, d, tick); clearInterval(beat); if (running !== r) return; r.w.postMessage({ font: base.font, ...g }, Object.values(g.images)); }
          catch (x) { clearInterval(beat); bad(x.message || String(x), true); }
        }
        if (d.k === 'frame') { const c = r.clips[d.src], bmp = c ? await frameAt(c, d.t) : null; if (running === r) r.w.postMessage({ k: 'frame', bmp }, bmp ? [bmp] : []); }
        if (d.k === 'err') bad(d.msg === 'SEM_CODEC' ? 'Este aparelho não conseguiu gravar vídeo pelo app. Atualize o "Android System WebView" na Play Store e tente de novo.' : d.msg, d.scene);
        if (d.k === 'done') {
          const info = Math.round(d.dur) + ' s · ' + d.w + '×' + d.h + ' · ' + H.size(d.buf.byteLength) + (d.codec !== 'avc' ? ' · VP9' : '') + (d.audio === 'nenhum' ? ' · sem som' : '') + (d.mute ? ' · sem voz' : '');
          if (!d.mute && j.voz === 'phone') j.tip = !(H.voice().mode === 'ai');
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
aiTts(id, d) { const f = waitAi.get(id); if (f) f(d); }, _test: { cut, tidy, castVoices, castEleven },
    rec(d) { if (d.error) H.toast(d.error); if (!ed) return; const was = ed.on; ed.on = d.state === 'on' ? d.key : null; if (was) drawRec(was); drawRec(d.key); },
    stat(conv, path, size, x) { const j = jobs.get(conv + '|' + path); if (!j) return; if (x) { j.rec = x.rec || {}; j.lib = {}; (x.lib || []).forEach(q => { const k = same(q.t); if (k) j.lib[k] = q.p; }); j.lines = j.lines || x.lines || {}; if (ed && ed.j === j && ed.keep) { Object.keys(ed.rows).forEach(drawRec); ed.keep(); } } if (j.st === 'ask') set(j, size > 0 ? 'saved' : 'none'); },
    saved(conv, path, err) { const j = jobs.get(conv + '|' + path); if (err) H.toast('O vídeo não foi salvo: ' + err); else if (j) set(j, j.st, { kept: true }); },
    async open(conv, path) {
      const box = H.el('div', 'vcard'), v = document.createElement('video'); v.controls = true; v.playsInline = true; box.appendChild(v);
      try { const r = await fetch(wsUrl(conv, path)); if (!r.ok) throw 0; v.src = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' })); } catch (e) { H.toast('Não consegui abrir o vídeo.'); return null; }
      return box;
    }
  };
})();
