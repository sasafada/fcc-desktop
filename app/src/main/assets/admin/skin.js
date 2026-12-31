/* Aplica a aparência e o português no painel. Recebe window.__skinCss do app. */
(function () {
  'use strict';
  if (window.__skin || !/^\/admin/.test(location.pathname)) return;
  window.__skin = true;
  let theme = new URLSearchParams(location.search).get('t');
  try { theme = theme || sessionStorage.getItem('t'); sessionStorage.setItem('t', theme || 'dark'); } catch (e) { /* sem armazenamento */ }
  /* trocar de aba não cria histórico: "voltar" fecha o painel */
  history.pushState = history.replaceState.bind(history);
  /* logos só carregam quando aparecem na tela */
  const mk = document.createElement.bind(document);
  document.createElement = function (t, o) { const e = mk(t, o); if (String(t).toLowerCase() === 'img') { e.loading = 'lazy'; e.decoding = 'async'; } return e; };

  const T = {
    'Providers': 'Provedores', 'Model Config': 'Modelos', 'Integrations': 'Integrações', 'OAuth providers': 'Entrar com conta', 'Cloud providers': 'Com chave de API', 'Local providers': 'No seu aparelho ou rede', 'Custom providers': 'Personalizados',
    'Connected': 'Conectados', 'Configured': 'Configurados', 'Not connected': 'Não conectados', 'Not configured': 'Não configurados', 'Checking account status': 'Verificando contas', 'Add provider': 'Adicionar', 'No custom providers yet.': 'Nenhum provedor personalizado.',
    'Edit': 'Editar', 'Configure': 'Configurar', 'Name': 'Nome', 'Base URL': 'Endereço (URL)', 'API keys': 'Chaves de API', 'API Keys': 'Chaves de API', 'API format': 'Formato da API', 'Model IDs': 'Modelos', 'Remove provider': 'Remover provedor', 'Test': 'Testar', 'Checking...': 'Testando…', 'Checking account status…': 'Verificando a conta…',
    'Include the API path, for example https://gateway.example/v1.': 'Inclua o caminho da API, por exemplo https://gateway.example/v1.', 'Key 1 is used. Leave the list empty for endpoints that do not require a key.': 'A chave 1 é a usada. Deixe vazio se o endereço não pede chave.', 'Select the API exposed by your endpoint.': 'Escolha o formato que o endereço aceita.', 'Reasoning format': 'Formato do raciocínio', 'Reasoning history format': 'Formato do histórico de raciocínio',
    'How FCC sends reasoning controls. Provider default leaves computation to the upstream.': 'Como o raciocínio é pedido ao provedor. Na dúvida, deixe o padrão.', 'How previous reasoning is sent to a Chat Completions endpoint.': 'Como o raciocínio anterior é reenviado ao provedor.', 'Optional, one upstream model ID per line. Leave empty to discover models automatically.': 'Opcional, um por linha. Deixe vazio para descobrir sozinho.', 'Provider default': 'Padrão do provedor',
    'Finish signing in, then return to this page.': 'Termine o login no navegador e volte para cá.', 'Checking models…': 'Buscando modelos…', 'Loading…': 'Carregando…', 'Open sign-in': 'Abrir login', 'Copy code': 'Copiar código', 'Cancel sign-in': 'Cancelar login', 'Disconnect': 'Desconectar', 'Retry': 'Tentar de novo', 'Connect': 'Conectar', 'Connect with code': 'Conectar com código', 'Connect with browser': 'Conectar pelo navegador', 'Device code copied.': 'Código copiado.',
    "Could not load models. Check the provider's settings and retry.": 'Não foi possível carregar os modelos. Confira a chave e tente de novo.', 'Local server unavailable': 'Servidor local fora do ar', 'Show advanced': 'Mostrar avançado', 'Hide advanced': 'Ocultar avançado', 'Remove': 'Remover', 'Undo removal': 'Desfazer remoção', 'Cancel': 'Cancelar', 'Save': 'Salvar', 'Saving…': 'Salvando…', 'Apply': 'Aplicar', 'Applying…': 'Aplicando…', 'Applied': 'Aplicado', 'Reconnect': 'Reconectar', 'Reconnecting…': 'Reconectando…', 'Changes saved': 'Alterações salvas', 'No changes': 'Sem alterações',
    'Applied. Reconnecting to the server…': 'Aplicado. Reconectando ao assistente…', 'The server has not reconnected yet.': 'O assistente ainda não voltou.', 'Checking API keys…': 'Conferindo as chaves…', 'Saved. Some keys could not be verified.': 'Salvo, mas não deu para conferir algumas chaves.', 'Check the highlighted API key rows.': 'Confira as chaves destacadas.', 'Not applied. Check the highlighted API keys.': 'Não aplicado. Confira as chaves destacadas.', 'Provider check failed.': 'O teste do provedor falhou.', 'Provider check could not be completed.': 'Não foi possível concluir o teste.', 'Availability check failed. Use Test to retry.': 'Falha na verificação. Toque em Testar.', 'The local provider did not respond.': 'O provedor local não respondeu.',
    'No keys configured.': 'Nenhuma chave cadastrada.', 'Add key': 'Adicionar chave', 'Enter a key or remove this row.': 'Digite a chave ou remova esta linha.', 'Enter API key': 'Cole a chave aqui', 'Configured - enter a new key to replace': 'Já cadastrada. Cole outra para trocar', 'Configured - enter a new value to replace': 'Já cadastrado. Digite outro para trocar',
    'Model Routing': 'Qual modelo usar', 'Choose a model and effort together. Tier overrides can inherit the defaults.': 'Defina o modelo padrão. Os outros usam o padrão se ficarem em “None”.', 'Refresh models': 'Atualizar lista', 'Refreshing': 'Atualizando', 'Default Model': 'Modelo padrão', 'Default Effort': 'Esforço padrão', 'Fallback Models': 'Modelos reserva', 'None': 'Nenhum', 'Default authentication': 'Autenticação padrão',
    'Provider/model used when no tier-specific override applies.': 'Usado sempre que não houver um modelo específico abaixo.', 'Used by inherited routes and direct provider/model requests. From client preserves CLI effort. Native Anthropic primary requests use client thinking controls.': 'Quanto o modelo pensa antes de responder.', 'Tried in order when the selected provider/model fails before output starts. Applies to every client. One request may reach multiple providers and consume usage at each. Native Anthropic Messages requests use only other Anthropic models as fallbacks.': 'Tentados em ordem quando o modelo principal falha. Um pedido pode gastar créditos em mais de um provedor.',
    'Fallback model': 'Modelo reserva', 'New fallback model': 'Novo modelo reserva', 'Add fallback': 'Adicionar reserva', 'Enter a full provider/model fallback.': 'Digite no formato provedor/modelo.', 'That model and API key are already in the fallback list.': 'Esse modelo com essa chave já está na lista.', 'No matching models. You can still enter a custom slug.': 'Nenhum modelo com esse nome. Você pode digitar o nome completo.', 'No discovered models. Refresh models or enter a custom slug.': 'Nenhum modelo encontrado ainda. Conecte um provedor e atualize a lista.',
    'Web Tools': 'Acesso à internet', 'Local Anthropic web_search and web_fetch behavior.': 'Pesquisa e leitura de páginas pela IA.', 'Web Server Tools': 'Permitir acesso à internet', 'Let Claude Code use WebSearch through FCC and allow forced local web tools. Disable to prevent local web access.': 'Desligue para a IA não pesquisar nem abrir páginas.', 'Allowed Web Fetch Schemes': 'Tipos de endereço permitidos', 'Allow Private Networks': 'Permitir rede local',
    'Optional network proxy. Leave blank unless you use one': 'Proxy de rede, opcional. Deixe vazio se não usa.', 'Optional network proxy. Leave blank unless you use one.': 'Proxy de rede, opcional. Deixe vazio se não usa.',
    'Files to modify': 'Arquivos que serão alterados', 'Complete onboarding': 'Concluir configuração', 'Completed': 'Concluído', 'Claude Code onboarding': 'Primeiro uso do Claude Code', "Complete Claude Code's first-time setup for this user.": 'Conclui a configuração inicial do Claude Code neste app.', 'Mark Claude Code onboarding as completed for this user.': 'Marca a configuração inicial do Claude Code como concluída.', 'Claude onboarding completed.': 'Configuração inicial concluída.',
    "Connect Antigravity CLI to use FCC's models with fcc-agy.": 'Usa os seus modelos no Antigravity CLI.', "Use FCC models in VS Code's built-in chat and agent mode.": 'Usa os seus modelos no chat do VS Code.', "Use FCC's models in the Claude Code extension for VS Code.": 'Usa os seus modelos na extensão Claude Code do VS Code.', "Use FCC's models in the Codex VS Code extension and desktop app.": 'Usa os seus modelos no Codex.', "Use FCC's models in Claude Code through JetBrains ACP.": 'Usa os seus modelos nos programas JetBrains.', "Use FCC's models in the Claude desktop app.": 'Usa os seus modelos no Claude para computador.', "Use FCC's models in the DeepSeek Harness desktop app.": 'Usa os seus modelos no DeepSeek Harness.', 'Claude Code in VS Code': 'Claude Code no VS Code', 'Codex in VS Code and App': 'Codex no VS Code e app', 'Claude Code in JetBrains ACP': 'Claude Code no JetBrains', 'Claude Code in App': 'Claude para computador', 'Retry update': 'Tentar de novo',
    'From client': 'Definido pelo app', 'Off': 'Desligado', 'Low': 'Baixo', 'Medium': 'Médio', 'High': 'Alto', 'Max': 'Máximo', 'Inherit default': 'Usar o padrão', 'Use Default Effort': 'Usar o padrão', 'Default': 'Padrão', 'Inherit': 'Usar o padrão', 'default': 'padrão', 'env': 'fixado pelo app', 'process': 'fixado pelo app', 'managed': 'salvo',
    'The provider is unavailable. Check its configuration and access.': 'Indisponível. Confira a chave e o acesso.'
  };
  const RX = [
    [/^(.+) API Keys?, Key (\d+): Key saved\. Could not reach the provider.*$/, '$1: chave $2 salva, mas o provedor não respondeu para conferir.'], [/^(.+) API Keys?, Key (\d+): Key saved\. (.*)$/, '$1: chave $2 salva. $3'], [/^Key saved\. Could not reach the provider.*$/, 'Chave salva, mas o provedor não respondeu para conferir.'],
    [/^Unavailable: .*$/, 'Não encontrado neste aparelho ou na rede.'],
    [/^(\w+) Override$/, 'Modelo para $1'], [/^(\w+) Effort$/, 'Esforço para $1'], [/^Select None to use the Default Model for (\w+) requests\.$/, 'Em “None”, usa o modelo padrão.'],
    [/^Connect your (.+) account to discover models\.$/, 'Entre com sua conta para usar os modelos.'], [/^Enter code (\S+) at (\S+)$/, 'Digite o código $1 em $2'], [/^Copy this device code: (.+)$/, 'Copie este código: $1'], [/^Disconnect this (.+) account from FCC\?$/, 'Desconectar a conta $1?'],
    [/^(\d+) models? available\.?$/, '$1 modelos disponíveis'], [/^(\d+) unsaved changes?$/, '$1 alterações não salvas'], [/^(\d+) changes?$/, '$1 alterações'], [/^Could not apply settings: (.*)$/, 'Não foi possível aplicar: $1'], [/^Could not refresh models: (.*)$/, 'Não foi possível atualizar: $1'], [/^Could not reload settings: (.*)$/, 'Não foi possível recarregar: $1'],
    [/^Fallback model (\d+)$/, 'Modelo reserva $1'], [/^Key (\d+)$/, 'Chave $1'], [/^Duplicates Key (\d+)\.$/, 'Igual à chave $1.'], [/^(.+) API Keys?$/, 'Chaves de API: $1'], [/^(.+) Proxy$/, 'Proxy: $1'], [/^(.+) Base URL$/, 'Endereço: $1']
  ];
  const tr = (s) => {
    const k = s.trim(); if (!k) return null;
    if (k.includes('\n')) { const a = s.split('\n').map(l => tr(l) || l).join('\n'); return a === s ? null : a; }
    let r = Object.prototype.hasOwnProperty.call(T, k) ? T[k] : null;
    if (r == null && k.length < 200) for (const [a, b] of RX) if (a.test(k)) { r = k.replace(a, b); break; }
    return r == null || r === k ? null : s.replace(k, () => r);
  };
  const SKIP = '#sectionNav .x,script,style,textarea,code,.provider-title strong,.model-combobox-option';
  const one = (n) => {
    if (n.nodeType === 3) { const p = n.parentElement; if (!p || p.closest(SKIP)) return; const r = tr(n.data); if (r) n.data = r; return; }
    if (n.nodeType !== 1) return;
    if (n.placeholder) { const r = n.placeholder === 'Not configured' ? 'Vazio' : tr(n.placeholder); if (r) n.placeholder = r; }
    n.childNodes.forEach(one);
  };
  const ask = window.confirm.bind(window); window.confirm = (m) => ask(tr(String(m)) || m);

  const $ = (s) => document.querySelector(s);
  function filter() {
    const f = $('#provFind'); if (!f) return;
    const q = f.value.trim().toLowerCase(); let n = 0;
    document.querySelectorAll('.provider-card').forEach(c => { const on = !q || c.querySelector('.provider-title').textContent.toLowerCase().includes(q); if (on) n++; if (c.hasAttribute('data-off') === on) c.toggleAttribute('data-off', !on); });
    const has = (s) => !!s.querySelector('.provider-card:not([data-off])');
    document.querySelectorAll('[data-provider-subgroup]').forEach(s => { s.style.display = q && !has(s) ? 'none' : ''; });
    document.querySelectorAll('[data-provider-group]').forEach(s => { s.style.display = q && !has(s) ? 'none' : ''; });
    $('#provNone').hidden = !q || n > 0;
  }
  function sync() {
    const root = document.body, view = $('.admin-view.active'); if (!root) return;
    const btn = $('#applyButton'), msg = $('#messageArea');
    const quiet = !view || !btn || (btn.disabled && !(msg && msg.textContent.trim()));
    if (root.classList.contains('skin-quiet') !== quiet) root.classList.toggle('skin-quiet', quiet);
    const g = $('#providerGroups'), l = $('.skin-load'); if (g && l && g.childElementCount) l.remove();
  }
  function build() {
    const v = $('#view-providers'); if (!v || $('#provFind')) return;
    const f = mk('input'); f.id = 'provFind'; f.type = 'search'; f.placeholder = 'Buscar provedor'; f.setAttribute('aria-label', 'Buscar provedor'); f.addEventListener('input', filter);
    const none = mk('p'); none.id = 'provNone'; none.hidden = true; none.textContent = 'Nenhum provedor com esse nome.';
    const load = mk('p'); load.className = 'skin-load'; load.textContent = 'Carregando provedores…';
    v.prepend(f, none, load);
    const it = $('#view-integrations'), first = $('#openClaudeOnboarding');
    if (it) { const p = mk('p'); p.className = 'skin-note'; p.textContent = 'Quase todas servem para programas de computador e não têm efeito no celular. Aqui, só “Primeiro uso do Claude Code” é útil.'; it.prepend(p); if (first) first.closest('.integration-card').style.order = '-1'; }
    document.title = 'Provedores';
  }
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; build(); filter(); sync(); }); };
  new MutationObserver(ms => {
    ms.forEach(m => { if (m.type === 'childList') m.addedNodes.forEach(one); else if (m.type === 'characterData') one(m.target); else if (m.attributeName === 'placeholder') one(m.target); });
    later();
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'disabled', 'class', 'hidden'] });

  const paint = () => {
    const h = document.documentElement; if (!h) return false;
    h.dataset.skin = theme === 'light' ? 'light' : 'dark';
    if (!document.getElementById('skinCss')) { const s = mk('style'); s.id = 'skinCss'; s.textContent = window.__skinCss || ''; h.appendChild(s); }
    return true;
  };
  if (!paint()) { const w = new MutationObserver(() => { if (paint()) w.disconnect(); }); w.observe(document, { childList: true }); }
  const ready = () => { document.documentElement.appendChild(document.getElementById('skinCss')); one(document.body); later(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();

  /* botão voltar do Android: fecha a janela aberta; senão devolve false e o app fecha o painel */
  window.__skinBack = () => { const d = document.querySelector('dialog[open]'); if (!d) return false; const c = d.querySelector('[aria-label^="Close"]'); if (c && !c.disabled) c.click(); else d.close(); return true; };
})();
