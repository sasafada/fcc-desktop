/* Introdução do app: boas-vindas, termos, abas, como funciona, permissões e IA. O app.js passa as ferramentas dele em H. */
window.Tour = function (H) {
  'use strict';
  const { $, el, ic, esc, N } = H, T = window.TERMOS, box = $('#tour'); let on = false, only = false, step = 0, bot = null, name = '', known = null, err = '';
  const btn = (t, cls, fn) => { const b = el('button', 'btn ' + (cls || ''), esc(t)); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const row = (i, t, d) => '<div class="t-row"><span class="t-ic">' + ic(i) + '</span><span class="rt"><b>' + t + '</b><small>' + d + '</small></span></div>';
  const full = () => T.texto.map(([t, x]) => '<h4>' + esc(t) + '</h4><p>' + esc(x) + '</p>').join('') + '<p class="fine">Licenças: <span class="lnk" data-href="https://github.com/Alishahryar1/free-claude-code">Free Claude Code</span>, <span class="lnk" data-href="https://www.gnu.org/licenses/agpl-3.0.html">AGPL-3.0</span>, <span class="lnk" data-href="https://github.com/sasafada/sasa-ai">mudanças</span>.</p><p class="fine">Versão ' + T.v + ', de ' + esc(T.data) + '.</p>';

  const STEPS = [
    { title: () => 'Bem-vindo ao ' + H.nome, body(b) {
      b.innerHTML = '<p class="t-lead">Aqui você cria sites, jogos e vídeos conversando. Vamos deixar tudo pronto em poucos passos.</p><label class="fl" for="t-n">Como quer ser chamado?</label><input id="t-n" class="field" maxlength="40" autocomplete="off" placeholder="Opcional">';
      const i = $('#t-n', b); i.value = name; i.addEventListener('input', () => { name = i.value; }); i.addEventListener('keydown', e => { if (e.key === 'Enter') { i.blur(); next(); } });
    }, mood: 'wave', go: 'Começar' },
    { title: () => 'Antes de começar', terms: true, body(b) {
      b.innerHTML = '<ul class="t-sum">' + T.resumo.map(([t, d]) => '<li><b>' + esc(t) + '.</b> ' + esc(d) + '</li>').join('') + '</ul><details class="t-full"><summary>Ler os termos completos</summary>' + full() + '</details>';
    }, go: 'Aceitar e continuar' },
    { title: () => 'Três abas', body(b) {
      b.innerHTML = row('msgs', 'Chat', 'Para conversar, tirar dúvidas, pesquisar e criar vídeos.') + row('code', 'Code', 'Para sites e outros projetos, na pasta que você escolher.') + row('game', 'Jogos', 'Tem modelos prontos e guarda tudo o que você criou.') + '<p class="t-note">Cada aba tem as próprias conversas. Você troca no topo da tela.</p>';
    } },
    { title: () => 'Do pedido ao resultado', body(b) {
      b.innerHTML = '<div class="t-imgs">' + ['plataforma', 'aventura', 'nave'].map(x => '<img src="jogos/' + x + '.webp" alt="">').join('') + '</div><ol class="t-how"><li><b>Peça com detalhes.</b> “Um jogo de gato que pula barracas da feira” funciona melhor que “um jogo”.</li><li><b>Espere o teste.</b> O app abre o que a IA criou e pede a correção se achar erro.</li><li><b>Peça mudanças.</b> “Deixe mais difícil”, “troque a cor para verde”.</li><li><b>Use onde quiser.</b> Toque em Criar APK para instalar, ou em Publicar para ganhar um link.</li></ol>';
    } },
    { title: () => 'Duas permissões', perms: true, body(b) {
      b.innerHTML = '<p class="t-lead">Criar algo pode levar alguns minutos. Com elas, você pode sair do app enquanto espera.</p>'; const P = H.S().perms || {};
      [['notif', 'bell', 'Avisar quando terminar', 'Mostra uma notificação quando a criação fica pronta.'], ['power', 'moon', 'Trabalhar com a tela apagada', 'Evita que o Android pare a IA no meio. Pode gastar mais bateria enquanto ela trabalha.']].forEach(([k, i, t, d]) => {
        const r = el('div', '', row(i, t, d)).firstChild, ok = !!P[k], q = ok ? el('span', 't-ok', ic('check') + 'Ativo') : btn('Permitir', '', () => N.post({ a: 'perm', k })); r.appendChild(q); b.appendChild(r);
      });
      b.appendChild(el('p', 't-note', 'O microfone, para falar em vez de digitar, e a instalação de APKs só são pedidos quando você usar.'));
    }, go: 'Continuar' },
    { title: () => H.linked() ? 'Tudo pronto' : 'Falta só a IA', body(b) {
      if (H.linked()) { b.innerHTML = '<p class="t-lead">Sua IA já está conectada. Escolha uma aba e peça a primeira criação. Para rever esta introdução, abra Ajuda no menu.</p>'; return; }
      const ready = H.S().server.state === 'READY';
      b.innerHTML = '<p class="t-lead">O app precisa de uma chave, que é como uma senha do serviço de IA. Alguns têm plano grátis, como NVIDIA, Google Gemini e OpenRouter, com limite de uso.</p><ol class="t-how"><li><b>Escolha o serviço</b> no app.</li><li><b>Crie a chave</b> no site dele e copie.</li><li><b>Cole no app</b> e escolha o modelo.</li></ol>' + (ready ? '' : '<p class="t-note">Assim que o app terminar de se preparar, a tela inicial mostra onde conectar.</p>');
    }, mood: 'happy', last: true }
  ];

  function draw() {
    const s = STEPS[step], main = $('#t-main'), act = $('#t-act'), ready = H.S().server.state === 'READY'; $('#t-title').textContent = s.title(); main.textContent = ''; act.textContent = ''; main.scrollTop = 0;
    const b = el('div', 't-body'); main.appendChild(b); s.body(b); box.dataset.step = step;
    $('#t-bot').hidden = step !== 0 && !s.last; if (bot) bot.set(s.mood === 'happy' ? 'happy' : 'idle'); if (bot && s.mood === 'wave') setTimeout(() => bot.act('wave'), 500);
    $('#t-back').style.visibility = step > 0 && !only ? 'visible' : 'hidden'; $('#t-skip').style.visibility = step > 1 && !s.last ? 'visible' : 'hidden';
    const d = $('#t-dots'); d.hidden = only; d.textContent = ''; d.setAttribute('aria-label', 'Passo ' + (step + 1) + ' de ' + STEPS.length); STEPS.forEach((_, i) => d.appendChild(el('i', i === step ? 'on' : '')));
    if (s.terms) {
      const ok = el('label', 't-acc', '<input type="checkbox" class="cbx"><span>Li e aceito os termos de uso</span>'), go = btn(s.go, 'primary', () => { N.post({ a: 'terms', v: T.v }); known = Object.assign({}, known, { terms: T.v }); if (only) close(); else next(); }), c = $('input', ok);
      go.disabled = true; c.addEventListener('change', () => { go.disabled = !c.checked; }); act.append(ok, go, btn('Não aceito', 'quiet', () => { act.textContent = ''; act.append(el('p', 't-note', 'Sem aceitar os termos não dá para usar o app.'), btn('Voltar aos termos', 'primary', draw), btn('Sair do app', 'quiet', () => N.post({ a: 'exit' }))); }));
    } else if (s.last && H.linked()) act.appendChild(btn('Começar a criar', 'primary', close));
    else if (s.last) { act.appendChild(btn(ready ? 'Conectar minha IA' : 'Concluir', 'primary', () => { close(); if (ready) H.connect(); })); if (ready) act.appendChild(btn('Agora não', 'quiet', close)); }
    else act.appendChild(btn(s.go || 'Continuar', 'primary', next));
    sync();
  }
  function next() { if (step === 0 && name.trim() !== (H.S().user.name || '')) N.post({ a: 'profile', name: name.trim() }); if (step < STEPS.length - 1) { step++; draw(); } }
  function back() { if (!on) return null; if (only || step === 0) return replay() ? (close(), true) : false; step--; draw(); return true; }
  const replay = () => !!(known && known.terms >= T.v && known.done);
  function open(at, just) { on = true; only = !!just; step = at; name = H.S().user.name || ''; box.hidden = false; if (!bot) { bot = window.Bot.create($('#t-bot')); } draw(); }
  function close() { on = false; box.hidden = true; if (!replay()) { known = Object.assign({}, known, { done: true }); N.post({ a: 'introDone' }); } H.after(); }
  /* barra de preparo: na primeira abertura, o app extrai os arquivos enquanto a pessoa lê */
  function sync() {
    const b = H.S().busy, p = $('#t-prep'); p.hidden = !b; if (!b) return; const pct = b.pct >= 0 ? Math.round(b.pct * 100) : null;
    $('span', p).textContent = b.error ? 'Não foi possível preparar o app' : 'Preparando o app' + (pct == null ? '…' : ', ' + pct + '%'); $('i', p).style.width = (pct || 0) + '%'; $('.t-bar', p).hidden = !!b.error; $('button', p).hidden = !b.error;
  }
  $('#t-back').addEventListener('click', back); $('#t-skip').addEventListener('click', () => { step = STEPS.length - 1; draw(); }); $('#t-prep button').addEventListener('click', () => N.post({ a: 'retryExtract' }));
  let seen = '';
  return {
    isOn: () => on, back,
    /* chamado a cada novo estado vindo do Android */
    state() {
      const S = H.S(); if (S.intro && !known) { known = S.intro; if (known.terms < T.v) open(known.done ? 1 : 0, known.done); else if (!known.done) open(2); }
      if (!on) return; const s = JSON.stringify([S.perms, S.server.state, H.linked()]); if (s !== seen) { seen = s; if (STEPS[step].perms || STEPS[step].last) draw(); } sync();
    },
    replay() { open(0); }, terms() { const t = el('div', 't-full', full()); H.openSheet({ title: 'Termos de uso', node: t }); }
  };
};
