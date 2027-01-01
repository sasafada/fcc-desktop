/* Fiscal das criações: entra antes da página, anota erros e, no teste automático, usa a página como uma pessoa usaria. */
(function () {
  if (window.__fiscal || window.top !== window) return;
  const erros = [], nota = t => { t = String(t || '').replace(/https:\/\/[\w-]+\.fcc\.invalid\//g, '').slice(0, 260); if (t && erros.length < 6 && !erros.includes(t)) erros.push(t); };
  addEventListener('error', e => { if (e.target && e.target !== window && e.target.tagName) { const u = e.target.src || e.target.href || ''; if (u) nota('Arquivo não carregou: ' + u); } else nota((e.message || 'Erro') + (e.lineno ? ' (' + String(e.filename || '').split('/').pop() + ', linha ' + e.lineno + ')' : '')); }, true);
  addEventListener('unhandledrejection', e => { const r = e.reason; if (r && (r.name === 'NotAllowedError' || r.name === 'AbortError')) return; nota('Promessa com erro: ' + (r && r.message || r)); });
  const visivel = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > .1; };
  const lum = c => { const m = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?/.exec(c); if (!m) return null; const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return { l: .2126 * f(+m[1]) + .7152 * f(+m[2]) + .0722 * f(+m[3]), a: m[4] == null ? 1 : +m[4] }; };
  function apagado(e) { const s = getComputedStyle(e), t = lum(s.color); if (!t || t.a < .9) return false; for (let p = e; p; p = p.parentElement) { const q = getComputedStyle(p); if (q.backgroundImage !== 'none' || q.position === 'absolute' || q.position === 'fixed' || +q.opacity < 1 || q.filter !== 'none') return false; const b = lum(q.backgroundColor); if (!b) return false; if (b.a > .95) return (Math.max(t.l, b.l) + .05) / (Math.min(t.l, b.l) + .05) < 1.9; if (b.a > 0) return false; } return false; }
  window.__fiscal = {
    erros,
    comecar() { try { if (window.Jogo && Jogo.testar) { window.__prova = Jogo.testar(); return 'jogo'; } const altura = document.documentElement.scrollHeight; let y = 0; const t = setInterval(() => { y += innerHeight * .8; scrollTo(0, y); if (y > altura) { clearInterval(t); scrollTo(0, 0); } }, 60); let n = 0; for (const b of document.querySelectorAll('button')) { if (n > 11) break; if (!visivel(b) || b.disabled || /excluir|apagar|limpar|enviar|remover/i.test(b.textContent)) continue; n++; b.click(); } return document.querySelector('canvas') ? 'jogo' : 'site'; } catch (e) { nota(e && e.message); return 'site'; } },
    resultado() {
      try {
        for (const d of (window.Jogo && Jogo.defeitos || []).slice(0, 5)) nota(d);
        const b = document.body; if (!b || (!b.innerText.trim() && !document.querySelector('canvas,svg,img,video'))) nota('A página abriu em branco.');
        const larg = document.documentElement.clientWidth, sobra = document.documentElement.scrollWidth - larg; if (sobra > 6 && !document.querySelector('#jk')) { const c = [...document.querySelectorAll('body *')].filter(e => visivel(e) && e.getBoundingClientRect().right > larg + 6 && ![...function* () { for (let p = e.parentElement; p && p !== b; p = p.parentElement) yield p; }()].some(p => /auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX))).slice(0, 3).map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : e.classList[0] ? '.' + e.classList[0] : '')); nota('Em tela de celular (' + larg + ' px) o conteúdo passa ' + Math.round(sobra) + ' px da largura' + (c.length ? ': ' + c.join(', ') : '') + '.'); }
        if (/lorem ipsum/i.test(b ? b.innerText : '')) nota('Sobrou texto de exemplo (lorem ipsum).');
        for (const a of document.querySelectorAll('a[href^="#"]')) { const h = a.getAttribute('href').slice(1); if (h && h !== 'top' && !h.includes('/') && !document.getElementById(decodeURIComponent(h)) && !document.getElementsByName(h).length) { nota('O link "' + a.textContent.trim().slice(0, 30) + '" aponta para #' + h + ', que não existe.'); break; } }
        const ap = [...document.querySelectorAll('h1,h2,h3,p,a,button,li,label')].filter(e => e.innerText && e.innerText.trim() && visivel(e) && apagado(e)).slice(0, 3); if (ap.length) nota('Texto quase invisível, cor parecida com o fundo: "' + ap.map(e => e.innerText.trim().slice(0, 24)).join('", "') + '".');
        const im = [...document.images].find(i => i.complete && !i.naturalWidth && i.getAttribute('src')); if (im) nota('Imagem quebrada: ' + im.getAttribute('src').slice(0, 80));
      } catch (e) { nota(e && e.message); }
      return JSON.stringify(erros);
    }
  };
})();
