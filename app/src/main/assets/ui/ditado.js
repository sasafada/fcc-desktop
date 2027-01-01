/* Falar em vez de digitar: o serviço de voz do Android ouve e o texto aparece no campo, para a pessoa conferir antes de enviar. */
window.Ditado = function (H) {
  'use strict';
  const { $, N, toast } = H, b = $('#mic-btn'), ta = $('#input'); let on = false, base = '', hint = '', got = false;
  const join = (a, t) => { t = t.trim(); if (!t) return a; const cap = !a.trim() || /[.!?]\s*$/.test(a); return a + (a && !/\s$/.test(a) ? ' ' : '') + (cap ? t[0].toUpperCase() + t.slice(1) : t); };
  function paint() { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Parar de ouvir' : 'Falar'); if (on) { hint = ta.placeholder; ta.placeholder = 'Pode falar…'; } else if (hint) { ta.placeholder = hint; hint = ''; } }
  function end() { if (!on) return; on = false; paint(); }
  b.addEventListener('click', () => { if (on) { N.post({ a: 'listen', on: false }); end(); return; } ta.blur(); base = ta.value; got = false; on = true; waiting = true; paint(); N.post({ a: 'listen', on: true }); });
  /* depois de tocar em parar, o Android ainda manda o último trecho: ele entra, a não ser que a mensagem já tenha sido enviada */
  let waiting = false;
  ta.addEventListener('input', () => { if (waiting) base = ta.value; });
  return {
    heard(t, final) { if (!waiting || !t) return; got = true; const full = join(base, t); ta.value = full; if (final) base = full; H.autosize(); ta.scrollTop = ta.scrollHeight; },
    ended(err) { const said = got; waiting = false; end(); if (err) toast(err); else if (!said) toast('Não ouvi nada. Toque no microfone e fale perto do celular.'); },
    /* mensagem enviada ou troca de conversa: descarta o que ainda vier */
    cancel() { if (!waiting) return; waiting = false; end(); N.post({ a: 'listen', on: false, drop: true }); }
  };
};
