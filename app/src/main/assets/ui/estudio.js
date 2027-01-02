/* Aba Jogos, criação de APK e envio ao GitHub. O app.js passa as ferramentas dele em H. */
window.Estudio = function (H) {
  'use strict';
  const { $, $$, el, ic, esc, N, openSheet, closeSheet, toast, copy } = H;
  const btn = (t, cls, icon, fn) => { const b = el('button', 'btn ' + (cls || ''), (icon ? ic(icon) : '') + esc(t)); b.type = 'button'; b.addEventListener('click', fn); return b; };

  /* ---------- aba Jogos ---------- */
  const BASES = [
    ['plataforma', 'Plataforma', 'de plataforma', 'Ex.: um gato pula barracas da feira, pega peixes e foge dos cachorros'], ['corredor', 'Corrida infinita', 'de corrida infinita', 'Ex.: uma capivara foge da chuva pelo calçadão'], ['voo', 'Voo', 'de voo com um toque', 'Ex.: uma arara passa entre prédios'],
    ['nave', 'Nave', 'de nave com ondas de inimigos e chefes', 'Ex.: uma pizza espacial contra legumes invasores'], ['aventura', 'Aventura', 'de aventura com salas, chave e chefe', 'Ex.: um mago perdido em ruínas cheias de aranhas'], ['defesa', 'Defesa', 'de defesa de torres', 'Ex.: galinhas protegem o milho das raposas'],
    ['corrida', 'Trânsito', 'de trânsito visto de cima', 'Ex.: um táxi atrasado em São Paulo'], ['cobra', 'Cobrinha', 'da cobrinha', 'Ex.: uma centopeia comendo doces'], ['blocos', 'Quebra-blocos', 'de quebrar blocos', 'Ex.: quebrar gelo no polo sul'],
    ['combina', 'Combinar 3', 'de combinar 3 peças', 'Ex.: com frutas brasileiras'], ['quiz', 'Quiz', 'de perguntas', 'Ex.: 20 perguntas sobre futebol brasileiro'], ['memoria', 'Memória', 'da memória', 'Ex.: com animais da Amazônia'],
    ['palavras', 'Palavras', 'de adivinhar palavras pela dica', 'Ex.: comidas típicas do Nordeste'], ['velha', 'Jogo da velha', 'da velha contra o computador', 'Ex.: cachorros contra gatos'], ['lig4', 'Lig 4', 'de ligar 4 peças contra o computador', 'Ex.: queijo contra goiabada'],
    ['juntar', '2048', 'no estilo 2048', 'Ex.: juntar animais até chegar no leão'], ['toque', 'Acertar alvos', 'de acertar alvos', 'Ex.: pegar mosquitos sem tocar na abelha']
  ];
  let games = null;
  function renderHome() {
    const box = $('#games-home'), on = H.kind() === 'game'; box.hidden = !on; if (!on) return; box.textContent = '';
    if (games && games.length) {
      box.appendChild(el('h3', '', 'Meus jogos')); const l = el('div', 'g-mine');
      games.slice(0, 12).forEach(g => { const b = el('button', 'g-card', '<span class="g-ic">' + (g.emoji ? esc(g.emoji) : ic('game')) + '</span><b>' + esc(g.name) + '</b>'); b.type = 'button'; b.addEventListener('click', () => gameMenu(g)); l.appendChild(b); }); box.appendChild(l);
    }
    box.appendChild(H.trilha().cartao()); box.appendChild(el('h3', '', 'Comece por um modelo')); const grid = el('div', 'g-grid'), tile = (img, t, fn) => { const b = el('button', 'g-tile', img + '<b>' + esc(t) + '</b>'); b.type = 'button'; b.addEventListener('click', fn); grid.appendChild(b); };
    tile('<span class="g-new">' + ic('plus') + '</span>', 'Do zero', H.gameSheet);
    BASES.forEach(([id, t, x, ph]) => tile('<img src="jogos/' + id + '.webp" alt="" width="108" height="108" decoding="async">', t, () => baseSheet(id, t, x, ph))); box.appendChild(grid);
  }
  function baseSheet(id, t, x, ph) {
    const ask = id === 'quiz' ? 'Perguntas sobre o quê?' : id === 'palavras' ? 'Palavras sobre o quê?' : 'Qual é o tema?';
    H.makeSheet('Criar jogo', 'game', '<div class="g-top"><img src="jogos/' + id + '.webp" alt="" width="64" height="64"><b>' + esc(t) + '</b></div>' + H.fieldIdea(ask, ph) + H.segBox('Dificuldade', 'd'), { d: [['Normal', 'normal'], ['Fácil', 'fácil'], ['Difícil', 'difícil']] },
      (idea, g) => 'Crie um jogo ' + x + ', com dificuldade ' + g('d') + ', usando o modelo "' + id + '". Tema: ' + idea);
  }
  function gameMenu(g) {
    if (g.world) { H.trilha().trilha(g); return; }
    openSheet({ title: g.name, actions: [
      { label: 'Jogar', kind: 'primary', icon: 'play', onClick: () => N.post({ a: 'appOpen', conv: g.conv, path: g.path }) },
      { label: 'Continuar criando', icon: 'edit', onClick: () => { N.post({ a: 'openConv', id: g.conv }); H.go('chat'); } },
      { label: 'Criar APK', icon: 'down2', keep: true, onClick: () => apk(g.conv, g.path) },
      { label: 'Publicar', icon: 'globe', keep: true, onClick: () => publish(g.conv, g.path, g.name, true) },
      { label: 'Compartilhar', icon: 'share', onClick: () => { toast('Preparando o arquivo…'); N.post({ a: 'appShare', conv: g.conv, path: g.path }); } }] });
  }

  /* ---------- APK ---------- */
  const COLORS = ['#7c5cf5', '#ff5d8f', '#ff8a3d', '#ffc531', '#33b56b', '#2a9df4', '#23283f', '#e5484d'], EMOJI = ['🎮', '🚀', '🐱', '🦊', '👾', '⚽', '🏎️', '🧩', '🍕', '⭐'];
  const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');
  function paint(size, o) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    if (o.back) { const q = g.createLinearGradient(0, 0, size, size); q.addColorStop(0, shade(o.color, 1.14)); q.addColorStop(1, shade(o.color, .8)); g.fillStyle = q; if (o.round) { g.beginPath(); g.roundRect(0, 0, size, size, size * .22); g.fill(); } else g.fillRect(0, 0, size, size); }
    if (o.emoji) {
      /* mede o desenho de verdade, porque cada celular centraliza emoji de um jeito */
      const t = document.createElement('canvas'); t.width = t.height = 320; const h = t.getContext('2d', { willReadFrequently: true }); h.font = '200px sans-serif'; h.textAlign = 'center'; h.textBaseline = 'middle'; h.fillStyle = '#fff'; h.fillText(o.emoji, 160, 160);
      const d = h.getImageData(0, 0, 320, 320).data; let a = 320, b = 320, x = -1, y = -1; for (let i = 3; i < d.length; i += 4) if (d[i] > 24) { const px = (i >> 2) % 320, py = (i >> 2) / 320 | 0; if (px < a) a = px; if (px > x) x = px; if (py < b) b = py; if (py > y) y = py; }
      if (x >= 0) { const w = x - a + 1, l = y - b + 1, k = size * o.fill / Math.max(w, l); g.drawImage(t, a, b, w, l, (size - w * k) / 2, (size - l * k) / 2, w * k, l * k); }
    }
    return c;
  }
  let job = null;
  function apk(conv, path) { N.post({ a: 'apkInfo', conv, path }); }
  function apkInfo(d) {
    const st = { emoji: d.emoji || (d.game ? '🎮' : '🌐'), color: d.color || COLORS[0], side: d.landscape ? 1 : d.game ? 0 : 2 }, SIDE = [['Em pé', 'pe'], ['Deitada', 'deitada'], ['Livre', 'livre']];
    const box = el('div', 'apk', '<div class="apk-top"><span class="apk-ic"></span><div class="rt"><label class="fl" for="apk-n">Nome do aplicativo</label><input id="apk-n" class="field" maxlength="30" autocomplete="off"></div></div><label class="fl">Ícone</label><div class="apk-e"></div><div class="apk-c"></div><label class="fl">Tela</label><div class="seg"></div>');
    const draw = () => { const s = $('.apk-ic', box); s.textContent = ''; s.appendChild(paint(192, { back: 1, round: 1, color: st.color, emoji: st.emoji, fill: .64 })); $$('.apk-e button', box).forEach(b => b.classList.toggle('on', b.textContent === st.emoji)); $$('.apk-c button', box).forEach(b => b.classList.toggle('on', b.dataset.c === st.color)); };
    $('#apk-n', box).value = d.name || ''; const E = $('.apk-e', box);
    [...new Set([d.emoji || (d.game ? '🎮' : '🌐')].concat(EMOJI))].slice(0, 9).forEach(x => { const b = el('button', '', esc(x)); b.type = 'button'; b.addEventListener('click', () => { st.emoji = x; own.value = ''; draw(); }); E.appendChild(b); });
    const own = el('input', 'field'); own.placeholder = 'Outro'; own.setAttribute('aria-label', 'Outro emoji'); own.addEventListener('input', () => { const p = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter().segment(own.value.trim())].map(s => s.segment) : [...own.value.trim()]; if (p.length) { st.emoji = p[p.length - 1]; own.value = st.emoji; draw(); } }); E.appendChild(own);
    COLORS.forEach((c, i) => { const b = el('button'); b.type = 'button'; b.dataset.c = c; b.style.background = c; b.setAttribute('aria-label', 'Cor ' + (i + 1)); b.addEventListener('click', () => { st.color = c; draw(); }); $('.apk-c', box).appendChild(b); });
    const seg = $('.seg', box); SIDE.forEach((x, i) => { const b = el('button', i === st.side ? 'on' : '', x[0]); b.type = 'button'; b.addEventListener('click', () => { st.side = i; $$('button', seg).forEach((q, k) => q.classList.toggle('on', k === i)); }); seg.appendChild(b); });
    openSheet({ title: d.code ? 'Atualizar APK' : 'Criar APK', node: box, actions: [{ label: d.code ? 'Criar versão 1.' + (d.code + 1) : 'Criar APK', kind: 'primary', icon: 'down2', keep: true, onClick: () => {
      const name = $('#apk-n').value.trim(); if (!name) { toast('Dê um nome ao aplicativo.'); $('#apk-n').focus(); return; }
      const b = $('#sheet-actions .btn'); b.disabled = true; b.innerHTML = '<i class="spin"></i> Criando…';
      const o = { color: st.color, emoji: st.emoji }, png = c => c.toDataURL('image/png'), leg = paint(192, { ...o, back: 1, round: 1, fill: .64 }); job = { icon: png(leg), conv: d.conv, path: d.path, label: b };
      N.post({ a: 'apkMake', conv: d.conv, path: d.path, name, emoji: st.emoji, color: st.color, side: SIDE[st.side][1], legacy: job.icon, back: png(paint(432, { color: st.color, back: 1 })), front: png(paint(432, { ...o, fill: .42 })) });
    } }] }); draw();
  }
  function apkDone(r) {
    if (r.error) { toast(r.error); if (job && job.label.isConnected) { job.label.disabled = false; job.label.textContent = 'Tentar de novo'; } return; }
    const box = el('div', 'apk', '<div class="apk-top"><img class="apk-ic" alt=""><div class="rt"><b></b><small>Versão ' + esc(r.version) + ', ' + H.size(r.size) + '</small></div></div><p class="lead">Na primeira vez, o Android pede para permitir instalações pelo Sasa AI. O Google também pode avisar que não conhece o aplicativo, porque foi você que criou.</p>');
    $('img', box).src = job ? job.icon : ''; $('b', box).textContent = r.name; if (!job) $('img', box).remove();
    openSheet({ title: 'APK pronto', node: box, actions: [{ label: 'Instalar neste celular', kind: 'primary', icon: 'down2', keep: true, onClick: () => N.post({ a: 'apkInstall' }) }, { label: 'Enviar para alguém', icon: 'share', keep: true, onClick: () => { toast('Salvando em Downloads…'); N.post({ a: 'apkShare' }); } }] });
  }

  /* ---------- GitHub ---------- */
  let gh = null, last = null;
  const url = u => N.post({ a: 'open', url: u });
  function publish(conv, path, name, link) { N.post({ a: 'ghInfo', conv, path: path || '', name: name || '', link: !!link }); }
  function connect(then) {
    gh = { then }; const box = el('div', '', '<ol class="passos"><li>Toque em <b>Criar chave</b>. O GitHub abre com a permissão certa já marcada.</li><li>Lá, desça a página, toque em <b>Generate token</b> e copie a chave.</li><li>Volte e cole aqui.</li></ol><input id="gh-k" class="field" type="password" placeholder="Cole a chave aqui" autocomplete="off"><p class="lead">A chave fica guardada só neste celular. Ela dá acesso aos seus repositórios, então não mande para ninguém.</p>');
    openSheet({ title: 'Conectar ao GitHub', node: box, actions: [{ label: 'Conectar', kind: 'primary', keep: true, onClick: () => { const v = $('#gh-k').value.trim(); if (!v) { toast('Cole a chave primeiro.'); return; } const b = $('#sheet-actions .btn'); b.disabled = true; b.textContent = 'Conferindo…'; N.raw({ a: 'ghToken', token: v }); } },
      { label: 'Criar chave no GitHub', icon: 'plug', keep: true, onClick: () => url('https://github.com/settings/tokens/new?description=Sasa%20AI&scopes=repo') }, { label: 'Ainda não tenho conta', keep: true, onClick: () => url('https://github.com/signup') }] });
  }
  function ghConnected(r) {
    if (r.error) { toast(r.error); const b = $('#sheet-actions .btn'); if (b && $('#gh-k')) { b.disabled = false; b.textContent = 'Conectar'; } return; }
    toast('GitHub conectado: ' + r.user); const t = gh && gh.then; closeSheet(); if (t) setTimeout(t, 60);
  }
  function account() { const u = H.S().github; if (!u) { connect(); return; } openSheet({ title: 'GitHub', html: '<p>Conectado como <b>' + esc(u) + '</b>.</p>', actions: [{ label: 'Abrir meu GitHub', icon: 'globe', onClick: () => url('https://github.com/' + encodeURIComponent(u)) }, { label: 'Desconectar', kind: 'danger', onClick: () => { N.post({ a: 'ghOut' }); toast('GitHub desconectado'); } }] }); }
  function ghInfo(d) {
    if (!d.user) { connect(() => publish(d.conv, d.path, d.name, d.link)); return; }
    const known = d.repo ? d.repo.split('/').pop() : '', box = el('div', '', '<label class="fl" for="gh-n">Nome do projeto no GitHub</label><input id="gh-n" class="field" maxlength="60" autocomplete="off" autocapitalize="none" spellcheck="false"><div class="opts">' + (d.html ? '<label class="row"><span class="rt"><b>Publicar na internet</b><small>Cria um link que qualquer pessoa abre</small></span><input id="gh-p" class="sw" type="checkbox"></label>' : '') + '<label class="row"><span class="rt"><b>Projeto privado</b><small id="gh-vt"></small></span><input id="gh-v" class="sw" type="checkbox"></label></div>');
    openSheet({ title: d.link ? 'Publicar' : known ? 'Atualizar no GitHub' : 'Enviar para o GitHub', node: box, actions: [{ label: 'Enviar', kind: 'primary', icon: 'send', keep: true, onClick: () => {
      const name = $('#gh-n').value.trim(); if (!name) { toast('Dê um nome ao projeto.'); return; } const p = $('#gh-p');
      last = { a: 'ghSend', conv: d.conv, path: d.path, name, private: $('#gh-v').checked, publish: !!(p && p.checked) }; fire();
    } }, d.page ? { label: 'Abrir o link publicado', icon: 'globe', keep: true, onClick: () => url(d.page) } : null].filter(Boolean) });
    const p = $('#gh-p'), v = $('#gh-v'), tell = () => { const on = !!(p && p.checked); if (on) v.checked = false; v.disabled = on || !!known; $('#gh-vt').textContent = on ? 'Para publicar, o código precisa ser público' : known ? 'Para mudar, use as configurações do GitHub' : v.checked ? 'Só você vê' : 'Qualquer pessoa pode ver o código'; };
    $('#gh-n').value = known || d.name || ''; v.checked = d.private !== false; if (p) { p.checked = !!d.page || !!d.link; p.addEventListener('change', () => { if (!p.checked && !known) v.checked = true; tell(); }); } v.addEventListener('change', tell); tell();
  }
  function fire() { const b = $('#sheet-actions .btn'); if (b) { b.disabled = true; b.innerHTML = '<i class="spin"></i> <span>Enviando…</span>'; } N.post(last); }
  function ghStep(r) { const s = $('#sheet-actions .btn span'); if (s) s.textContent = r.text; }
  function ghDone(r) {
    const again = () => { const b = $('#sheet-actions .btn'); if (b) { b.disabled = false; b.textContent = 'Tentar de novo'; } };
    if (r.error) { toast(r.error); if (r.login) connect(() => publish(last.conv, last.path, last.name)); else again(); return; }
    if (r.risk) { openSheet({ title: 'Parece ter uma chave aqui', html: '<p>Achei algo com cara de senha ou chave de acesso em:</p><p><b>' + r.risk.map(esc).join('<br>') + '</b></p><p>Quem conseguir ver o projeto também vai ver isso. O mais seguro é pedir à IA para tirar antes de enviar.</p>', actions: [{ label: 'Não enviar', kind: 'primary' }, { label: 'Enviar mesmo assim', kind: 'danger', keep: true, onClick: () => { last = { ...last, force: true }; const b = $$('#sheet-actions .btn'); b[1].remove(); fire(); } }] }); return; }
    const box = el('div', '', '<p>' + (r.sent ? r.sent + (r.sent === 1 ? ' arquivo enviado' : ' arquivos enviados') : 'Já estava tudo atualizado') + ' em <b>' + esc(r.repo) + '</b>.</p>' + (r.page ? '<p class="gh-l">' + esc(r.page) + '</p><p class="lead">Na primeira vez, o link leva um ou dois minutos para funcionar.</p>' : '') + (r.pageError ? '<p>Os arquivos foram, mas o link não saiu: ' + esc(r.pageError) + '</p>' : ''));
    openSheet({ title: r.page ? 'Publicado' : 'Enviado', node: box, actions: [r.page ? { label: 'Copiar link', kind: 'primary', icon: 'copy', keep: true, onClick: () => copy(r.page) } : null, r.page ? { label: 'Abrir', icon: 'globe', keep: true, onClick: () => url(r.page) } : null, { label: 'Ver no GitHub', icon: 'code', keep: true, onClick: () => url(r.url) }].filter(Boolean) });
  }

  /* pedidos simples sobre algo que já existe não precisam da IA */
  function shortcut(text) {
    if (text.length > 110 || /\b(um|uma|outro|outra|novo|nova)\s+(jogo|joguinho|game|site|app|aplicativo|p[aá]gina)\b/i.test(text)) return false; const b = H.lastApp(), c = H.S().conv.id;
    if (b && /\bapk\b|\baplicativo (android|instal)/i.test(text) && /\b(cri[ae]|ger[ae]|fa[zç]|fazer|transform|convert|vir[ae]|exporta|baixa|quero|manda|instala)/i.test(text)) { apk(c, b.detail); return true; }
    if (/\bgit ?hub\b/i.test(text) && /\b(envi[ae]|mand[ae]|sob[ea]|sub[ai]|coloc|p[oõ]e|bota|publi|salv|atualiz)/i.test(text) && H.kind() !== 'chat') { publish(c, b ? b.detail : '', b ? b.name : ''); return true; }
    if (b && /\b(publi(ca|que|car)|coloca|bota|p[oõ]e)\b.{0,24}\b(na internet|no ar|online)\b|^publi(ca|que|car)( (o|esse|este) (jogo|site))?[.!]?$/i.test(text)) { publish(c, b.detail, b.name, true); return true; }
    return false;
  }
  return { renderHome, load: () => N.post({ a: 'games' }), games(l) { games = l; H.trilha().jogos(l); if (H.home()) renderHome(); }, apk, apkInfo, apkDone, publish, ghInfo, ghConnected, ghStep, ghDone, account, connect, shortcut, bases: BASES.map(b => b[0]) };
};
