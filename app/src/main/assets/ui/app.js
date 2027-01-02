(function () {
  'use strict';

  /* ======================================================================
   * Sasa AI — Interface (frontend). O backend (FCC Server + Claude Code)
   * roda no Linux interno e conversa com esta tela pela ponte "AndroidBridge".
   * ====================================================================== */

  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  /* ---------- Utilidades ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;');
  const ago = (ts) => {
    if (!ts) return '';
    const d = (Date.now() - ts) / 1000;
    if (d < 45) return 'agora';
    if (d < 3600) return Math.round(d / 60) + ' min';
    if (d < 86400) return Math.round(d / 3600) + ' h';
    if (d < 172800) return 'ontem';
    return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  };
  const sizeFmt = (n) => { if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(1) + ' KB'; return (n / 1048576).toFixed(1) + ' MB'; };
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const ic = (n, c) => '<svg class="i ' + (c || '') + '"><use href="#' + n + '"/></svg>';
  const SUGG_VIDEO = { e: 'film', t: 'Criar um vídeo', fn: () => videoSheet() }, SUGG_SITE = { e: 'globe', t: 'Criar um site', fn: () => siteSheet() }, SUGG_JOGO = { e: 'game', t: 'Criar um jogo', fn: () => gameSheet() };
  const SUGGESTIONS = {
    chat: [SUGG_VIDEO, { e: 'edit', t: 'Escrever um texto', p: 'Escreva um texto sobre ' }, { e: 'search', t: 'Pesquisar um assunto', p: 'Pesquise na internet e me explique de forma simples: ' }],
    code: [SUGG_SITE, SUGG_JOGO, SUGG_VIDEO, { e: 'bug', t: 'Corrigir um erro', p: 'Encontre e corrija este erro no meu projeto: ' }]
  };

  /* ---------- Toast ---------- */
  function toast(t, type = 'info') {
    const container = $('#toast-container');
    container.textContent = '';
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = t;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  /* ---------- Sheet (Bottom Sheet) ---------- */
  function openSheet(o) {
    endSheet(); sheetEnd = o.onClose || null;
    $('#sheet-title').textContent = o.title || '';
    const body = $('#sheet-body'); body.innerHTML = '';
    if (o.html != null) body.innerHTML = o.html; else if (o.node) body.appendChild(o.node);
    const acts = $('#sheet-actions'); acts.innerHTML = '';
    (o.actions || []).forEach(a => {
      const b = el('button', 'btn ' + (a.kind || '') + ' block', (a.icon ? ic(a.icon) : '') + esc(a.label));
      b.addEventListener('click', () => { if (a.keep !== true) closeSheet(); if (a.onClick) a.onClick(); });
      acts.appendChild(b);
    });
    $('#sheet-backdrop').classList.add('on'); body.scrollTop = 0;
    if (o.focus) setTimeout(() => { const i = $(o.focus); if (i) { i.focus(); i.select && i.select(); } }, 120);
  }
  let sheetEnd = null; const endSheet = () => { const f = sheetEnd; sheetEnd = null; if (f) f(); };
  function closeSheet() { endSheet(); $('#sheet-backdrop').classList.remove('on'); $$('#sheet-body video').forEach(v => v.pause()); }
  $('.sheet-close').addEventListener('click', closeSheet);
  $('#sheet-backdrop').addEventListener('click', e => { if (e.target.id === 'sheet-backdrop') closeSheet(); });

  function promptSheet(title, value, okLabel, cb) {
    openSheet({
      title, html: '<input type="text" id="p-input" maxlength="80" class="field">', focus: '#p-input',
      actions: [{ label: okLabel, kind: 'primary', onClick: () => cb(($('#p-input') || {}).value || '') }, { label: 'Cancelar' }]
    });
    const i = $('#p-input'); i.value = value || '';
    i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const v = i.value; closeSheet(); cb(v); } });
  }
  function confirmSheet(title, text, okLabel, cb) {
    openSheet({ title, html: '<p>' + esc(text) + '</p>', actions: [{ label: okLabel, kind: 'danger', onClick: cb }, { label: 'Cancelar' }] });
  }

  /* ---------- Ponte com o Android ---------- */
  window.__posts = [];
  const N = {
    post(o) {
      window.__posts.push(o); if (window.__posts.length > 200) window.__posts.shift();
      N.raw(o);
    },
    raw(o) { try { window.AndroidBridge.post(JSON.stringify(o)); } catch (e) { /* sem Android (teste em navegador) */ } }
  };

  /* ---------- Estado ---------- */
  const S = {
    version: '1.0', busy: null, user: { name: '' }, mascot: true,
    conv: { id: '', name: 'Nova conversa', folder: { kind: 'none', name: '' }, sync: { state: 'idle', last: 0, summary: '' }, kind: 'code' },
    convs: [], server: { state: 'starting', port: 0, msg: '' }, gen: { running: false, convId: '' },
    notices: [], settings: { mode: 'auto', theme: 'dark', level: 'high' }, model: '',
  };
  let msgs = [];
  let view = 'chat';
  let pending = [];
  let draft = null;
  let fs = { path: '', entries: [], loading: false, error: '' };
  let askedFolder = {};

  const MODES = [
    { id: 'auto', t: 'Automático', d: 'Recomendado: a IA edita arquivos e roda comandos, bloqueando ações arriscadas.' },
    { id: 'bypassPermissions', t: 'Total', d: 'A IA executa tudo sem pedir confirmação. Use com atenção.' },
    { id: 'acceptEdits', t: 'Cautelosa', d: 'A IA só edita arquivos; comandos ficam bloqueados.' },
  ];

  /* ---------- Chrome (estado geral) ---------- */
  function srvText() {
    switch (S.server.state) {
      case 'READY': return ['Assistente pronto', 'ok'];
      case 'STARTING': return ['Preparando o assistente…', 'warn'];
      case 'FAILED': return ['Assistente indisponível', 'bad'];
      default: return ['Assistente parado', 'warn'];
    }
  }
  function folderText() {
    const f = S.conv.folder || { kind: 'none' };
    if (f.kind === 'saf') return f.name || 'Pasta do celular';
    return f.kind === 'internal' ? 'Pasta interna' : 'Escolher pasta';
  }
  function syncText() {
    const s = (S.conv.sync || {});
    if (s.state === 'syncing') return 'sincronizando…';
    if (s.state === 'error') return 'erro na sincronização';
    if (S.conv.folder && S.conv.folder.kind === 'saf') return s.last ? 'sincronizado ' + ago(s.last) : 'não sincronizado';
    return '';
  }
  function renderChrome() {
    $('#ver').textContent = 'v' + S.version; checkUpdate(); renderStart();
    const nm = (S.user.name || 'U').trim();
    $('#avatar').textContent = (nm[0] || 'U').toUpperCase();
    $('#uname').textContent = S.user.name || 'Configurações';
    const h = new Date().getHours(), g = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    $('#greet').textContent = g + (S.user.name ? ', ' + S.user.name.split(' ')[0] : '') + '.';
    $('#sw-mascot').checked = !!S.mascot;
    $('#belldot').classList.toggle('on', S.notices.some(n => !n.read));
    document.body.classList.toggle('no-mascot', !S.mascot);
    renderRecent();
    applyTheme();
    const b = S.busy, bo = $('#busy-overlay');
    bo.hidden = !b;
    if (b) {
      $('#busy-title').textContent = b.title || 'Preparando';
      $('#busy-text').textContent = b.text || '';
      const bar = $('.busy-bar', bo);
      $('#busy-retry').hidden = !b.error;
      bar.style.display = b.error ? 'none' : 'block';
      if (b.pct == null || b.pct < 0) { bar.classList.add('ind'); $('#busy-pct').textContent = ''; }
      else { bar.classList.remove('ind'); $('#busy-bar').style.width = Math.round(b.pct * 100) + '%'; $('#busy-pct').textContent = Math.round(b.pct * 100) + '%'; }
    }
    Tour.state();
    const send = $('#send-btn');
    send.classList.toggle('sending', !!S.gen.running);
    send.setAttribute('aria-label', S.gen.running ? 'Parar resposta' : 'Enviar');
    syncSend();
    if (view === 'chat') renderChatHeader();
    if (view === 'convs') renderConvs();
    if (view === 'projects') renderProject();
    if (view === 'settings') renderSettings();
  }
  function renderRecent() {
    const list = $('#recent-list'); list.textContent = '';
    const L = (S.convs || []).filter(c => (c.kind || 'code') === kindOf() && (c.preview || c.id === S.conv.id)); $('#recent-t').textContent = 'Recentes em ' + KIND[kindOf()]; L.slice(0, 20).forEach(c => {
      const b = el('button', 'nav' + (c.id === S.conv.id ? ' on' : ''), '<span>' + esc(c.name || 'Conversa') + '</span>'); b.type = 'button';
      holdable(b, () => { N.post({ a: 'openConv', id: c.id }); go('chat'); closeSidebar(); }, () => convMenu(c));
      list.appendChild(b);
    });
    if (!L.length) list.appendChild(el('p', 'hint', 'Suas conversas aparecem aqui.'));
  }
  /* toque abre; segurar mostra opções (sem disparar o toque depois) */
  function holdable(b, tap, hold) {
    let timer = 0, held = false;
    const clear = () => { clearTimeout(timer); timer = 0; };
    b.addEventListener('touchstart', () => { held = false; timer = setTimeout(() => { held = true; hold(); }, 520); }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach(ev => b.addEventListener(ev, clear, { passive: true }));
    b.addEventListener('contextmenu', e => { e.preventDefault(); clear(); if (!held) { held = true; hold(); } });
    b.addEventListener('click', () => { if (held) { held = false; return; } tap(); });
  }
  const sysLight = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : { matches: false };
  if (sysLight.addEventListener) sysLight.addEventListener('change', () => applyTheme());
  function applyTheme() {
    const mode = (S.settings || {}).theme || 'dark';
    document.documentElement.dataset.theme = mode === 'light' || (mode === 'auto' && sysLight.matches) ? 'light' : 'dark';
  }
  function renderChatHeader() {
    renderKind();
    const st = (S.conv.sync || {}).state, none = !S.conv.folder || S.conv.folder.kind === 'none';
    const f = $('#chat-folder'); $('span', f).textContent = st === 'syncing' ? 'Sincronizando…' : folderText();
    f.className = 'chip' + (st === 'error' ? ' bad' : none ? ' ask' : '');
    $('span', $('#mode-chip')).textContent = modelName() || 'Modelo';
    const [t, k] = srvText(); $('#chat-server').textContent = t;
    const line = $('#srvline'); line.hidden = k === 'ok'; line.className = 'srvline ' + k;
  }

  /* ---------- Modelo e esforço ---------- */
  const LEVELS = [['low', 'Rápido', 'Responde logo. Bom para perguntas simples.'], ['high', 'Caprichado', 'Pensa antes, revisa e entrega completo.'], ['max', 'Máximo', 'Compara caminhos e se corrige. Demora e gasta mais.']];
  const shortName = id => String(id || '').split('/').pop().replace(/:.*$/, '').replace(/^(nvidia|meta|openai|google)[-_.]/i, '');
  const picked = k => { const p = S.picked || {}; return p[k] || p[k === 'chat' || k === 'video' ? 'chat' : 'code'] || S.model || ''; };
  const modelName = k => shortName(picked(k || kindOf()));
  function levelNodes(box) {
    const cur = (S.settings || {}).level || 'high'; box.textContent = '';
    const seg = el('div', 'seg'), tip = el('p', 'tip', (LEVELS.find(l => l[0] === cur) || LEVELS[1])[2]);
    LEVELS.forEach(([id, t]) => { const b = el('button', id === cur ? 'on' : '', t); b.type = 'button'; b.addEventListener('click', () => { setting('level', id); levelNodes(box); }); seg.appendChild(b); });
    box.append(seg, tip); return box;
  }
  /* lista de modelos dentro do app; Chat e Code têm escolhas separadas */
  let cat = null, catErr = '', catBusy = false, sheetKind = 'chat', drawModels = null;
  /* família forte que ainda não tem nota no catálogo */
  const STRONG = /opus|sonnet|fable|gpt-[6-9]|gemini-([4-9]|\d\d).*(neon|carbon|argon|hydrogen|helium)|gemini.*pro|deepseek-v[4-9]|kimi-k[3-9]|glm-([6-9]|5[.-][3-9])|qwen[4-9].*max|grok-[5-9]|minimax-m[3-9]/i, WEAK = /mini|nano|lite|luna|small|air|tiny|\b\d{1,2}b\b/i;
  function askModels(refresh) { catBusy = true; catErr = ''; if (drawModels) drawModels(); N.post({ a: 'models', refresh: !!refresh }); }
  /* ---------- primeiro uso: conectar, escolher o modelo, criar ---------- */
  const FREE = ['nvidia_nim', 'gemini', 'open_router', 'groq'], provOk = id => !!id && ((cat && cat.providers) || []).some(p => p.ready && p.id === String(id).split('/')[0]);
  let startAsked = false, startAs = '';
  function renderStart() {
    const box = $('#start'); if (!box) return; if (!cat && !catBusy && !startAsked && S.server.state === 'READY') { startAsked = true; askModels(false); }
    const P = (cat && cat.providers) || [], step = !P.length ? 0 : !P.some(p => p.ready) ? 1 : provOk(picked(kindOf())) ? 0 : 2, as = step + '|' + kindOf();
    box.hidden = !step; $('#sugg-home').hidden = !!step || kindOf() === 'game'; if (as === startAs) return; startAs = as; box.textContent = ''; if (!step) return;
    [['Conecte uma IA', 'Crie uma chave grátis no site e cole aqui'], ['Escolha o modelo', 'Os mais capazes aparecem primeiro'], ['Peça o que quiser', 'Um site, um jogo, um vídeo']].forEach(([t, d], i) => {
      const n = i + 1, r = el('div', 'passo' + (n === step ? ' on' : n < step ? ' ok' : ''), '<i>' + (n < step ? ic('check') : n) + '</i><span class="rt"><b>' + t + '</b><small>' + d + '</small></span>'); box.appendChild(r); if (n !== step) return;
      const b = el('div', 'btns'), add = (x, k, fn) => { const q = el('button', 'btn ' + k, esc(x)); q.type = 'button'; q.addEventListener('click', fn); b.appendChild(q); };
      if (n === 1) { FREE.slice(0, 3).map(id => P.find(p => p.id === id && p.key)).filter(Boolean).forEach((p, k) => add(p.name, k ? '' : 'primary', () => keySheet(p))); add('Outros', '', connectSheet); } else add('Escolher modelo', 'primary', () => modelSheet(kindOf())); box.appendChild(b);
    });
  }
  /* ---------- modelos separados por tarefa e por preço ---------- */
  const TAREFA = { chat: ['Chat', 'chat', 'conversar'], code: ['Code', 'site', 'sites e código'], game: ['Jogos', 'game', 'jogos'], video: ['Vídeos', 'video', 'vídeos'] }, SELO = { 3: 'Ótimo', 2: 'Bom', 1: 'Simples' };
  const grade = (m, k) => { const g = ((m && m.grade) || {})[TAREFA[k][1]] || 0; return g || (m && STRONG.test(m.id) && !WEAK.test(m.id) ? 2 : 0); }, pts = (m, k) => ((m.score || {})[TAREFA[k][1]] || 0);
  const paid = m => m.cost === 'paid' || m.cost === 'sub' || !m.cost, costTxt = m => m.cost === 'free' ? (m.short ? 'Grátis, limite curto' : 'Grátis com limite') : m.cost === 'local' ? 'Grátis, roda com você' : m.cost === 'sub' ? 'Na sua assinatura' : 'Pago' + (['', ', custo baixo', ', custo médio', ', custo alto'][m.price || 0]);
  /* só os que dão conta da tarefa, do melhor para o pior; limite curto não aguenta jogo, site nem vídeo */
  const ready = () => ((cat && cat.models) || []).filter(m => m.ready !== false), good = (k, M) => (M || ready()).filter(m => grade(m, k) >= 2 && (k === 'chat' || !m.short)).sort((a, b) => grade(b, k) - grade(a, k) || pts(b, k) - pts(a, k) || (a.price || 0) - (b.price || 0));
  const find = id => ((cat && cat.models) || []).find(m => m.id === id);
  function pick(k, m) {
    const fix = ['chat', 'code'].filter(x => x !== k && cat && !provOk(picked(x))); [k, ...fix].forEach(x => { S.picked = Object.assign({}, S.picked, { [x]: m ? m.id : '' }); N.post({ a: 'pickModel', kind: x, id: m ? m.id : '' }); });
    renderChrome(); if (view === 'settings') renderSettings(); toast(m ? TAREFA[k][0] + ': ' + shortName(m.id) : TAREFA[k][0] + ' volta a usar ' + shortName(picked(k)));
  }
  function modelSheet(kind, ask) {
    sheetKind = TAREFA[kind] ? kind : kindOf(); let all = false, area = '';
    const box = el('div', 'brain'), seg = el('div', 'seg'), fin = el('div', 'seg cost'), find1 = el('label', 'find', ic('search', 'dim') + '<input type="search" placeholder="Buscar entre todos" autocomplete="off">'), list = el('div', 'mlist'), q = $('input', find1);
    const tabs = () => { seg.textContent = ''; Object.entries(TAREFA).forEach(([id, t]) => { const b = el('button', id === sheetKind ? 'on' : '', t[0]); b.type = 'button'; b.addEventListener('click', () => { sheetKind = id; all = false; tabs(); draw(); }); seg.appendChild(b); }); };
    const head = t => list.appendChild(el('h4', '', esc(t))), tip = t => list.appendChild(el('p', 'tip', t));
    const item = m => { const own = (S.picked || {})[sheetKind], on = picked(sheetKind) === m.id, g = grade(m, sheetKind), known = ((m.grade || {})[TAREFA[sheetKind][1]] || 0) > 0, b = el('button', 'row' + (on ? ' on' : ''), '<span class="rt"><b>' + esc(nice(m)) + '</b><small>' + esc(m.provider + ' · ' + costTxt(m)) + '</small></span>' + (g ? '<span class="selo g' + g + '">' + (known ? SELO[g] : 'Sem nota') + '</span>' : '') + (on ? ic('check', 'acc') : '')); b.type = 'button'; b.addEventListener('click', () => { if (!on || !own) pick(sheetKind, m); const f = ask && ask.go; closeSheet(); if (f) f(); }); list.appendChild(b); };
    function draw() {
      const k = sheetKind, t = TAREFA[k], s = q.value.trim().toLowerCase(), M = ready(), G = good(k, M), cur = find(picked(k)); list.textContent = '';
      if (!area && M.length) area = cur && paid(cur) ? 'paid' : G.some(m => !paid(m)) || !G.length ? 'free' : 'paid';
      fin.textContent = ''; [['free', 'Grátis'], ['paid', 'Pagos'], ['all', 'Todos']].forEach(([id, x]) => { const b = el('button', id === area && !s ? 'on' : '', x); b.type = 'button'; b.addEventListener('click', () => { area = id; all = false; q.value = ''; draw(); }); fin.appendChild(b); });
      if (catBusy && !M.length) { tip('<i class="spin"></i> Carregando modelos…'); return; } if (catErr) tip(esc(catErr)); if (!M.length) { tip('Nenhum modelo ainda. Conecte um provedor com a chave de API dele e os modelos aparecem aqui.'); return; }
      if (s || area === 'all') {
        const hit = M.filter(m => !s || (m.id + ' ' + m.name + ' ' + m.provider).toLowerCase().includes(s)); if (!hit.length) { tip('Nenhum modelo com esse nome.'); return; } const cap = s || all ? 200 : 25; let prov = ''; hit.sort((x, y) => x.provider.localeCompare(y.provider) || x.name.localeCompare(y.name)).slice(0, cap).forEach(m => { if (m.provider !== prov) { prov = m.provider; head(prov); } item(m); });
        if (hit.length > cap) { const b = el('button', 'btn block', 'Mostrar mais ' + (hit.length - cap)); b.type = 'button'; b.addEventListener('click', () => { all = true; draw(); }); list.appendChild(b); } return;
      }
      const mine = m => (area === 'paid') === paid(m), L = G.filter(mine), cap = all ? 60 : 8; if (cur && !ask) { head('Em uso'); item(cur); } const rest = L.filter(m => ask || m !== cur);
      if (rest.length) { head('Os melhores para ' + t[2]); rest.slice(0, cap).forEach(item); if (rest.length > cap) { const b = el('button', 'btn block', 'Mostrar mais ' + (rest.length - cap)); b.type = 'button'; b.addEventListener('click', () => { all = true; draw(); }); list.appendChild(b); } }
      else if (!L.length) { const P = (cat && cat.providers) || [], any = M.some(mine); tip(area === 'paid' ? (any ? 'Nenhum dos seus modelos pagos tem nota boa para ' + t[2] + '. Veja em Todos.' : 'Você ainda não conectou uma IA paga.') : 'Nenhum modelo grátis conectado tem nota boa para ' + t[2] + '. Conecte outro provedor grátis ou veja os pagos.'); if (area === 'free') { const weak = M.filter(m => !paid(m) && m !== cur && !m.short && grade(m, k) === 1).sort((a, b) => pts(b, k) - pts(a, k)).slice(0, 3); if (weak.length) { head('Dá para tentar'); weak.forEach(item); } } void P; }
      if ((k === 'game' || k === 'video') && (S.picked || {})[k] && !ask) { const b = el('button', 'btn block', 'Usar o mesmo do ' + (k === 'game' ? 'Code' : 'Chat')); b.type = 'button'; b.addEventListener('click', () => { closeSheet(); pick(k, null); }); list.appendChild(b); }
    }
    drawModels = () => { if (box.isConnected) draw(); }; q.addEventListener('input', draw); tabs();
    if (ask) { box.append(el('p', 'lead', esc(ask.text)), fin, list, el('p', 'fine src', FONTE)); openSheet({ title: ask.title, node: box, actions: [{ label: 'Continuar com ' + curto(picked(sheetKind)), onClick: ask.keep }] }); draw(); return; }
    const tools = el('div', 'btns'), add = (t, i, fn) => { const b = el('button', 'btn', ic(i) + t); b.type = 'button'; b.addEventListener('click', fn); tools.appendChild(b); }; add('Conectar', 'plug', connectSheet); add('Atualizar', 'refresh', () => askModels(true));
    const eff = el('div'); levelNodes(eff); box.append(el('h4', '', 'Modelo para'), seg, fin, list, find1, el('p', 'fine src', FONTE), el('h4', '', 'Esforço'), eff, tools);
    openSheet({ title: 'Escolher modelo', node: box }); askModels(false); draw();
  }
  const FONTE = 'Notas do Design Arena e da Artificial Analysis, pelo catálogo do OpenRouter. Preços e limites mudam: confira no site do provedor.';
  const curto = id => shortName(id).replace(/-free$/, '').replace(/-[3-9]\d\db-a\d+b(?=-|$)|-20\d{6}$/g, ''), nice = m => curto(m.id);
  /* pedido pesado com modelo fraco: mostra os bons antes de gastar a mensagem */
  function weakFor(k, go) {
    if (!cat || (S.picked || {})[k === 'code' ? '' : k]) return false; const id = picked(k), m = find(id); if (!m || (grade(m, k) !== 1 && !m.short)) return false; const key = 'modelo-ok', seen = (() => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } })(); if (seen[k] === id || !good(k).length) return false;
    modelSheet(k, { title: 'Qual IA vai fazer?', text: curto(id) + (m.short ? ' tem limite curto no plano grátis e costuma parar no meio de pedidos grandes.' : ' costuma ir mal em ' + TAREFA[k][2] + '.') + ' Estes que você já conectou vão melhor:', go, keep: () => { seen[k] = id; try { localStorage.setItem(key, JSON.stringify(seen)); } catch (e) { /* pergunta de novo na próxima */ } go(); } }); return true;
  }
  function connectSheet() {
    const box = el('div', 'brain'), find = el('label', 'find', ic('search', 'dim') + '<input type="search" placeholder="Buscar provedor" autocomplete="off">'), list = el('div', 'mlist'), q = $('input', find);
    const draw = () => { list.textContent = ''; const P = (cat && cat.providers) || [], s = q.value.trim().toLowerCase(); if (!P.length) { list.appendChild(el('p', 'tip', catErr ? esc(catErr) : '<i class="spin"></i> Carregando…')); return; }
      const TOP = FREE.concat('anthropic', 'openai', 'github_copilot', 'openai_api', 'google'), rank = p => { const i = TOP.indexOf(p.id); return (p.ready ? 0 : 100) + (i < 0 ? 50 : i); };
      P.filter(p => p.kind !== 'other' && (!s || p.name.toLowerCase().includes(s))).sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name)).forEach(p => { const b = el('button', 'row', '<span class="rt"><b>' + esc(p.name) + '</b><small>' + (p.ready ? 'Conectado' : p.kind === 'account' ? 'Entrar com a conta' : FREE.includes(p.id) ? 'Chave de API com plano grátis' : 'Usar chave de API') + '</small></span>' + (p.ready ? ic('check', 'acc') : ic('next', 'dim'))); b.type = 'button'; b.addEventListener('click', () => { if (p.kind === 'account') { closeSheet(); N.post({ a: 'admin' }); } else keySheet(p); }); list.appendChild(b); }); };
    drawModels = () => { if (box.isConnected) draw(); }; q.addEventListener('input', draw); box.append(find, list); openSheet({ title: 'Conectar provedor', node: box }); if (!cat) askModels(false); draw();
  }
  function keySheet(p) {
    const box = el('div', '', '<p>' + (p.link ? 'Toque em <b>Onde pegar a chave</b>, entre na sua conta, crie uma chave e copie. Depois cole aqui.' : 'Cole a chave de API de ' + esc(p.name) + '.') + ' Ela fica guardada só neste celular.' + (FREE.includes(p.id) ? ' O plano grátis tem limite de pedidos por dia.' : '') + '</p><input id="k-input" class="field" type="password" placeholder="Cole a chave aqui" autocomplete="off" style="margin-top:12px">');
    openSheet({ title: p.name, node: box, focus: '#k-input', actions: [{ label: 'Salvar chave', kind: 'primary', keep: true, onClick: () => { const v = $('#k-input').value.trim(); if (!v) { toast('Cole a chave primeiro.'); return; } $('#sheet-actions .btn').disabled = true; $('#sheet-actions .btn').textContent = 'Conferindo…'; N.raw({ a: 'addKey', key: p.key, name: p.name, value: v }); } }, p.link ? { label: 'Onde pegar a chave', keep: true, onClick: () => N.post({ a: 'open', url: p.link }) } : null, { label: 'Voltar', keep: true, onClick: connectSheet }].filter(Boolean) });
  }

  /* ---------- Chat | Code ---------- */
  const kindOf = () => (S.conv.kind === 'chat' || S.conv.kind === 'game' ? S.conv.kind : 'code');
  let kindShown = '';
  function renderKind() {
    const k = kindOf();
    $$('#kind button').forEach(b => { b.classList.toggle('on', b.dataset.kind === k); b.setAttribute('aria-pressed', b.dataset.kind === k); });
    if (k === kindShown) return; kindShown = k;
    document.body.classList.toggle('k-chat', k === 'chat'); document.body.classList.toggle('k-game', k === 'game');
    $('#input').placeholder = k === 'chat' ? 'Pergunte qualquer coisa' : k === 'game' ? 'Descreva o jogo ou a mudança' : 'Peça algo para o seu projeto';
    $('#ask').textContent = k === 'chat' ? 'Como posso ajudar?' : k === 'game' ? 'Que jogo vamos criar?' : 'O que vamos criar?';
    buildSugg($('#sugg-home')); startAs = ''; renderStart(); if (k === 'game') Studio.load(); Studio.renderHome();
  }
  $$('#kind button').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.kind === kindOf()) return;
    toKind(b.dataset.kind); if (S.mascot && !msgs.length) home.set('happy', 1100).act('nod');
  }));

  /* cada aba tem as próprias conversas: o Android abre a última dela e manda as mensagens */
  function toKind(k) { if (k === kindOf()) return; Ditado.cancel(); msgs = []; pending = []; draft = null; renderPending(); S.conv = Object.assign({}, S.conv, { id: '', kind: k, name: '' }); renderChatHeader(); renderMsgs(true); N.post({ a: 'kind', kind: k }); }
  const KIND = { chat: 'Chat', code: 'Code', game: 'Jogos' }, KIC = { chat: 'msgs', code: 'code', game: 'game' };
  /* misturar conversas só quando a pessoa pede: levar esta para outra aba, ou trazer o texto de outra para cá */
  function moveSheet() { openSheet({ title: 'Levar para outra aba', html: '<p>A conversa inteira muda de aba e continua de onde parou.</p>', actions: ['chat', 'code', 'game'].filter(k => k !== kindOf()).map(k => ({ label: KIND[k], icon: KIC[k], onClick: () => { S.conv = Object.assign({}, S.conv, { kind: k }); N.post({ a: 'kindMove', kind: k }); renderChatHeader(); toast('Agora em ' + KIND[k]); } })) }); }
  function bringSheet() {
    const l = (S.convs || []).filter(c => c.id !== S.conv.id && c.preview), box = el('div', 'mlist'); if (!l.length) { toast('Não há outra conversa para trazer.'); return; }
    l.slice(0, 60).forEach(c => { const b = el('button', 'row', ic(KIC[c.kind] || 'code') + '<span class="rt"><b>' + esc(c.name) + '</b><small>' + esc(c.preview) + '</small></span>'); b.type = 'button'; b.addEventListener('click', () => { closeSheet(); N.post({ a: 'bringConv', id: c.id }); }); box.appendChild(b); });
    openSheet({ title: 'Trazer outra conversa', node: box });
  }

  /* ---------- Vídeo ---------- */
  function videoSheet() {
    const box = el('div', '', '<label class="fl" for="vd-t">Sobre o que é o vídeo?</label><textarea id="vd-t" class="field" rows="3" placeholder="Ex.: numa cidade onde todos são fiéis, um rapaz descobre um segredo. Quanto mais detalhes, melhor"></textarea><label class="fl">Estilo</label><div class="seg" id="vd-s"></div><label class="fl">Formato</label><div class="seg" id="vd-f"></div><label class="fl">Duração</label><div class="seg" id="vd-d"></div><label class="fl">Voz</label><div class="seg" id="vd-v"></div>');
    const pick = { f: 0, d: 2, v: 0, s: 0 }, F = [['Vertical', 'vertical (1080x1920)'], ['Quadrado', 'quadrado (1080x1080)'], ['Horizontal', 'horizontal (1920x1080)']], D = [['10 s', 10], ['20 s', 20], ['40 s', 40], ['60 s', 60]], V = [['Com vozes', ', com narração e falas'], ['Só música', ', sem vozes, só com música e textos']], ST = [['Desenho 3D', 'em desenho animado 3D com personagens, cenários e história com virada no final'], ['Desenho 2D', "em desenho animado 2D (style: '2d') com personagens, cenários e história"], ['Textos', 'com textos animados e gráficos']];
    const seg = (sel, list, key) => { const g = $(sel, box); list.forEach((x, i) => { const b = el('button', i === pick[key] ? 'on' : '', x[0]); b.type = 'button'; b.addEventListener('click', () => { pick[key] = i; $$('button', g).forEach((q, k) => q.classList.toggle('on', k === i)); }); g.appendChild(b); }); };
    seg('#vd-s', ST, 's'); seg('#vd-f', F, 'f'); seg('#vd-d', D, 'd'); seg('#vd-v', V, 'v');
    openSheet({ title: 'Criar vídeo MP4', node: box, focus: '#vd-t', actions: [{ label: 'Criar vídeo', kind: 'primary', icon: 'film', keep: true, onClick: () => {
      const t = $('#vd-t').value.trim(); if (!t) { toast('Conte sobre o que é o vídeo.'); $('#vd-t').focus(); return; }
      if (S.gen.running) { toast('Aguarde a resposta terminar.'); return; }
      closeSheet(); send('Crie um vídeo ' + ST[pick.s][1] + ', ' + F[pick.f][1] + ' de ' + D[pick.d][1] + ' segundos' + V[pick.v][1] + ': ' + t);
    } }] });
  }
  /* ---------- Site e jogo ---------- */
  function segs(box, defs) { const pick = {}; Object.keys(defs).forEach(k => { pick[k] = 0; const g = $('[data-s=' + k + ']', box); defs[k].forEach((x, i) => { const b = el('button', i ? '' : 'on', x[0]); b.type = 'button'; b.addEventListener('click', () => { pick[k] = i; $$('button', g).forEach((q, j) => q.classList.toggle('on', j === i)); }); g.appendChild(b); }); }); return k => defs[k][pick[k]][1]; }
  function makeSheet(title, icon, html, defs, build) {
    const box = el('div', '', html), get = segs(box, defs);
    openSheet({ title, node: box, focus: '#mk-t', actions: [{ label: title, kind: 'primary', icon, keep: true, onClick: () => {
      const t = $('#mk-t').value.trim(); if (!t) { toast('Conte sua ideia primeiro.'); $('#mk-t').focus(); return; }
      if (S.gen.running) { toast('Aguarde a resposta terminar.'); return; }
      closeSheet(); toBuild(icon === 'game', () => send(build(t, get), 'go'));
    } }] });
  }
  const fieldIdea = (label, ph) => '<label class="fl" for="mk-t">' + label + '</label><textarea id="mk-t" class="field" rows="4" placeholder="' + ph + '"></textarea>', segBox = (label, k, wrap) => '<label class="fl">' + label + '</label><div class="seg' + (wrap ? ' wrap' : '') + '" data-s="' + k + '"></div>';
  function gameSheet() {
    makeSheet('Criar jogo', 'game', fieldIdea('Como é o jogo?', 'Ex.: um astronauta pula entre planetas e foge de meteoros. Cada planeta tem um perigo diferente') + segBox('Visual', 'v') + segBox('Tela', 't') + segBox('Tamanho', 'n'),
      { v: [['2D', '2D'], ['3D', '3D']], t: [['Em pé', 'com a tela em pé'], ['Deitada', 'com a tela deitada']], n: [['Rápido', 'curto e viciante, de partidas rápidas'], ['Completo', 'completo, com fases, inimigos variados e um desafio final']] }, (t, g) => 'Crie um jogo ' + g('v') + ' ' + g('n') + ', ' + g('t') + ': ' + t);
  }
  function siteSheet() {
    makeSheet('Criar site', 'globe', fieldIdea('Para quem é o site?', 'Ex.: minha barbearia no centro, com preços, fotos e botão de agendar. Quanto mais detalhes, melhor') + segBox('Tipo', 'k', true) + segBox('Clima', 'c', true),
      { k: [['Apresentação', 'de apresentação'], ['Loja ou cardápio', 'com itens, sacola e pedido pelo WhatsApp'], ['Portfólio', 'de portfólio'], ['Evento ou convite', 'de evento, com contagem regressiva e confirmação']], c: [['Você escolhe', ''], ['Escuro', ' O visual deve ser escuro e marcante.'], ['Claro', ' O visual deve ser claro e leve.'], ['Colorido', ' O visual deve ser colorido e divertido.'], ['Elegante', ' O visual deve ser elegante e sóbrio.']] }, (t, g) => 'Crie um site ' + g('k') + ': ' + t + (/[.!?]$/.test(t) ? '' : '.') + g('c'));
  }
  /* jogo vai para a aba Jogos e site para o Code, sozinho */
  function toBuild(game, then) {
    const k = kindOf(), to = game ? (k === 'code' && msgs.length ? 'code' : 'game') : 'code'; if (k === to) { then(); return; }
    /* começa limpo na aba certa; o Android só recebe o pedido depois de trocar de conversa */
    const fresh = () => { const files = pending.slice(); toKind(to); N.post({ a: 'newConv' }); waitConv = () => { pending = files; renderPending(); then(); }; };
    if (!msgs.length) { S.conv = Object.assign({}, S.conv, { kind: to }); N.post({ a: 'kindMove', kind: to }); renderChatHeader(); then(); return; }
    openSheet({ title: 'Criar em ' + KIND[to], html: '<p>Quer que a IA use o que vocês já conversaram aqui?</p>', actions: [{ label: 'Começar do zero', kind: 'primary', icon: 'plus', onClick: fresh }, { label: 'Levar esta conversa junto', icon: KIC[to], onClick: () => { S.conv = Object.assign({}, S.conv, { kind: to }); N.post({ a: 'kindMove', kind: to }); renderChatHeader(); then(); } }] });
  }
  let waitConv = null;
  const BUILD_RX = /\b(cri[ae]r?|fa[cç]a|fazer|mont[ae]r?|desenvolv\w+|ger[ae]r?|program[ae]r?)\b[^.?!]{0,60}\b(sites?|jogos?|joguinhos?|games?|landing|loja (virtual|online)|p[aá]gina (web|de internet)|mundos? (3d )?de blocos|minecraft)(?![\wà-ú])/i;

  /* cartão do que a IA criou: abrir, compartilhar, corrigir */
  /* abre a conversa certa antes de pedir; se já está nela, segue direto */
  let waitOpen = null; const abreConv = (id, f) => { if (S.conv.id === id) { go('chat'); f(); return; } waitOpen = { id, f }; N.post({ a: 'openConv', id }); go('chat'); };
  const Trilha = window.Trilha({ $, $$, el, ic, esc, N, S: () => S, openSheet, closeSheet, toast, toBuild, send, abre: abreConv, setting, apk: (c, p) => Studio.apk(c, p) });
  const Studio = window.Estudio({ trilha: () => Trilha, $, $$, el, ic, esc, N, S: () => S, openSheet, closeSheet, toast, makeSheet, fieldIdea, segBox, gameSheet, go: n => go(n), kind: () => kindOf(), size: sizeFmt, copy: t => { N.post({ a: 'copy', text: t }); toast('Link copiado'); }, home: () => !msgs.length, lastApp: () => { for (const m of [...msgs].reverse()) { const b = (m.blocks || []).filter(x => x.kind === 'app').pop(); if (b) return b; } return null; } });
  const Tour = window.Tour({ $, el, ic, esc, N, S: () => S, nome: (window.APP || {}).nome || 'Sasa AI', openSheet, connect: () => connectSheet(), linked: () => !!(cat && cat.providers && cat.providers.some(p => p.ready)), after: () => { renderChrome(); renderHelp(); } });
  const checks = {};   /* conversa+arquivo → { run, errs } */
  let somNow = null;
  function audioCard(b) {
    const conv = S.conv.id, c = el('div', 'vcard som', '<div class="v-head"><button class="a-ic" type="button" aria-label="Tocar">' + ic('play') + '</button><span class="rt"><b>' + esc(b.name.replace(/-/g, ' ')) + '</b><small>Áudio MP3</small><span class="v-bar"><i></i></span></span></div><div class="btns"></div>'), pb = $('.a-ic', c), bar = $('.v-bar i', c); let a = null;
    const face = on => { pb.innerHTML = ic(on ? 'stop' : 'play'); pb.setAttribute('aria-label', on ? 'Parar' : 'Tocar'); }, stop = () => { if (a) { a.pause(); a.currentTime = 0; } bar.style.width = 0; face(false); if (somNow === stop) somNow = null; };
    pb.addEventListener('click', async () => { if (a && !a.paused) { stop(); return; } try { if (!a) { const q = await fetch('/ws/' + encodeURIComponent(conv) + '/' + b.detail.split('/').map(encodeURIComponent).join('/')); if (!q.ok) throw 0; a = new Audio(URL.createObjectURL(await q.blob())); a.onended = stop; a.ontimeupdate = () => { bar.style.width = (a.currentTime / (a.duration || 1)) * 100 + '%'; }; } if (somNow) somNow(); somNow = stop; face(true); await a.play(); } catch (e) { stop(); toast('Não consegui tocar o áudio.'); } });
    [['Salvar', 'down2', false], ['Compartilhar', 'share', true]].forEach(([t, i, share]) => { const x = el('button', 'btn', ic(i) + t); x.type = 'button'; x.addEventListener('click', () => N.post({ a: 'videoExport', conv, path: b.detail, share })); $('.btns', c).appendChild(x); }); return c;
  }
  function appCard(b) {
    const conv = S.conv.id, k = conv + b.detail, st = checks[k] || {}, jogo = b.label === 'jogo';
    const c = el('div', 'vcard app' + (jogo ? ' jogo' : ''), '<div class="v-head"><span class="a-ic">' + ic(jogo ? 'game' : 'globe') + '</span><span class="rt"><b>' + esc(b.name) + '</b><small>' + (st.run ? '<i class="spin"></i> Testando…' : st.errs && st.errs.length ? 'Precisa de ajuste' : st.errs ? 'Testado, sem erros encontrados' : jogo ? 'Jogo' : 'Site') + '</small></span></div>');
    if (st.errs && st.errs.length && !st.run) c.appendChild(el('div', 'v-err', esc(st.errs.slice(0, 2).join(' '))));
    const btns = el('div', 'btns'), add = (t, cls, i, fn) => { const x = el('button', 'btn ' + cls, ic(i) + t); x.type = 'button'; x.addEventListener('click', fn); btns.appendChild(x); };
    add(jogo ? 'Jogar' : 'Abrir site', 'primary', 'play', () => N.post({ a: 'appOpen', conv, path: b.detail })); add('Criar APK', '', 'down2', () => Studio.apk(conv, b.detail)); add('Publicar', '', 'globe', () => Studio.publish(conv, b.detail, b.name, true));
    if (st.errs && st.errs.length && !st.run) add('Corrigir', '', 'bug', () => fixApp(b.detail, st.errs)); add('Compartilhar', '', 'share', () => { toast('Preparando o arquivo…'); N.post({ a: 'appShare', conv, path: b.detail }); });
    const tr = Trilha.botao(conv, b); if (tr) { const x = el('button', 'btn tr-go', ic('spark') + tr.t); x.type = 'button'; x.addEventListener('click', tr.f); btns.appendChild(x); }
    c.appendChild(btns); return c;
  }
  function fixApp(path, errs, auto) { if (S.gen.running) { toast('Aguarde a resposta terminar.'); return; } if (kindOf() === 'chat') { S.conv = Object.assign({}, S.conv, { kind: 'code' }); N.post({ a: 'kindMove', kind: 'code' }); } send('Testei "' + path + '" e encontrei:\n- ' + errs.join('\n- ') + '\nDescubra a causa, corrija nos arquivos e confira o resto.', auto); }
  const redrawApp = path => { const m = [...msgs].reverse().find(x => (x.blocks || []).some(b => b.kind === 'app' && b.detail === path)); if (m) updateMsgDom(m); };

  /* cena com erro: pede a correção sozinho, no máximo 2 vezes por pedido */
  let fixes = 0;
  function autofix(conv, err) {
    if (conv !== S.conv.id || S.gen.running || fixes >= 2) return;
    fixes++; toast('Corrigindo o vídeo…');
    send('O vídeo deu este erro: "' + err + '". Corrija e mande o bloco de vídeo completo de novo.', true);
  }
  window.Video.init({ N, el, ic, esc, toast, size: sizeFmt, send: t => send(t), autofix, changed: () => scrollBottom(false), elevenOn: () => vozEl(), elevenList: f => Conn.voices(f), voice: () => voz, voiceSheet: f => voiceSheet(f), openSheet: o => openSheet(o) });

  /* ---------- Voz dos vídeos ---------- */
  let voz = { mode: 'phone', narrator: 'Puck', hasKey: false, connected: false }, vozCb = null, vozTest = null; setTimeout(() => N.post({ a: 'voiceGet' }), 400);
  const NARR = [['Puck', 'Animado'], ['Charon', 'Documentário'], ['Fenrir', 'Empolgado'], ['Algieba', 'Suave'], ['Algenib', 'Rouco'], ['Kore', 'Firme'], ['Aoede', 'Leve'], ['Sulafat', 'Calorosa'], ['Laomedeia', 'Alegre'], ['Gacrux', 'Madura']];
  const Conn = window.Conexoes({ $, $$, el, ic, esc, N, S: () => S, openSheet, closeSheet, toast, github: then => Studio.connect(then), voiceSheet: () => voiceSheet(), ask: t => { if (kindOf() === 'game') { toast('Abra o Chat para fazer esse pedido.'); return; } go('chat'); const i = $('#input'); i.value = t; autosize(); i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); } }); setTimeout(() => N.post({ a: 'conns' }), 450);
  const vozEl = () => voz.mode === 'eleven' && !!voz.elevenVoice && Conn.has('elevenlabs'), vozTxt = () => { const v = $('#voz-s'); if (v) v.textContent = vozEl() ? 'ElevenLabs, ' + (voz.elevenName || 'voz escolhida') : voz.mode === 'ai' && voz.hasKey ? 'De IA, narrador ' + ((NARR.find(x => x[0] === voz.narrator) || [])[1] || '').toLowerCase() : 'Do celular'; };
  function voiceSheet(after) {
    const ai = voz.mode === 'ai', box = el('div', 'voz', '<div class="seg"><button type="button" data-m="phone">Do celular</button><button type="button" data-m="ai">Google</button><button type="button" data-m="eleven">ElevenLabs</button></div><div class="v-el"></div><div class="v-phone"><p class="fine">Funciona sem internet e sem chave. A qualidade depende das vozes instaladas no seu Android.</p></div><div class="v-ai"><label class="fl">Narrador</label><div class="nv"></div><p class="fine">Os personagens ganham vozes próprias automaticamente.</p><div class="kb"></div></div>'), mode = m => { $$('[data-m]', box).forEach(b => b.classList.toggle('on', b.dataset.m === m)); $('.v-phone', box).hidden = m !== 'phone'; $('.v-ai', box).hidden = m !== 'ai'; $('.v-el', box).hidden = m !== 'eleven'; box.dataset.mode = m; if (m === 'eleven') drawEl(); };
    let ev = voz.elevenVoice || '', en = voz.elevenName || ''; const drawEl = () => { const q = $('.v-el', box); if (q.dataset.ok) return; q.dataset.ok = 1; if (!Conn.has('elevenlabs')) { q.innerHTML = '<p>As vozes mais naturais. Conecte sua conta da ElevenLabs; há um plano grátis.</p>'; const b = el('button', 'btn block', ic('plug') + 'Conectar ElevenLabs'); b.type = 'button'; b.addEventListener('click', () => Conn.open('elevenlabs')); q.appendChild(b); return; }
      q.innerHTML = '<p class="lead"><i class="spin"></i> Buscando suas vozes…</p>'; Conn.voices(d => { if (d.error) { delete q.dataset.ok; q.innerHTML = '<p class="lead">' + esc(d.error) + '</p>'; return; } q.innerHTML = '<label class="fl">Narrador</label><div class="nv"></div><p class="fine">Os personagens ganham outras vozes da sua conta. Cada letra falada gasta cerca de 1 crédito, e uma fala já gravada não gasta de novo.</p>'; const g = $('.nv', q); if (!d.list.some(v => v.id === ev)) { ev = (d.list[0] || {}).id || ''; en = (d.list[0] || {}).name || ''; } d.list.forEach(v => { const b = el('button', v.id === ev ? 'on' : '', '<b>' + esc(v.name) + '</b><small>' + (v.fem ? 'Feminina' : 'Masculina') + (v.std ? '' : ', da conta') + '</small>'); b.type = 'button'; b.addEventListener('click', () => { ev = v.id; en = v.name; $$('button', g).forEach(x => x.classList.toggle('on', x === b)); }); g.appendChild(b); }); }); };
    let narr = voz.narrator; const nv = $('.nv', box); NARR.forEach(([v, d], i) => { const b = el('button', v === narr ? 'on' : '', '<b>' + d + '</b><small>' + (i < 5 ? 'Masculina' : 'Feminina') + '</small>'); b.type = 'button'; b.addEventListener('click', () => { narr = v; $$('button', nv).forEach(x => x.classList.toggle('on', x === b)); }); nv.appendChild(b); });
    const kb = $('.kb', box), full = !voz.hasKey; if (full) kb.innerHTML = (voz.connected ? '<label class="vc"><input type="checkbox" class="cbx" checked><span>Usar a chave do Gemini que já está conectada no app</span></label>' : '') + '<div class="kf"' + (voz.connected ? ' hidden' : '') + '><label class="fl" for="vz-k">Chave do Google AI Studio</label><input id="vz-k" class="field" type="password" placeholder="Cole a chave aqui" autocomplete="off"><button class="btn" type="button" data-pega style="margin-top:8px">Pegar chave grátis no Google</button></div>'; else kb.innerHTML = '<button class="btn" type="button" data-troca>Trocar a chave</button>';
    const cb = $('.cbx', kb); if (cb) cb.addEventListener('change', () => { $('.kf', kb).hidden = cb.checked; }); const pg = $('[data-pega]', kb); if (pg) pg.addEventListener('click', () => N.post({ a: 'open', url: 'https://aistudio.google.com/apikey' })); const tr = $('[data-troca]', kb); if (tr) tr.addEventListener('click', () => { N.post({ a: 'voiceSet', key: '', useConnected: false }); voz.hasKey = false; voiceSheet(after); });
    if (full) $('.v-ai', box).prepend(kb);
    kb.appendChild(el('p', 'fine', 'O texto das falas vai para o Google. O plano grátis tem limite por dia; quando acaba, o app usa a voz do celular.'));
    $$('[data-m]', box).forEach(b => b.addEventListener('click', () => mode(b.dataset.m))); mode(voz.mode === 'eleven' ? 'eleven' : ai ? 'ai' : 'phone');
    const save = then => { const m = box.dataset.mode, o = { a: 'voiceSet', mode: m, narrator: narr }; if (m === 'eleven') { if (!Conn.has('elevenlabs')) { toast('Conecte a ElevenLabs primeiro.'); return; } if (!ev) { toast('Escolha uma voz.'); return; } o.elevenVoice = ev; o.elevenName = en; } if (m === 'ai' && full) { if (cb && cb.checked) o.useConnected = true; else { o.key = $('#vz-k', kb).value.trim(); if (!o.key) { toast('Cole a chave primeiro.'); $('#vz-k', kb).focus(); return; } } } vozCb = d => { if (d.error) toast(d.error); else then(); }; N.post(o); };
    openSheet({ title: 'Voz dos vídeos', node: box, actions: [{ label: 'Salvar', kind: 'primary', keep: true, onClick: () => save(() => { closeSheet(); toast('Voz salva'); if (after) setTimeout(after, 250); }) }, { label: 'Ouvir exemplo', icon: 'play', keep: true, onClick: () => save(() => { toast('Preparando…'); vozTest = 'teste'; const t = 'Todo dia, ele recebia uma carta. E quem escrevia... era ele mesmo!'; if (voz.mode === 'eleven') N.post({ a: 'aiTts', id: 'teste', engine: 'eleven', voice: voz.elevenVoice, text: '[excited] Oi! Esta vai ser a voz do seu próximo vídeo.' }); else if (voz.mode === 'ai') N.post({ a: 'aiTts', id: 'teste', text: t, voice: voz.narrator, style: 'energetic viral storyteller, fast-paced, curious and suspenseful' }); else N.post({ a: 'tts', id: 'teste', text: t, rate: 1, pitch: 1 }); }) }] });
  }
  function playTest(b64) { vozTest = null; if (!b64) { toast('Este celular não tem voz em português instalada.'); return; } const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const a = new Audio(URL.createObjectURL(new Blob([u], { type: 'audio/wav' }))); a.onended = () => URL.revokeObjectURL(a.src); a.play().catch(() => toast('Não consegui tocar.')); }

  /* ---------- Markdown / Código ---------- */
  const PURIFY = { FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'link', 'meta'], FORBID_ATTR: ['style', 'srcset'], ALLOW_DATA_ATTR: false };
  function mdHtml(text) {
    let html;
    try { html = window.marked.parse(String(text || ''), { gfm: true, breaks: true, async: false }); }
    catch (e) { html = '<p>' + esc(text) + '</p>'; }
    return window.DOMPurify.sanitize(html, PURIFY);
  }
  function mdNode(text) {
    const d = el('div', 'md'); d.innerHTML = mdHtml(text);
    $$('a', d).forEach(a => { a.dataset.href = a.getAttribute('href') || ''; a.removeAttribute('href'); a.removeAttribute('target'); a.classList.add('lnk'); });
    $$('table', d).forEach(t => { const w = el('div', 'tbl'); t.parentNode.insertBefore(w, t); w.appendChild(t); });
    $$('pre', d).forEach(pre => {
      const code = $('code', pre); if (!code) return;
      const m = /language-([\w+#.-]+)/.exec(code.className || ''); const lang = m ? m[1] : '';
      try {
        if (lang && window.hljs.getLanguage(lang)) window.hljs.highlightElement(code);
        else if (code.textContent.length < 6000) window.hljs.highlightElement(code);
      } catch (e) { /* sem destaque */ }
      const wrap = el('div', 'code');
      const head = el('div', 'code-head', '<span>' + esc(lang || 'código') + '</span><button class="copy" type="button">' + ic('copy') + 'Copiar</button>');
      pre.parentNode.insertBefore(wrap, pre); wrap.appendChild(head); wrap.appendChild(pre);
      const md0 = code.textContent; if (lang === 'skill' || (/^(md|markdown|yaml)?$/.test(lang) && /^---\s*\nname:[\s\S]*?\ndescription:[\s\S]*?\n---/.test(md0))) { const b = el('button', 'btn primary block add-sk', ic('puzzle') + 'Adicionar habilidade'); b.type = 'button'; b.addEventListener('click', () => { packWait(); N.post({ a: 'packText', text: md0 }); }); wrap.appendChild(b); }
    });
    return d;
  }
  document.addEventListener('click', e => {
    const cp = e.target.closest && e.target.closest('.code .copy');
    if (cp) {
      const code = $('code', cp.closest('.code')); const txt = code ? code.textContent : '';
      N.post({ a: 'copy', text: txt });
      cp.classList.add('done'); cp.innerHTML = ic('check') + 'Copiado';
      setTimeout(() => { cp.classList.remove('done'); cp.innerHTML = ic('copy') + 'Copiar'; }, 1800);
      return;
    }
    const a = e.target.closest && e.target.closest('.lnk');
    if (a) { e.preventDefault(); const u = a.dataset.href || ''; if (/^https?:\/\//i.test(u)) N.post({ a: 'open', url: u }); }
  });

  /* ---------- Robô ---------- */
  const moved = k => p => { botPlaced = true; S.botpos = Object.assign({}, S.botpos, { [k]: p }); N.post({ a: 'setting', key: 'botpos', value: JSON.stringify(S.botpos) }); };
  /* nunca cobre os botões do topo nem a caixa de mensagem */
  const area = () => { const q = $('#composer').getBoundingClientRect(); return [58, q.height ? q.top : innerHeight - 130]; };
  const home = window.Bot.create($('#bot-home'), { drag: true, area, moved: moved('home') }), busyBot = window.Bot.create($('#bot-busy'));
  const mateEl = el('div', 'mate'), mate = window.Bot.create(mateEl, { drag: true, area, moved: moved('mate') });
  mateEl.setAttribute('aria-hidden', 'true'); busyBot.set('work');
  /* companheiro no fim da conversa: pensa, trabalha, comemora ou fica triste */
  function mateSync(fresh) {
    const m = msgs[msgs.length - 1], was = mate.base; if (!m) return;
    const bl = m.blocks || [], last = bl[bl.length - 1] || {};
    const now = m.streaming ? (last.kind === 'tool' && last.status === 'run' ? 'work' : 'think') : last.kind === 'error' ? 'sad' : 'idle';
    mateEl.classList.toggle('live', !!m.streaming);
    if (now === was) return;
    mate.set(now);
    if (!fresh && now === 'idle' && (was === 'think' || was === 'work')) mate.set('happy', 1800).act('jump').puff('conf', 9);
    if (!fresh && now === 'sad') mate.act('shake');
  }
  let botPlaced = false;
  let lastTouch = Date.now();
  const homeOn = () => view === 'chat' && !msgs.length && S.mascot && !S.busy && !document.hidden;
  function wake() { lastTouch = Date.now(); if (home.base === 'sleep') { home.set('idle'); home.set('wow', 700).act('jump'); } }
  document.addEventListener('pointerdown', e => { wake(); if (homeOn()) home.lookAt(e.clientX, e.clientY, 1500); }, { passive: true });
  document.addEventListener('pointermove', e => { if (homeOn()) home.lookAt(e.clientX, e.clientY, 1500); }, { passive: true });
  $('#input').addEventListener('input', () => { wake(); const n = $('#input').value.length; if (homeOn()) home.look(((n % 24) / 24 - .5) * 9, 5, 1200); });
  /* vida própria quando ninguém mexe; dorme depois de 45 s */
  setInterval(() => {
    if (!homeOn()) return;
    const quiet = Date.now() - lastTouch;
    if (home.base === 'sleep') { home.puff('z'); return; }
    if (quiet > 45000) { home.look(0, 0).set('sleep'); return; }
    if (quiet < 3500 || home.mood !== 'idle') return;
    const r = Math.random();
    if (r < .3) home.look(-6, 0, 900); else if (r < .6) home.look(6, 0, 900); else if (r < .75) home.act('wave'); else if (r < .9) home.act('peek'); else home.set('happy', 900).act('nod');
  }, 2600);

  /* ---------- Mensagens ---------- */
  const msgsEl = $('#messages');
  let stick = true;
  msgsEl.addEventListener('scroll', () => {
    stick = (msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight) < 90;
    $('#jump').classList.toggle('on', !stick && msgs.length > 0);
  });
  function scrollBottom(force) {
    if (force || stick) { msgsEl.scrollTop = msgsEl.scrollHeight; stick = true; $('#jump').classList.remove('on'); }
    else $('#jump').classList.add('on');
  }
  $('#jump').addEventListener('click', () => scrollBottom(true));

  function toolNode(b) {
    const t = el('div', 'tool ' + (b.status === 'ok' ? 'ok' : b.status === 'err' ? 'err' : 'run'));
    const st = b.status === 'run' ? '<i class="spin"></i>' : ic(b.status === 'err' ? 'warn' : 'check');
    const head = el('button', 't-head', st + '<b>' + esc(b.label || b.name || 'Ferramenta') + '</b><span>' + esc(b.detail || '') + '</span>' + (b.output ? ic('down', 'dim') : ''));
    head.type = 'button';
    t.appendChild(head);
    if (b.output) { const pre = el('pre'); pre.textContent = b.output; t.appendChild(pre); head.addEventListener('click', () => t.classList.toggle('open')); }
    return t;
  }
  function errNode(b) {
    const txt = String(b.text || '');
    const prov = /50\d|40[1-3]|provider|provedor|api error|unavailable|connect|auth|key/i.test(txt);
    const c = el('div', 'errcard');
    c.innerHTML = '<div class="t">Não consegui concluir</div><div>' + esc(txt.slice(0, 600)) + '</div>';
    const btns = el('div', 'btns');
    if (prov) { const b1 = el('button', 'btn primary', 'Escolher modelo'); b1.addEventListener('click', () => modelSheet()); btns.appendChild(b1); }
    const b2 = el('button', 'btn', 'Tentar de novo'); b2.addEventListener('click', retryLast); btns.appendChild(b2);
    c.appendChild(btns); return c;
  }
  function noteNode(m) {
    const n = el('div', 'note' + (m.noteKind === 'wait' ? ' wait' : ''), '<i class="spin"></i><span>' + esc(m.note) + '</span>');
    if (m.noteKind === 'retry') {
      const b = el('button', 'btn', 'Trocar modelo'); b.style.marginLeft = 'auto'; b.addEventListener('click', () => modelSheet()); n.appendChild(b);
    }
    return n;
  }
  function fillAssistant(col, m) {
    const open = $$('.tool', col).map(t => t.classList.contains('open'));
    col.textContent = '';
    let ti = 0, vi = 0;
    (m.blocks || []).forEach(b => {
      if (b.kind === 'text') window.Video.split(b.text || '').forEach(p => {
        if (p.code != null) { const n = vi++; col.appendChild(m.streaming ? window.Video.writing() : window.Video.card(S.conv.id, m.id, n, p.code)); }
        else if (p.text.trim()) col.appendChild(mdNode(p.text));
      });
      else if (b.kind === 'tool') { const t = toolNode(b); if (open[ti++] && b.output) t.classList.add('open'); col.appendChild(t); }
      else if (b.kind === 'audio' && !m.streaming) col.appendChild(audioCard(b));
      else if (b.kind === 'app' && !m.streaming) col.appendChild(appCard(b));
      else if (b.kind === 'error') col.appendChild(errNode(b));
    });
    if (m.note) col.appendChild(noteNode(m));
    if (m.streaming) return;
    const text = (m.blocks || []).filter(b => b.kind === 'text').map(b => b.text).join('\n\n');
    if (!text.trim()) return;
    const acts = el('div', 'acts');
    const btn = (icon, label, fn) => { const c = el('button', 'ib sm', ic(icon)); c.type = 'button'; c.setAttribute('aria-label', label); c.addEventListener('click', fn); acts.appendChild(c); };
    btn('copy', 'Copiar resposta', () => { N.post({ a: 'copy', text }); toast('Resposta copiada'); });
    btn('refresh', 'Refazer resposta', retryLast);
    col.appendChild(acts);
  }
  function fillUser(bubble, m) {
    bubble.textContent = '';
    (m.blocks || []).forEach(b => {
      if (b.kind === 'file') bubble.appendChild(el('span', 'fchip', ic('file') + esc(b.name || b.detail)));
    });
    const t = (m.blocks || []).filter(b => b.kind === 'text').map(b => b.text).join('\n');
    if (t) { const s = el('div'); s.textContent = t; bubble.appendChild(s); }
  }
  function buildMsgEl(m) {
    const w = el('div', 'msg ' + m.role); w.dataset.id = m.id;
    if (m.role === 'user') { const b = el('div', 'bubble'); fillUser(b, m); w.appendChild(b); }
    else {
      const col = el('div', 'col'); fillAssistant(col, m); w.appendChild(col);
    }
    return w;
  }
  function renderMsgs(force) {
    msgsEl.textContent = '';
    msgs.forEach(m => msgsEl.appendChild(buildMsgEl(m)));
    if (!msgs.length && kindOf() === 'game') Studio.load();
    msgsEl.appendChild(mateEl); mateSync(true);
    $('#empty-state').classList.toggle('hidden', msgs.length > 0);
    msgsEl.style.display = msgs.length === 0 ? 'none' : 'flex';
    scrollBottom(force);
  }
  let raf = 0, dirty = {};
  function updateMsgDom(m) {
    dirty[m.id] = m;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const items = dirty; dirty = {};
      Object.keys(items).forEach(id => {
        const m2 = items[id];
        let w = msgsEl.querySelector('.msg[data-id="' + CSS.escape(id) + '"]');
        if (!w) { w = buildMsgEl(m2); msgsEl.insertBefore(w, mateEl); }
        else if (m2.role === 'assistant') fillAssistant($('.col', w), m2);
        else fillUser($('.bubble', w), m2);
      });
      $('#empty-state').classList.toggle('hidden', msgs.length > 0);
      msgsEl.style.display = msgs.length === 0 ? 'none' : 'flex';
      mateSync(false);
      scrollBottom(false);
    });
  }

  /* ---------- Envio ---------- */
  function syncSend() { $('#send-btn').disabled = !S.gen.running && !$('#input').value.trim() && !pending.length; }
  function autosize() { const t = $('#input'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 160) + 'px'; syncSend(); }
  $('#input').addEventListener('input', autosize);
  const Ditado = window.Ditado({ $, N, toast, autosize });
  function renderPending() {
    const r = $('#attachments-row'); r.textContent = '';
    pending.forEach((f, i) => {
      const c = el('span', 'achip', ic('file') + '<span>' + esc(f.name) + '</span>');
      const x = el('button', '', ic('x')); x.type = 'button'; x.addEventListener('click', () => { pending.splice(i, 1); renderPending(); });
      c.appendChild(x); r.appendChild(c);
    });
    syncSend();
  }
  function send(textOverride, auto) {
    if (S.gen.running) return;
    if (!auto) { fixes = 0; Ditado.cancel(); }
    const said = String(textOverride != null ? textOverride : $('#input').value), wants = BUILD_RX.test(said) && !/v[ií]deo|roteiro|ideias?\s+(de|para|pra)|\btextos?\b|\blistas?\b|\bresumo|\bnomes?\b/i.test(said), isGame = /\b(jogos?|joguinhos?|games?|minecraft|mundos? (3d )?de blocos)\b/i.test(said);
    if (!auto && !pending.length && textOverride == null && Studio.shortcut(said.trim())) { $('#input').value = ''; autosize(); return; }
    if (!auto && wants && (kindOf() === 'chat' || (kindOf() === 'code' && isGame && !msgs.length) || (kindOf() === 'game' && !isGame && !msgs.length))) { const files = pending.slice(); toBuild(isGame, () => { pending = files; if (textOverride == null) { $('#input').value = ''; autosize(); } send(said, 'go'); }); return; }
    const ta = $('#input');
    const text = String(textOverride != null ? textOverride : ta.value).trim();
    if (!text && !pending.length) return;
    if (!auto && !pending.length && addText(text)) { if (textOverride == null) { ta.value = ''; autosize(); } return; }
    const big = kindOf() === 'game' || (isGame && kindOf() === 'code') ? 'game' : /v[ií]deo|\bmp4\b|desenho animado|anima[çc][ãa]o|\breels?\b|tik ?tok/i.test(text) ? 'video' : wants && kindOf() === 'code' ? 'code' : '';
    if (big && auto !== true && auto !== 'ok') { const files = pending.slice(); if (weakFor(big, () => { pending = files; send(text, 'ok'); if (textOverride == null) { $('#input').value = ''; autosize(); } })) return; }
    draft = { text, files: pending.slice() };
    if (view !== 'chat') go('chat');
    N.post({ a: 'send', text, files: pending });
    if (textOverride == null) { ta.value = ''; autosize(); }
    pending = []; renderPending();
  }
  function retryLast() {
    const last = [...msgs].reverse().find(m => m.role === 'user');
    if (!last) return;
    const t = (last.blocks || []).filter(b => b.kind === 'text').map(b => b.text).join('\n');
    if (t) send(t);
  }
  $('#send-btn').addEventListener('click', () => { if (S.gen.running) N.post({ a: 'stop' }); else send(); });
  $('#attach-btn').addEventListener('click', () => openSheet({ title: 'Adicionar', actions: [
    { label: 'Anexar foto ou arquivo', icon: 'file', onClick: () => N.post({ a: 'attach' }) },
    { label: 'Trazer outra conversa', icon: 'msgs', keep: true, onClick: () => bringSheet() },
    { label: 'Criar site', icon: 'globe', keep: true, onClick: () => siteSheet() },
    { label: 'Criar jogo', icon: 'game', keep: true, onClick: () => gameSheet() },
    { label: 'Criar vídeo MP4', icon: 'film', keep: true, onClick: () => videoSheet() },
    { label: 'Editar um vídeo meu', icon: 'edit', onClick: () => { const t = $('#input'); if (!t.value.trim()) { t.value = 'Edite o vídeo anexado: corte as melhores partes e coloque títulos, transições e música.'; autosize(); } N.post({ a: 'attach' }); } }] }));
  $('#busy-retry').addEventListener('click', () => N.post({ a: 'retryExtract' }));

  /* ---------- Pasta / Sugestões ---------- */
  function askFolder() {
    openSheet({
      title: 'Onde guardar seus projetos?',
      html: '<p>Escolha uma pasta do celular para abrir os arquivos também pelo gerenciador. A pasta interna só pode ser vista por aqui.</p>',
      actions: [
        { label: 'Escolher pasta do celular', kind: 'primary', icon: 'folder', onClick: () => N.post({ a: 'pickFolder' }) },
        { label: 'Usar pasta interna do app', onClick: () => N.post({ a: 'useInternal' }) },
        { label: 'Agora não' }
      ]
    });
  }
  function buildSugg(container) {
    container.textContent = '';
    (SUGGESTIONS[kindOf()] || []).forEach(s => {
      const b = el('button', '', ic(s.e) + '<span>' + esc(s.t) + '</span>'); b.type = 'button';
      b.addEventListener('click', () => { if (s.fn) { s.fn(); return; } const t = $('#input'); t.value = s.p; autosize(); t.focus(); t.setSelectionRange(s.p.length, s.p.length); }); container.appendChild(b);
    });
  }

  /* ---------- Conversas ---------- */
  function renderConvs() {
    const q = ($('#conv-search').value || '').toLowerCase();
    const list = $('#conv-list'); list.textContent = '';
    const items = S.convs.filter(c => !q || (c.name || '').toLowerCase().includes(q) || (c.preview || '').toLowerCase().includes(q));
    if (!items.length) { list.appendChild(el('div', 'empty-s', q ? 'Nenhuma conversa encontrada.' : 'Nenhuma conversa ainda.')); return; }
    items.forEach(c => {
      const b = el('button', 'row' + (c.id === S.conv.id ? ' on' : ''), ic(c.kind === 'chat' ? 'msgs' : c.kind === 'game' ? 'game' : 'code') + '<span class="rt"><b>' + esc(c.name) + '</b><small>' + esc(c.preview || 'Sem mensagens') + '</small></span><time>' + esc(ago(c.ts)) + '</time>');
      b.type = 'button';
      holdable(b, () => { N.post({ a: 'openConv', id: c.id }); go('chat'); }, () => convMenu(c));
      list.appendChild(b);
    });
  }
  function convMenu(c) {
    openSheet({
      title: c.name, actions: [
        { label: 'Abrir', icon: 'msgs', onClick: () => { N.post({ a: 'openConv', id: c.id }); go('chat'); } },
        { label: 'Renomear', icon: 'edit', onClick: () => promptSheet('Renomear conversa', c.name, 'Salvar', v => v.trim() && N.post({ a: 'renameConv', id: c.id, name: v.trim() })) },
        { label: 'Excluir', kind: 'danger', icon: 'trash', onClick: () => confirmSheet('Excluir conversa?', c.folderKind === 'saf' ? 'O histórico desta conversa será apagado. Os arquivos da pasta do celular continuam lá.' : 'O histórico e tudo o que foi criado nesta conversa, como jogos e sites, serão apagados.', 'Excluir', () => N.post({ a: 'deleteConv', id: c.id })) },
        { label: 'Fechar' }]
    });
  }
  $('#conv-search').addEventListener('input', renderConvs);
  $('#conv-new').addEventListener('click', () => act('newChat'));

  /* ---------- Projetos ---------- */
  function renderProject() {
    const f = S.conv.folder || { kind: 'none' }, s = S.conv.sync || {};
    const card = $('#proj-card');
    const title = f.kind === 'saf' ? (f.name || 'Pasta do celular') : f.kind === 'internal' ? 'Pasta interna do app' : 'Nenhuma pasta escolhida';
    const sub = f.kind === 'saf'
      ? (s.state === 'syncing' ? 'Sincronizando com o Linux do app…' : s.state === 'error' ? 'Erro na última sincronização. Veja o relatório.' : s.last ? 'Sincronizado ' + (/ (min|h)$/.test(ago(s.last)) ? 'há ' : '') + ago(s.last) + (s.summary ? ' · ' + s.summary : '') : 'Ainda não sincronizado')
      : f.kind === 'internal' ? 'Os arquivos ficam só dentro do app. Escolha uma pasta do celular para acessá-los.'
        : 'Escolha onde guardar os projetos desta conversa.';
    card.innerHTML = '<div class="row still">' + ic('folder') + '<span class="rt"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span></div>';
    const btns = el('div', 'btns');
    const add = (label, cls, fn) => { const b = el('button', 'btn ' + cls, label); b.type = 'button'; b.addEventListener('click', fn); btns.appendChild(b); };
    add(f.kind === 'saf' ? 'Alterar pasta' : 'Escolher pasta', 'primary', () => N.post({ a: 'pickFolder' }));
    if (f.kind === 'saf') { add('Sincronizar agora', '', () => N.post({ a: 'syncNow' })); add('Relatório', '', () => N.post({ a: 'report' })); add('Usar só a interna', '', () => N.post({ a: 'useInternal' })); }
    add('Enviar para o GitHub', '', () => Studio.publish(S.conv.id, '', S.conv.name)); card.appendChild(btns);
    renderFs();
  }
  function lsDir(path) { fs.loading = true; fs.path = path || ''; renderFs(); N.post({ a: 'ls', path: fs.path }); }
  function renderFs() {
    const crumbs = $('#fs-crumbs'); crumbs.textContent = '';
    const root = el('button', '', 'projeto'); root.type = 'button'; root.addEventListener('click', () => lsDir('')); crumbs.appendChild(root);
    const parts = fs.path ? fs.path.split('/') : [];
    parts.forEach((p, i) => { crumbs.appendChild(document.createTextNode('›')); const b = el('button', '', esc(p)); b.type = 'button'; b.addEventListener('click', () => lsDir(parts.slice(0, i + 1).join('/'))); crumbs.appendChild(b); });
    const list = $('#fs-list'); list.textContent = '';
    if (fs.loading) { list.appendChild(el('div', 'empty-s', 'Carregando…')); return; }
    if (fs.error) { list.appendChild(el('div', 'empty-s', esc(fs.error))); return; }
    if (!fs.entries.length) { list.appendChild(el('div', 'empty-s', 'Esta pasta está vazia.<br>Peça à IA para criar um projeto!')); return; }
    fs.entries.forEach(e => {
      const r = el('button', 'row', ic(e.dir ? 'folder' : 'file', e.dir ? 'acc' : 'dim') + '<span class="rt"><b>' + esc(e.name) + '</b><small>' + (e.dir ? 'Pasta' : sizeFmt(e.size || 0)) + ' · ' + esc(ago(e.mtime)) + '</small></span>' + (e.dir ? ic('next', 'dim') : ''));
      r.type = 'button';
      r.addEventListener('click', () => { const p = (fs.path ? fs.path + '/' : '') + e.name; if (e.dir) lsDir(p); else if (/\.mp4$/i.test(e.name)) openVideo(p); else if (/\.html?$/i.test(e.name)) htmlSheet(p); else N.post({ a: 'cat', path: p }); });
      list.appendChild(r);
    });
  }
  function htmlSheet(p) { const conv = S.conv.id; openSheet({ title: p.split('/').pop(), actions: [{ label: 'Abrir', kind: 'primary', icon: 'play', onClick: () => N.post({ a: 'appOpen', conv, path: p }) }, { label: 'Ver código', icon: 'code', onClick: () => N.post({ a: 'cat', path: p }) }, { label: 'Criar APK', icon: 'down2', keep: true, onClick: () => Studio.apk(conv, p) }, { label: 'Publicar', icon: 'globe', keep: true, onClick: () => Studio.publish(conv, p, '', true) }, { label: 'Compartilhar', icon: 'share', onClick: () => N.post({ a: 'appShare', conv, path: p }) }] }); }
  async function openVideo(p) {
    const conv = S.conv.id, node = await window.Video.open(conv, p); if (!node) return;
    openSheet({ title: p.split('/').pop(), node, actions: [
      { label: 'Salvar na galeria', kind: 'primary', icon: 'down2', keep: true, onClick: () => N.post({ a: 'videoExport', conv, path: p, share: false }) },
      { label: 'Compartilhar', icon: 'share', keep: true, onClick: () => N.post({ a: 'videoExport', conv, path: p, share: true }) }] });
  }
  $('#fs-refresh').addEventListener('click', () => lsDir(fs.path));

  /* ---------- Configurações ---------- */
  const THEMES = [['auto', 'Sistema'], ['light', 'Claro'], ['dark', 'Escuro']];
  function setting(key, value) { S.settings = Object.assign({}, S.settings, { [key]: value }); N.post({ a: 'setting', key, value }); renderChrome(); }
  function modeNodes(box, after) {
    const cur = (S.settings || {}).mode || 'auto'; box.textContent = '';
    MODES.forEach(m => {
      const b = el('button', 'row', '<span class="rt"><b>' + esc(m.t) + '</b><small>' + esc(m.d) + '</small></span>' + (cur === m.id ? ic('check', 'acc') : '')); b.type = 'button';
      b.addEventListener('click', () => { setting('mode', m.id); if (after) after(); }); box.appendChild(b);
    });
    return box;
  }
  function renderSettings() {
    const seg = $('#theme-seg'), th = (S.settings || {}).theme || 'dark'; seg.textContent = '';
    THEMES.forEach(([id, t]) => { const b = el('button', th === id ? 'on' : '', t); b.type = 'button'; b.addEventListener('click', () => setting('theme', id)); seg.appendChild(b); });
    modeNodes($('#mode-list')); levelNodes($('#level-box'));
    $('#gh-s').textContent = S.github ? 'Conectado como ' + S.github : 'Conectar para enviar projetos'; ['chat', 'code', 'game', 'video'].forEach(k => { const m = find(picked(k)), own = k === 'chat' || k === 'code' || (S.picked || {})[k]; $('#sub-' + k).textContent = own ? (curto(picked(k)) || 'Escolher') + (m && m.cost ? ' · ' + (paid(m) ? 'pago' : 'grátis') : '') : 'O mesmo do ' + (k === 'game' ? 'Code' : 'Chat'); });
    const [t, k] = srvText();
    $('#srv-title').textContent = t;
    $('#srv-sub').textContent = S.server.state === 'READY' ? 'Rodando neste aparelho' : (S.server.msg || 'Aguarde alguns instantes');
    $('#srv-dot').className = k;
    $('#bot-back').hidden = !(home.spot || mate.spot);
  }
  $('#bot-back').addEventListener('click', () => { home.place(null); mate.place(null); S.botpos = {}; N.post({ a: 'setting', key: 'botpos', value: '{}' }); renderSettings(); toast('O robô voltou ao lugar dele'); });

  /* ---------- Ajuda, apoio e sobre ---------- */
  const APP = window.APP || {}, NOME = APP.nome || 'Sasa AI';
  /* código Pix "copia e cola" (padrão BR Code do Banco Central) */
  function pixKey(k) {
    k = String(k || '').trim(); if (/@/.test(k)) return k.toLowerCase(); if (/^[0-9a-f]{8}-/i.test(k)) return k.toLowerCase(); const n = k.replace(/\D/g, ''); if (/^\+/.test(k)) return '+' + n; if (n.length === 14) return n;
    if (n.length === 11) { const dv = c => { let s = 0; for (let i = 0; i < c; i++) s += +n[i] * (c + 1 - i); return (s * 10 % 11) % 10; }; return dv(9) === +n[9] && dv(10) === +n[10] ? n : '+55' + n; } return n.length === 10 ? '+55' + n : k;
  }
  function pixCode(value) {
    const f = (id, v) => id + String(v.length).padStart(2, '0') + v, plain = (s, m) => String(s).normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').trim().toUpperCase().slice(0, m);
    const p = f('00', '01') + f('26', f('00', 'br.gov.bcb.pix') + f('01', pixKey(APP.pixChave))) + f('52', '0000') + f('53', '986') + (value ? f('54', value.toFixed(2)) : '') + f('58', 'BR') + f('59', plain(APP.pixNome || APP.autor || 'APP', 25) || 'APP') + f('60', 'BRASIL') + f('62', f('05', '***')) + '6304';
    let c = 0xFFFF; for (let i = 0; i < p.length; i++) { c ^= p.charCodeAt(i) << 8; for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; } return p + c.toString(16).toUpperCase().padStart(4, '0');
  }
  window.__pix = pixCode;
  const FAQ = [
    ['A IA não responde ou dá erro', 'Toque no nome do modelo, na caixa de mensagem, e escolha outro. Se todos falharem, a chave pode ter vencido ou ficado sem saldo: toque em Conectar e cole uma nova. Em Configurações, “Reiniciar assistente” também ajuda.'],
    ['Como conseguir uma chave de API?', 'Abra Conectar provedor, escolha um serviço e toque em “Onde pegar a chave”. Alguns têm plano gratuito com limite de uso. A chave fica guardada só no seu celular.'],
    ['Qual a diferença entre Chat, Code e Jogos?', 'Chat é para conversar, pesquisar e criar vídeos. Code cria sites e arquivos na pasta que você escolher. Jogos é só para jogos: tem modelos prontos e guarda tudo o que você já criou.'],
    ['Como fazer um site ou jogo bom?', 'Para site, toque em + no Code e escolha Criar site. Para jogo, abra a aba Jogos e toque em um modelo. Descreva com detalhes. O app testa o resultado sozinho e pede a correção se achar erro. Depois peça mudanças, como “deixe mais difícil” ou “troque para tons de verde”. Um modelo de IA mais forte dá resultados bem melhores.'],
    ['Como adicionar habilidades e plugins?', 'Abra Habilidades e plugins e toque em Adicionar. Vale link do GitHub, arquivo .skill ou .zip, comando /plugin install ou o texto pronto. Também dá para mandar qualquer um deles no chat, ou pedir “crie uma habilidade para…” e tocar no botão que aparece.'],
    ['Como transformar em APK?', 'Toque em Criar APK no cartão do jogo ou site, escolha nome e ícone e instale ou envie para alguém. Quando você mudar o jogo e criar de novo, a versão nova instala por cima da antiga. Se desinstalar o Sasa AI, os próximos APKs não atualizam os antigos.'],
    ['Como colocar na internet?', 'Toque em Publicar no cartão. O app envia para o seu GitHub e devolve um link que qualquer pessoa abre, de graça. Para mandar o projeto inteiro, abra Projetos e arquivos e toque em Enviar para o GitHub.'],
    ['Como fazer um vídeo bom?', 'Conte a história com detalhes: quem são os personagens, onde acontece, qual é o problema e como termina. Depois peça ajustes, como “deixe o final mais engraçado”.'],
    ['Como deixar a voz melhor?', 'Em Configurações, abra Voz dos vídeos e escolha Google ou ElevenLabs. As duas precisam de uma chave e têm plano grátis. Ou toque em Editar falas no vídeo e grave com a sua própria voz.'],
    ['Qual modelo escolher?', 'Toque no nome do modelo, na caixa de mensagem. Você pode ter um para o Chat, um para o Code, um para Jogos e um para Vídeos. Em Grátis e Pagos só aparecem os que têm nota boa naquela tarefa; em Todos aparece o resto. Grátis quer dizer com limite de uso, definido pelo provedor.'],
    ['O que são Conexões?', 'São contas suas que a IA pode usar, como Notion, GitHub, Zapier e ElevenLabs. Abra o menu, toque em Conexões e escolha o serviço. Depois é só citar o nome dele no pedido. A IA começa podendo apenas consultar; você libera alterações se quiser.'],
    ['Como mudar uma fala do vídeo?', 'Toque em Editar falas, mude o texto e toque em Gravar vídeo de novo. Não gasta mensagens da IA.'],
    ['Dá para falar em vez de digitar?', 'Sim. Toque no microfone ao lado do botão de enviar e fale. O texto aparece no campo para você conferir e enviar. Toque de novo para parar. Quem transcreve é o serviço de voz do seu celular, que costuma ser o do Google.'],
    ['O vídeo saiu sem voz', 'Instale a voz em português: no Android, procure por “conversão de texto em voz” nas configurações e baixe Português (Brasil). Depois peça o vídeo de novo.'],
    ['Onde ficam meus vídeos e arquivos?', 'Em Projetos e arquivos. Nos vídeos, toque em “Salvar na galeria” para guardar em Filmes/Sasa AI. Desinstalar o app apaga o que estiver só na pasta interna.']];
  function renderDonate() {
    const box = $('#donate-body'); box.textContent = ''; let val = 10;
    box.appendChild(el('div', 'd-hero', '<svg viewBox="0 0 48 48" aria-hidden="true"><use href="#bothead"/></svg><h3>Ajude o ' + esc(NOME) + ' a continuar</h3><p>Este app é feito de forma independente. Qualquer valor ajuda a trazer novidades e correções.</p>'));
    const c = el('div', 'card pix', '<label class="fl">Escolha o valor</label><div class="vals"></div><div class="d-outro" hidden><input id="d-valor" class="field" inputmode="decimal" placeholder="Quanto? Ex.: 15,00" aria-label="Valor em reais" autocomplete="off"></div>'), vals = $('.vals', c), outro = $('.d-outro', c), inp = $('#d-valor', c);
    const draw = () => { vals.textContent = ''; [[5, 'R$ 5'], [10, 'R$ 10'], [20, 'R$ 20'], [50, 'R$ 50'], [100, 'R$ 100'], [0, 'Outro']].forEach(([v, t]) => { const x = el('button', v === val ? 'on' : '', t); x.type = 'button'; x.setAttribute('aria-pressed', v === val); x.addEventListener('click', () => { val = v; draw(); if (!v) inp.focus(); }); vals.appendChild(x); }); outro.hidden = val !== 0; }; draw();
    const go1 = el('button', 'btn primary block', ic('copy') + 'Copiar código Pix'); go1.type = 'button'; go1.addEventListener('click', () => {
      let v = val; if (!v && inp.value.trim()) { v = Math.round(parseFloat(inp.value.replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) * 100) / 100; if (!(v > 0) || v > 100000) { toast('Digite um valor válido.'); inp.focus(); return; } }
      N.post({ a: 'copy', text: pixCode(v) }); toast('Código copiado. Agora é só colar no banco.'); mate.set('love', 1600);
    }); c.appendChild(go1);
    const k = el('button', 'btn block', 'Copiar só a chave Pix'); k.type = 'button'; k.addEventListener('click', () => { N.post({ a: 'copy', text: APP.pixChave }); toast('Chave copiada.'); }); c.appendChild(k); box.appendChild(c);
    box.appendChild(el('ol', 'd-passos', '<li>Toque em <b>Copiar código Pix</b>.</li><li>Abra o app do seu banco e escolha <b>Pix copia e cola</b>.</li><li>Cole, confira o nome e confirme. Obrigado!</li>'));
  }
  function renderHelp() {
    const box = $('#help-body'); box.textContent = '';
    box.appendChild(el('h3', '', 'Dúvidas')); const q = el('div', 'card faq'); FAQ.forEach(([t, x]) => q.appendChild(el('details', '', '<summary>' + esc(t) + '</summary><p>' + esc(x) + '</p>'))); box.appendChild(q);
    let s = el('div', 'card'); const row = (i, t, d, fn) => { const b = el('button', 'row', ic(i) + '<span class="rt"><b>' + t + '</b><small>' + d + '</small></span>'); b.type = 'button'; b.addEventListener('click', fn); s.appendChild(b); };
    row('play', 'Ver a introdução de novo', 'Como usar, permissões e chave da IA', () => Tour.replay()); row('file', 'Termos de uso', 'O que você aceitou ao começar', () => Tour.terms()); box.appendChild(el('h3', '', 'Começar')); box.appendChild(s);
    box.appendChild(el('h3', '', 'Algo deu errado?')); s = el('div', 'card');
    row('copy', 'Copiar dados do problema', 'Versão, modelo e estado. Não inclui conversas nem chaves', () => { N.post({ a: 'copy', text: NOME + ' v' + S.version + '\nChat: ' + (picked('chat') || '-') + '\nCode: ' + (picked('code') || '-') + '\nAssistente: ' + S.server.state + (S.server.msg ? ' (' + S.server.msg + ')' : '') + '\n' + ((/Android [^;)]+|Chrome\/\d+/g[Symbol.match](navigator.userAgent) || []).join(' · ')) }); toast('Copiado. Cole na mensagem para o suporte.'); });
    if (APP.instagram) row('insta-ic', 'Falar no Instagram', '@' + APP.instagram, () => act('instagram')); if (APP.suporte) row('msgs', 'Falar com o suporte', 'Abre a página de suporte', () => N.post({ a: 'open', url: APP.suporte })); row('refresh', 'Reiniciar assistente', 'Resolve a maioria dos travamentos', () => act('restartServer')); box.appendChild(s);
  }
  /* ---------- Habilidades ---------- */
  let skills = null; const SK = { 'criar-site': ['globe', 'Sites bonitos', 'Temas, ícones, ilustrações, sacola de pedidos e WhatsApp'], 'criar-jogo': ['game', 'Jogos 2D e 3D', 'Motor com toque, som, personagens, fases e recorde'], 'criar-mundo': ['globe', 'Mundos de blocos', 'Mundo aberto em 3D com mineração, criaturas, construções e missões'], 'criar-video': ['film', 'Vídeos e desenhos animados', 'Personagens, filmes em blocos, luz de cinema, vozes e efeitos'], 'usar-remotion': ['code', 'Vídeos com Remotion', 'Avançado: baixa o Node.js e o Remotion só quando você pedir'] };
  function renderSkills() {
    const box = $('#skills-body'); box.textContent = ''; const ad = el('button', 'btn primary block', ic('plus') + 'Adicionar habilidade ou plugin'); ad.type = 'button'; ad.addEventListener('click', addSheet); box.append(ad, el('p', 'lead', 'A IA usa a habilidade certa sozinha quando o pedido combina com ela. Você também pode mandar o arquivo ou o link no chat.')); if (!skills) return;
    const card = (list) => { const c = el('div', 'card'); list.forEach(k => { const d = SK[k.name] || [k.plugin ? 'plug' : 'puzzle', k.name, k.desc || (k.plugin ? 'Plugin' : 'Habilidade')], row = el('div', 'row skill', ic(d[0]) + '<button class="rt" type="button"><b>' + esc(d[1]) + '</b><small>' + esc(d[2]) + '</small></button>'), sw = el('input', 'sw'); sw.type = 'checkbox'; sw.checked = k.on; sw.setAttribute('aria-label', 'Usar ' + d[1]); sw.addEventListener('change', () => N.post({ a: 'skillToggle', name: (k.plugin ? 'plugin:' : '') + k.name, on: sw.checked })); $('.rt', row).addEventListener('click', () => { if (k.plugin) plugSheet(k); else if (k.own) skillSheet(k); else { sw.checked = !sw.checked; sw.dispatchEvent(new Event('change')); } }); row.appendChild(sw); c.appendChild(row); }); return c; };
    box.append(el('h3', '', 'Do app'), card(skills.filter(k => !k.own))); const own = skills.filter(k => k.own && !k.plugin), pl = skills.filter(k => k.plugin); if (own.length) box.append(el('h3', '', 'Suas habilidades'), card(own)); if (pl.length) box.append(el('h3', '', 'Plugins'), card(pl));
  }
  function skillSheet(k) {
    const box = el('div', '', '<label class="fl" for="sk-n">Nome</label><input id="sk-n" class="field" maxlength="48" placeholder="Ex.: legendas da loja" autocomplete="off"><label class="fl" for="sk-d">Quando usar</label><textarea id="sk-d" class="field" rows="2" placeholder="Ex.: quando eu pedir legenda para Instagram"></textarea><label class="fl" for="sk-t">O que a IA deve fazer</label><textarea id="sk-t" class="field" rows="8" placeholder="Ex.: escreva até 3 linhas, com humor leve, e termine com uma pergunta. Nunca use mais de 2 emojis."></textarea>'); if (k) { $('#sk-n', box).value = k.name; $('#sk-d', box).value = k.desc; $('#sk-t', box).value = k.text; }
    const ed = k && !k.fresh; openSheet({ title: ed ? 'Editar habilidade' : 'Nova habilidade', node: box, actions: [{ label: 'Salvar', kind: 'primary', keep: true, onClick: () => N.post({ a: 'skillSave', old: ed ? k.name : '', name: $('#sk-n').value.trim(), desc: $('#sk-d').value.trim(), text: $('#sk-t').value.trim() }) }, ed ? { label: 'Excluir', kind: 'danger', icon: 'trash', keep: true, onClick: () => confirmSheet('Excluir habilidade?', 'A IA deixa de usar “' + k.name + '”.', 'Excluir', () => N.post({ a: 'skillDelete', name: k.name })) } : null].filter(Boolean) });
  }
  function plugSheet(k) {
    const tags = l => '<div class="tags">' + l.map(x => '<span>' + esc(x) + '</span>').join('') + '</div>';
    openSheet({ title: k.name, html: '<p>' + esc(k.desc) + '</p>' + (k.commands.length ? '<label class="fl">Comandos para usar no chat</label>' + tags(k.commands.map(c => '/' + k.name + ':' + c)) : '') + (k.skills.length ? '<label class="fl">Habilidades</label>' + tags(k.skills) : '') + (k.agents ? '<p class="fine">Inclui ' + k.agents + (k.agents === 1 ? ' agente.' : ' agentes.') + '</p>' : '') + (k.auto ? '<p class="fine">Este plugin roda programas ou conexões próprias.</p>' : ''), actions: [{ label: 'Excluir plugin', kind: 'danger', icon: 'trash', keep: true, onClick: () => confirmSheet('Excluir plugin?', 'A IA deixa de usar “' + k.name + '”.', 'Excluir', () => N.post({ a: 'skillDelete', name: 'plugin:' + k.name })) }] });
  }
  function addSheet() {
    const box = el('div', '', '<label class="fl" for="pk-t" style="margin-top:0">Cole um link, um comando ou o texto da habilidade</label><textarea id="pk-t" class="field" rows="3" placeholder="github.com/dono/projeto" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea><label class="fl">Ou escolha de outro jeito</label><div class="mlist"></div>'), l = $('.mlist', box);
    const row = (i, t, d, fn) => { const b = el('button', 'row', ic(i) + '<span class="rt"><b>' + t + '</b><small>' + d + '</small></span>' + ic('next', 'dim')); b.type = 'button'; b.addEventListener('click', fn); l.appendChild(b); };
    row('file', 'Escolher arquivo', '.skill, .zip ou SKILL.md', () => N.post({ a: 'packFile' })); row('puzzle', 'Habilidades da Anthropic', 'Documentos, design e mais', () => packLink('https://github.com/anthropics/skills')); row('plug', 'Plugins do Claude Code', 'Catálogo oficial', () => packLink('https://github.com/anthropics/claude-plugins-official')); row('edit', 'Escrever a minha', 'Ensine a IA do seu jeito', () => skillSheet(null));
    openSheet({ title: 'Adicionar', node: box, actions: [{ label: 'Continuar', kind: 'primary', keep: true, onClick: () => { const t = $('#pk-t').value.trim(); if (!t) { toast('Cole algo primeiro ou escolha uma opção.'); return; } if (!addText(t, true)) { closeSheet(); skillSheet({ name: '', desc: '', text: t, fresh: true }); } } }] });
  }
  function packWait(t) { openSheet({ title: t || 'Procurando', html: '<p class="wait"><i class="spin"></i> Lendo o pacote…</p>' }); packOn = true; }
  let packOn = false; const packLink = t => { packWait('Baixando'); N.post({ a: 'packLink', text: t }); };
  const GH = /(?:https?:\/\/)?(?:www\.)?github\.com\/[\w.-]+\/[\w.-]+\S*|https:\/\/\S+\.(?:skill|zip|plugin|md)\b/i;
  /* reconhece link, comando de instalação ou SKILL.md colado; direct = veio da tela Adicionar */
  function addText(t, direct) {
    t = t.trim(); if (/^\/plugins?$/i.test(t)) { go('skills'); return true; }
    if (/^---\s*\n[\s\S]*?\n---/.test(t) && /^name:/m.test(t) && /^description:/m.test(t)) { packWait(); N.post({ a: 'packText', text: t }); return true; }
    if (/^\/plugin\s+(install|marketplace\s+add)\s+\S/i.test(t) || /^(npx\s+(-y\s+)?)?(skills|plugins)(@\S+)?\s+add\s+\S/i.test(t)) { packLink(t); return true; }
    const m = GH.exec(t); if (!m) { if (direct && /^[\w.-]+\/[\w.-]+$/.test(t)) { packLink(t); return true; } return false; }
    const only = t === m[0]; if (direct || (only && /skill|plugin/i.test(t)) || (t.length < 240 && /\b(instal\w*|adicion\w*|coloc\w*|bot[ae]r?|add)\b/i.test(t) && /skill|plugin|habilidade/i.test(t))) { packLink(/^https?:/i.test(m[0]) ? m[0] : 'https://' + m[0]); return true; } return false;
  }
  function packSheet(d) {
    const its = d.items, sel = new Set(), slug = x => String(x).toLowerCase(); let w = d.want ? its.filter(i => slug(i.name) === slug(d.want)) : []; if (its.length === 1) w = its; w.forEach(i => sel.add(i.key)); if (d.want && !w.length) toast('Não achei “' + d.want + '”. Veja o que há neste catálogo.');
    const one = w.length === 1 ? w[0] : null, box = el('div', 'packs'), list = el('div', 'mlist'), act1 = () => { const b = $('#sheet-actions .btn'); if (b) { b.disabled = !sel.size; b.innerHTML = ic('plus') + (sel.size > 1 ? 'Adicionar ' + sel.size : 'Adicionar'); } };
    if (one) box.appendChild(el('div', '', '<p><b>' + (one.plugin ? 'Plugin' : 'Habilidade') + '</b></p><p style="margin-top:6px">' + esc(one.desc || 'Sem descrição.') + '</p>' + (one.have ? '<p class="fine">Você já tem. Adicionar de novo atualiza para esta versão.</p>' : '')));
    else {
      const q = el('label', 'find', ic('search', 'dim') + '<input type="search" placeholder="Buscar" autocomplete="off">'), draw = () => { const s = $('input', q).value.trim().toLowerCase(); list.textContent = ''; const f = its.filter(i => !s || (i.name + ' ' + i.desc).toLowerCase().includes(s)); f.slice(0, 80).forEach(i => { const r = el('label', 'row', '<span class="rt"><b>' + esc(i.name) + '</b><small>' + (i.have ? 'Já adicionada. ' : '') + esc(i.desc) + '</small></span><input type="checkbox" class="cbx">'), c = $('input', r); c.checked = sel.has(i.key); c.addEventListener('change', () => { c.checked ? sel.add(i.key) : sel.delete(i.key); act1(); }); list.appendChild(r); }); if (!f.length) list.appendChild(el('p', 'tip', 'Nada encontrado.')); else if (f.length > 80) list.appendChild(el('p', 'tip', 'Mostrando 80 de ' + f.length + '. Use a busca.')); };
      $('input', q).addEventListener('input', draw); if (its.length > 6) box.appendChild(q); box.appendChild(list); draw();
    }
    box.appendChild(el('p', 'fine', 'Adicione só o que vem de quem você confia: isso passa a orientar a IA.'));
    openSheet({ title: one ? one.name : 'Escolha o que adicionar', node: box, actions: [{ label: 'Adicionar', kind: 'primary', keep: true, onClick: () => packGo([...sel], '') }] }); act1(); packOn = false;
  }
  function packGo(keys, mode) { packWait('Adicionando'); N.post({ a: 'packInstall', keys, mode }); }
  function askPack(d) { packOn = false; openSheet({ title: 'Este plugin faz mais', html: '<p><b>' + esc(d.ask.join(', ')) + '</b> traz ' + esc(d.parts.join(' e ')) + '. Isso pode mexer nos seus arquivos ou na internet sem a IA pedir.</p><p style="margin-top:10px">Se não conhece quem fez, adicione só as instruções.</p>', actions: [{ label: 'Só as instruções', kind: 'primary', keep: true, onClick: () => packGo(d.keys, 'safe') }, { label: 'Adicionar tudo', keep: true, onClick: () => packGo(d.keys, 'all') }] }); }

  function aboutSheet() {
    openSheet({ title: 'Sobre o app', html: '<p><b>' + esc(NOME) + '</b> é um projeto autoral e independente de <b>' + esc(APP.autor || 'sasafada') + '</b>.</p><p style="margin-top:10px">O robô, o visual, as telas e o estúdio de vídeo com seus personagens foram criados para este app.</p><p class="fine">© 2026 ' + esc(APP.autor || 'sasafada') + '. Motor de conexão com as IAs: <span class="lnk" data-href="https://github.com/Alishahryar1/free-claude-code">Free Claude Code</span>, © 2026 Ali Khokhar, modificado, sob <span class="lnk" data-href="https://www.gnu.org/licenses/agpl-3.0.html">AGPL-3.0</span>, sem garantia. <span class="lnk" data-href="https://github.com/sasafada/sasa-ai">Licença e mudanças nesse motor</span>.</p>', actions: [{ label: 'Fechar' }] });
  }

  /* ---------- Atualização: compara com o último Release publicado no GitHub ---------- */
  let upd = null, updAsked = false, updLoud = false;
  function checkUpdate(loud) { if (!APP.repo || (updAsked && !loud)) return; updAsked = true; updLoud = !!loud; N.post({ a: 'update', repo: APP.repo }); }
  function drawUpdate() { const on = !!(upd && upd.version); $('#upd').hidden = !on; if (on) { $('#upd span').textContent = 'Versão ' + upd.version + ' disponível'; $('#upd-s').textContent = 'Versão ' + upd.version + ' disponível'; } }
  function updateSheet() {
    if (!upd || !upd.version) { toast('Procurando…'); checkUpdate(true); return; }
    openSheet({ title: 'Versão ' + upd.version, html: (upd.notes ? '<p style="white-space:pre-line">' + esc(upd.notes) + '</p>' : '<p>Há uma versão nova do app.</p>') + '<p class="fine">Baixe e instale por cima. Suas conversas e chaves continuam aqui: não desinstale a versão atual.</p>', actions: [{ label: 'Baixar', kind: 'primary', icon: 'down2', onClick: () => N.post({ a: 'open', url: upd.url }) }, { label: 'Agora não' }] });
  }
  $$('[data-nome]').forEach(e => { e.textContent = NOME; }); document.title = NOME;
  $('#doar').hidden = !APP.pixChave; $('#insta').hidden = $('#insta-menu').hidden = !APP.instagram; $('#insta small').textContent = '@' + APP.instagram;
  $('#sw-mascot').addEventListener('change', e => { S.mascot = e.target.checked; N.post({ a: 'setting', key: 'mascot', value: S.mascot }); renderChrome(); });
  $('#mode-chip').addEventListener('click', () => modelSheet());
  $('#chat-folder').addEventListener('click', () => { if (!S.conv.folder || S.conv.folder.kind === 'none') askFolder(); else go('projects'); });

  /* ---------- Ações dos botões data-act ---------- */
  function act(a) {
    switch (a) {
      case 'newChat': N.post({ a: 'newConv' }); go('chat'); break;
      case 'projects': go('projects'); break;
      case 'chat': case 'convs': case 'settings': go(a); break;
      case 'admin': N.post({ a: 'admin' }); break;
      case 'login': N.post({ a: 'admin', focus: 'oauth' }); toast('Em "Provedores", escolha o provedor e toque em Conectar.'); break;
      case 'restartServer': N.post({ a: 'restartServer' }); toast('Reiniciando o assistente…'); break;
      case 'serverLog': N.post({ a: 'serverLog' }); break;
      case 'report': N.post({ a: 'report' }); break;
      case 'profile': promptSheet('Seu nome', S.user.name, 'Salvar', v => N.post({ a: 'profile', name: v.trim() })); break;
      case 'notices': showNotices(); break;
      case 'help': go('help'); break;
      case 'about': aboutSheet(); break;
      case 'skills': go('skills'); break;
      case 'conns': go('conns'); break;
      case 'update': updateSheet(); break;
      case 'addPack': go('skills'); addSheet(); break;
      case 'donate': go('donate'); break;
      case 'voice': voiceSheet(); break; case 'instagram': N.post({ a: 'open', url: 'https://www.instagram.com/' + APP.instagram }); break; case 'github': Studio.account(); break;
      case 'providers': connectSheet(); break;
      case 'modelChat': modelSheet('chat'); break; case 'modelCode': modelSheet('code'); break; case 'modelGame': modelSheet('game'); break; case 'modelVideo': modelSheet('video'); break;
      case 'panel': N.post({ a: 'admin' }); break;
      case 'exit': confirmSheet('Sair do aplicativo?', 'Isso encerrará completamente o aplicativo, incluindo o servidor local e processos em segundo plano.', 'Sair', () => N.post({ a: 'exit' })); break;
    }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-act]');
    if (!b) return;
    if (sidebar.contains(b)) closeSidebar();
    act(b.dataset.act);
  });
  $('#bell').addEventListener('click', () => { closeSidebar(); showNotices(); });
  function showNotices() {
    const list = S.notices.slice().reverse();
    const html = list.length ? list.map(n => '<div class="nitem"><b>' + esc(n.text) + '</b><span>' + esc(ago(n.ts)) + '</span></div>').join('') : '<p>Nenhuma notificação por aqui.</p>';
    openSheet({ title: 'Notificações', html, actions: [list.length ? { label: 'Limpar', onClick: () => N.post({ a: 'clearNotices' }) } : null, { label: 'Fechar' }].filter(Boolean) });
    N.post({ a: 'readNotices' });
  }
  $('#chat-menu').addEventListener('click', () => openSheet({
    title: S.conv.name, actions: [
      { label: 'Renomear', icon: 'edit', onClick: () => promptSheet('Renomear conversa', S.conv.name, 'Salvar', v => v.trim() && N.post({ a: 'renameConv', id: S.conv.id, name: v.trim() })) },
      { label: 'Levar para outra aba', icon: 'share', keep: true, onClick: moveSheet },
      { label: 'Trazer outra conversa', icon: 'msgs', keep: true, onClick: bringSheet },
      { label: 'Projetos e arquivos', icon: 'folder', onClick: () => go('projects') },
      { label: 'Sincronizar agora', icon: 'refresh', onClick: () => N.post({ a: 'syncNow' }) },
      { label: 'Excluir conversa', kind: 'danger', icon: 'trash', onClick: () => confirmSheet('Excluir conversa?', (S.conv.folder || {}).kind === 'saf' ? 'O histórico será apagado. Os arquivos da pasta do celular continuam lá.' : 'O histórico e tudo o que foi criado nesta conversa serão apagados.', 'Excluir', () => N.post({ a: 'deleteConv', id: S.conv.id })) },
      { label: 'Fechar' }]
  }));

  /* ---------- Sidebar ---------- */
  const sidebar = $('#sidebar');
  const sidebarOverlay = $('#sidebar-overlay');
  let sidebarOpen = false;
  function toggleSidebar() {
    sidebarOpen = !sidebarOpen;
    sidebar.classList.toggle('open', sidebarOpen);
    sidebarOverlay.classList.toggle('open', sidebarOpen);
    document.body.style.overflow = sidebarOpen ? 'hidden' : '';
  }
  function closeSidebar() {
    sidebarOpen = false;
    sidebar.classList.remove('open');
    sidebarOverlay.classList.remove('open');
    document.body.style.overflow = '';
  }
  $('#sidebar-toggle').addEventListener('click', toggleSidebar);
  sidebarOverlay.addEventListener('click', closeSidebar);

  /* ---------- Navegação ---------- */
  function go(name) {
    view = name;
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'v-' + name));
    if (name === 'chat') { renderChatHeader(); renderMsgs(true); wake(); if (!msgs.length) home.set('happy', 1500).act('wave'); }
    if (name === 'convs') renderConvs();
    if (name === 'projects') { renderProject(); lsDir(fs.path); }
    if (name === 'settings') renderSettings();
    if (name === 'help') renderHelp();
    if (name === 'donate') renderDonate();
    if (name === 'skills') { renderSkills(); N.post({ a: 'skills' }); }
    if (name === 'conns') { Conn.render(); N.post({ a: 'conns' }); }
    closeSidebar();
    const v = $('#v-' + name + ' .scroll'); if (v && name !== 'chat') v.scrollTop = 0;
  }

  /* ---------- API chamada pelo Android ---------- */
  window.FCC = {
    state(p) {
      const prevFolder = (S.conv.folder || {}).kind, prevId = S.conv.id;
      const keep = S.botpos; Object.assign(S, p);
      if (typeof p.botpos === 'string') { if (botPlaced) S.botpos = keep; else { try { S.botpos = JSON.parse(p.botpos) || {}; } catch (e) { S.botpos = {}; } botPlaced = true; const ok = q => q && q.x >= 0 && q.y >= 0 && q.x <= 1 && q.y <= 1; if (ok(S.botpos.home)) home.place(S.botpos.home); if (ok(S.botpos.mate)) mate.place(S.botpos.mate); } }
      renderChrome();
      if (S.conv.id && S.conv.id !== prevId) { askedFolder[S.conv.id] = askedFolder[S.conv.id] || false; }
      if (S.conv.id && kindOf() === 'code' && (S.conv.folder || {}).kind === 'none' && !askedFolder[S.conv.id] && !S.busy && !Tour.isOn() && $('#start').hidden && !$('#sheet-backdrop').classList.contains('on')) {
        askedFolder[S.conv.id] = true; askFolder();
      }
      if (prevFolder !== (S.conv.folder || {}).kind && view === 'projects') lsDir(fs.path);
    },
    messages(convId, arr) { if (convId !== S.conv.id) return; msgs = arr || []; renderMsgs(true); if (waitOpen) { const w = waitOpen; waitOpen = null; if (w.id === convId) w.f(); } if (waitConv && !msgs.length) { const f = waitConv; waitConv = null; f(); } },
    msg(convId, m) {
      if (convId !== S.conv.id) return;
      const i = msgs.findIndex(x => x.id === m.id);
      const live = i >= 0 && msgs[i].streaming;
      if (i < 0) msgs.push(m); else msgs[i] = m;
      if (live && !m.streaming) { window.Video.auto(convId, m); (m.blocks || []).filter(b => b.kind === 'app').forEach(b => { checks[convId + b.detail] = { run: true }; N.post({ a: 'appTest', conv: convId, path: b.detail }); }); }
      updateMsgDom(m);
    },
    toast,
    needFolder() {
      if (draft) { $('#input').value = draft.text; autosize(); pending = draft.files || []; renderPending(); }
      askFolder();
    },
    attached(files) {
      (files || []).forEach(f => pending.push(f)); renderPending(); const p = (files || []).find(f => f.pack); if (!p) return; const conv = S.conv.id;
      openSheet({ title: 'Adicionar ao app?', html: '<p><b>' + esc(p.name) + '</b> parece ser uma habilidade ou um plugin.</p>', actions: [{ label: 'Adicionar ao app', kind: 'primary', icon: 'puzzle', keep: true, onClick: () => { pending = pending.filter(x => x !== p); renderPending(); packWait(); N.post({ a: 'packPath', conv, path: p.path }); } }, { label: 'Só anexar na conversa' }] });
    },
    ls(path, data) { if (path !== fs.path) return; fs.loading = false; fs.error = data.error || ''; fs.entries = data.entries || []; renderFs(); },
    cat(path, data) {
      const name = path.split('/').pop();
      if (data.error) { toast(data.error); return; }
      const pre = el('pre'); pre.textContent = data.text + (data.truncated ? '\n\n… (arquivo cortado)' : '');
      openSheet({ title: name, node: pre, actions: [{ label: 'Copiar conteúdo', icon: 'copy', keep: true, onClick: () => { N.post({ a: 'copy', text: data.text }); toast('Copiado'); } }, { label: 'Fechar' }] });
    },
    models(d) { catBusy = false; if (d.error) catErr = d.error; else { cat = d; catErr = ''; if (d.default) S.model = d.default; } if (drawModels) drawModels(); renderChrome(); },
    games(l) { Studio.games(l); }, apkInfo(d) { Studio.apkInfo(d); }, apkDone(d) { Studio.apkDone(d); }, apkInstalled() { toast('Instalado. O ícone já está no celular.'); closeSheet(); },
    conns(d) { const had = Conn.has('elevenlabs'); Conn.set(d); if (had !== Conn.has('elevenlabs')) { Conn.forget(); vozTxt(); } }, connDone(d) { Conn.done(d); }, elevenVoices(d) { Conn.gotVoices(d); },
    ghInfo(d) { Studio.ghInfo(d); }, ghConnected(d) { Studio.ghConnected(d); }, ghStep(d) { Studio.ghStep(d); }, ghDone(d) { Studio.ghDone(d); },
    heard(t, final) { Ditado.heard(t, final); }, heardEnd(err) { Ditado.ended(err); },
    adminClosed() { askModels(false); },
    keySaved(name, err) { if (err) { toast(err); const b = $('#sheet-actions .btn'); if (b && $('#k-input')) { b.disabled = false; b.textContent = 'Salvar chave'; } } else { toast(name + ' conectado'); catBusy = true; modelSheet(sheetKind); } },
    skills(list) { skills = list; if (view === 'skills') renderSkills(); },
skillDone(d) { if (d.error) toast(d.error); else { closeSheet(); toast('Habilidade salva'); } },
    packLoading() { packWait(); },
    update(d) { const loud = updLoud; updLoud = false; if (d.error) { if (loud) toast(d.error); return; } upd = d.version ? d : null; drawUpdate(); if (loud) { if (upd) updateSheet(); else toast('Você já está na versão mais nova.'); } },
    pack(d) { if (!packOn || !$('#sheet-backdrop').classList.contains('on')) { packOn = false; return; } if (d.error) { packOn = false; closeSheet(); toast(d.error); } else packSheet(d); },
    packDone(d) { if (d.ask) return askPack(d); packOn = false; closeSheet(); if (d.error) { toast(d.error); return; } toast(d.done.length > 1 ? d.done.length + ' itens adicionados' : '“' + d.done[0] + '” pronto para usar'); mate.set('joy', 1400); },
    /* errs: lista de problemas (vazia = tudo certo) ou null = não deu para testar */
    appTested(conv, path, errs, auto) {
      checks[conv + path] = errs ? { errs } : {}; if (conv !== S.conv.id) return; redrawApp(path);
      if (!auto || !errs || !errs.length || S.gen.running) return; if (fixes >= 2) return; fixes++; toast('Achei um problema no teste. Corrigindo…'); fixApp(path, errs, true);
    },
    shareApp(conv, path) { toast('Preparando o arquivo…'); N.post({ a: 'appShare', conv, path }); },
    tts(id, b64) { if (id === 'teste') playTest(b64); else window.Video.tts(id, b64); },
    aiTts(id, d) { if (id !== 'teste') { window.Video.aiTts(id, d); return; } if (d.error) { vozTest = null; toast(d.error); } else playTest(d.data); },
    voice(d) { voz = d; vozTxt(); const f = vozCb; vozCb = null; if (f) f(d); },
    rec(d) { window.Video.rec(d); },
    stat(conv, path, size, x) { window.Video.stat(conv, path, size, x); },
    videoSaved(conv, path, err) { window.Video.saved(conv, path, err); if (view === 'projects') lsDir(fs.path); },
    report(text) { const pre = el('pre'); pre.textContent = text; openSheet({ title: 'Relatório da sincronização', node: pre, actions: [{ label: 'Fechar' }] }); },
    log(title, text) { const pre = el('pre'); pre.textContent = text; openSheet({ title, node: pre, actions: [{ label: 'Fechar' }] }); },
    back() {
      if (Tour.isOn()) return !!Tour.back();
      if ($('#sheet-backdrop').classList.contains('on')) { closeSheet(); return true; }
      if (S.busy) return true;
      if (sidebarOpen) { closeSidebar(); return true; }
      if (view === 'donate') { go('settings'); return true; }
      if (view !== 'chat') { go('chat'); return true; }
      return false;
    },
    go(name) { go(name); },
  };

  /* ---------- Inicialização ---------- */
  go('chat');
  renderPending();
  autosize();
  N.post({ a: 'ready' });
})();