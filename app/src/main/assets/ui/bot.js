/* Robô do FCC: humor (rosto), ações (movimento) e reação ao toque. Sem dependências. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const SVG = '<ellipse class="b-shadow" cx="60" cy="117" rx="22" ry="3.500"/><g class="b-jump"><g class="b-float">' +
    '<rect class="b-fill" x="43" y="78" width="34" height="29" rx="12"/><path class="b-badge" d="M53 93h9M53 99h5"/>' +
    '<rect class="b-fill b-hand l" x="27" y="82" width="11" height="20" rx="5.500"/><rect class="b-fill b-hand r" x="82" y="82" width="11" height="20" rx="5.500"/>' +
    '<g class="b-head"><path class="b-ant" d="M60 25V14"/><circle class="b-tip" cx="60" cy="11" r="5"/><rect class="b-fill" x="24" y="23" width="72" height="58" rx="24"/><rect class="b-visor" x="33" y="32" width="54" height="40" rx="17"/>' +
    '<g class="b-face"><g class="f open"><g class="b-blink"><rect x="45" y="43" width="8" height="15" rx="4"/><rect x="67" y="43" width="8" height="15" rx="4"/></g></g>' +
    '<g class="f happy"><path d="M43 53q6-9 12 0M65 53q6-9 12 0"/></g><g class="f sleep"><path d="M43 51q6 5 12 0M65 51q6 5 12 0"/></g>' +
    '<g class="f dizzy"><path d="m44 46 9 9M53 46l-9 9M67 46l9 9M76 46l-9 9"/></g><g class="f wink"><rect x="45" y="43" width="8" height="15" rx="4"/><path d="M65 53q6-9 12 0"/></g>' +
    '<g class="f love"><path class="hrt" d="M49 57c-9-6-6-13-1-11l1 1 1-1c5-2 8 5-1 11ZM71 57c-9-6-6-13-1-11l1 1 1-1c5-2 8 5-1 11Z"/></g>' +
    '<g class="m smile"><path d="M56 62q4 3.500 8 0"/></g><g class="m frown"><path d="M56 65q4-4 8 0"/></g><g class="m oh"><circle cx="60" cy="63.500" r="2.500"/></g></g></g></g></g><g class="b-fx"></g>';
  const FACE = { idle: ['open', 'smile'], happy: ['happy', 'smile'], sad: ['open', 'frown'], sleep: ['sleep', ''], dizzy: ['dizzy', 'oh'], wink: ['wink', 'smile'], love: ['love', 'smile'], think: ['open', ''], work: ['open', 'smile'], wow: ['open', 'oh'] };
  const ACT_MS = { jump: 650, wave: 1500, spin: 800, shake: 600, nod: 700, peek: 1600 };

  function create(host) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 120 124'); s.setAttribute('class', 'fbot'); s.innerHTML = SVG;
    host.appendChild(s);
    const face = s.querySelector('.b-face'), fx = s.querySelector('.b-fx');
    let base = 'idle', moodT = 0, actT = 0, lookT = 0;
    const show = (m) => {
      s.dataset.mood = m; const f = FACE[m] || FACE.idle;
      s.querySelectorAll('.f,.m').forEach(g => g.classList.toggle('on', g.classList.contains(f[0]) || (!!f[1] && g.classList.contains(f[1]))));
    };
    const bot = {
      el: s,
      get mood() { return s.dataset.mood; },
      get base() { return base; },
      /* com ms: rosto passageiro; sem ms: humor fixo */
      set(m, ms) { clearTimeout(moodT); if (ms) moodT = setTimeout(() => show(base), ms); else base = m; show(m); return bot; },
      act(a) {
        clearTimeout(actT); Object.keys(ACT_MS).forEach(k => s.classList.remove('a-' + k)); void s.getBoundingClientRect();
        s.classList.add('a-' + a); actT = setTimeout(() => s.classList.remove('a-' + a), ACT_MS[a]); return bot;
      },
      look(x, y, ms) { clearTimeout(lookT); face.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; if (ms) lookT = setTimeout(() => bot.look(0, 0), ms); return bot; },
      lookAt(px, py, ms) {
        const r = s.getBoundingClientRect(); if (!r.width) return bot;
        const dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height * .42), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 120);
        return bot.look(dx / d * 6 * k, dy / d * 5 * k, ms);
      },
      puff(kind, n) {
        for (let i = 0; i < (n || 1); i++) {
          const g = document.createElementNS(NS, 'g'), x = 60 + (Math.random() - .5) * 60;
          g.setAttribute('transform', 'translate(' + x.toFixed(0) + ' 24)');
          g.innerHTML = kind === 'z' ? '<text class="p z">z</text>' : kind === 'heart' ? '<path class="p heart" d="M0 6c-9-6-6-13-1-11l1 1 1-1c5-2 8 5-1 11Z"/>' : '<rect class="p conf c' + (i % 3) + '" width="5" height="5" rx="1.500"/>';
          g.firstChild.style.animationDelay = (i * 70) + 'ms'; fx.appendChild(g); setTimeout(() => g.remove(), 1500 + i * 70);
        }
        return bot;
      }
    };
    /* toque: cada toque reage diferente; muitos seguidos deixam tonto; passar o dedo é carinho */
    let taps = 0, tapT = 0, turn = 0, down = null, rub = 0;
    const TAP = [() => bot.set('happy', 1100).act('jump'), () => bot.set('wink', 1300).act('wave'), () => bot.set('wow', 900).act('spin'), () => bot.set('happy', 1200).act('nod').puff('conf', 9)];
    s.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; rub = 0; try { s.setPointerCapture(e.pointerId); } catch (x) { /* sem captura */ } });
    s.addEventListener('pointermove', e => {
      if (!down) return; rub += Math.hypot(e.clientX - down.x, e.clientY - down.y); down = { x: e.clientX, y: e.clientY };
      if (rub > 150) { rub = 0; taps = 0; bot.set('love', 1600).puff('heart', 3); down.pet = true; s.dataset.pet = '1'; }
    });
    s.addEventListener('pointercancel', () => { down = null; delete s.dataset.pet; });
    s.addEventListener('pointerup', () => {
      const petted = s.dataset.pet; down = null; delete s.dataset.pet; if (petted || rub > 40 || s.dataset.mood === 'dizzy') return;
      clearTimeout(tapT); tapT = setTimeout(() => { taps = 0; }, 1200);
      if (++taps >= 6) { taps = 0; bot.set('dizzy', 2200).act('shake'); return; }
      TAP[turn++ % TAP.length]();
    });
    show('idle');
    return bot;
  }
  window.Bot = { create };
})();
