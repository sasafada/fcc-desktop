/* Conexões: serviços que a IA pode usar na conversa. As chaves ficam só no lado Android; aqui chega apenas o estado. */
window.Conexoes = H => {
  'use strict';
  const { $, $$, el, ic, esc, N, openSheet, closeSheet, toast } = H;
  let list = [], busy = null, vozes = null, vozCb = null;
  const C = {
    elevenlabs: { c: '#f4effc', t: '#1b1526', s: 'Vozes naturais e efeitos sonoros', d: 'A IA narra textos, cria efeitos e dá voz aos personagens dos seus vídeos.', link: 'https://elevenlabs.io/app/settings/api-keys', how: ['Toque em <b>Pegar chave</b> e entre na sua conta.', 'Toque em <b>Create API Key</b> e copie a chave.', 'Volte e cole aqui.'], note: 'Cada letra falada gasta cerca de 1 crédito da sua conta. O plano grátis usa só as vozes padrão e não permite uso comercial.', ex: ['Crie um áudio narrando uma história curta de terror', 'Gere o som de uma porta rangendo'] },
    github: { c: '#2b3245', t: '#fff', s: 'Seus projetos, tarefas e código', d: 'A IA consulta seus repositórios, lê arquivos e acompanha tarefas.', ex: ['Liste meus repositórios do GitHub', 'Resuma o que mudou no meu último projeto do GitHub'] },
    notion: { c: '#fff', t: '#111', s: 'Páginas, listas e anotações', d: 'A IA procura e lê o que você guarda no Notion.', ex: ['Procure no Notion minhas anotações sobre viagem'] },
    zapier: { c: '#ff6a2b', t: '#2b0d00', s: 'Gmail, Planilhas, Agenda e milhares de apps', d: 'Uma conta só que abre a porta para Gmail, Planilhas Google, Agenda, Slack, Trello e muitos outros.', note: 'Depois do login, escolha os apps no site do Zapier. Cada ação gasta tarefas do seu plano de lá.', ex: ['Quais são meus próximos compromissos na agenda?'] },
    linear: { c: '#6b76e8', t: '#fff', s: 'Tarefas de equipe', d: 'A IA consulta projetos e tarefas do Linear.', ex: ['Quais tarefas do Linear estão abertas?'] },
    supabase: { c: '#3ecf8e', t: '#04301c', s: 'Banco de dados dos seus apps', d: 'A IA consulta a estrutura e os dados do seu projeto. Deixe só leitura em projetos de verdade.', ex: ['Mostre as tabelas do meu projeto no Supabase'] },
    huggingface: { c: '#ffd21e', t: '#3a2c00', s: 'Modelos e ferramentas de IA', d: 'A IA pesquisa modelos, bases de dados e artigos.', link: 'https://huggingface.co/settings/tokens', how: ['Toque em <b>Pegar chave</b> e entre na sua conta.', 'Crie um token do tipo <b>Read</b> e copie.', 'Volte e cole aqui.'], ex: ['Procure no Hugging Face um modelo que remove fundo de foto'] },
    context7: { c: '#0fb5a6', t: '#002521', s: 'Manuais atualizados de programação', d: 'Ajuda a IA a escrever código com a versão certa de cada biblioteca. Não precisa de conta.', ex: ['Veja no Context7 como animar com GSAP'] },
    deepwiki: { c: '#4b7bec', t: '#fff', s: 'Explica projetos públicos do GitHub', d: 'A IA lê e explica qualquer projeto aberto. Não precisa de conta.', ex: ['Explique com o DeepWiki o projeto facebook/react'] }
  };
  const info = k => C[k.id] || { c: '#b08cff', t: '#1d0f3d', s: k.host, d: 'Serviço adicionado por você: ' + k.host + '.', ex: [] };
  const tile = k => { const i = info(k); return '<span class="cx-t" style="background:' + i.c + ';color:' + i.t + '">' + esc(k.name.slice(0, 1)) + '</span>'; }, url = u => N.post({ a: 'open', url: u }), get = id => list.find(k => k.id === id);
  const status = k => k.broken ? 'Entre de novo' : !k.linked ? info(k).s : !k.on ? 'Desligada' : k.info || (k.auth === 'app' || k.write ? 'Ligada' : 'Ligada, só leitura');

  function render() {
    const box = $('#conn-body'); if (!box) return; box.textContent = '';
    box.append(el('p', 'lead', 'Conecte suas contas e cite o serviço no pedido, como “procure no Notion”. A IA usa a conexão certa sozinha.'));
    const card = l => { const c = el('div', 'card'); l.forEach(k => { const r = el('button', 'row cx' + (k.broken ? ' bad' : ''), tile(k) + '<span class="rt"><b>' + esc(k.name) + '</b><small>' + esc(status(k)) + '</small></span>' + ic(k.linked ? 'next' : 'plus', 'dim')); r.type = 'button'; r.addEventListener('click', () => open(k.id)); c.appendChild(r); }); return c; };
    const a = list.filter(k => k.linked), b = list.filter(k => !k.linked); if (a.length) box.append(el('h3', '', 'Conectadas'), card(a)); if (b.length) box.append(el('h3', '', 'Disponíveis'), card(b));
    const m = el('button', 'btn block', ic('plug') + 'Adicionar outro serviço'); m.type = 'button'; m.addEventListener('click', other); box.append(m, el('p', 'fine', 'Suas chaves ficam só neste celular. O que a IA consulta passa pelo serviço e pelo modelo de IA que você escolheu.'));
  }

  function open(id) { const k = get(id); if (!k) return; if (k.linked && !k.broken) manage(k); else connect(k); }
  function connect(k) {
    const i = info(k), conta = k.auth === 'conta', chave = k.auth === 'chave' || k.auth === 'app';
    if (k.id === 'github') { const go = () => send(get('github') || k); if (!H.S().github) { H.github(() => { wait(k, 'Conferindo o acesso…'); go(); }); return; } }
    const box = el('div', '', '<div class="cx-h">' + tile(k) + '<p>' + esc(i.d) + '</p></div>' + (chave && i.how ? '<ol class="passos">' + i.how.map(x => '<li>' + x + '</li>').join('') + '</ol>' : '') + (chave ? '<input id="cx-k" class="field" type="password" placeholder="Cole a chave aqui" autocomplete="off">' : '') + (conta ? '<p>O site do serviço abre para você entrar e autorizar. Sua senha não passa pelo Sasa AI.</p>' : '') + (i.note ? '<p class="fine">' + esc(i.note) + '</p>' : ''));
    const acts = [{ label: conta ? 'Entrar com ' + k.name : 'Conectar', kind: 'primary', keep: true, onClick: () => { const v = chave ? $('#cx-k').value.trim() : ''; if (chave && !v) { toast('Cole a chave primeiro.'); return; } wait(k, conta ? 'Abrindo o login…' : 'Conferindo…'); send(k, v); } }];
    if (chave && i.link) acts.push({ label: 'Pegar chave', icon: 'plug', keep: true, onClick: () => url(i.link) }); if (conta) acts.push({ label: 'Tenho uma chave', keep: true, onClick: () => byKey(k) }); if (k.custom) acts.push({ label: 'Remover', kind: 'danger', icon: 'trash', onClick: () => N.post({ a: 'connDrop', id: k.id }) });
    openSheet({ title: 'Conectar ' + k.name, node: box, actions: acts });
  }
  function byKey(k) { openSheet({ title: 'Conectar ' + k.name, html: '<p>Cole a chave de acesso criada no site do serviço.</p><input id="cx-k" class="field" type="password" placeholder="Cole a chave aqui" autocomplete="off">', actions: [{ label: 'Conectar', kind: 'primary', keep: true, onClick: () => { const v = $('#cx-k').value.trim(); if (!v) { toast('Cole a chave primeiro.'); return; } wait(k, 'Conferindo…'); send(k, v); } }] }); }
  /* a chave vai pelo caminho que não fica no registro da interface */
  const send = (k, key) => { busy = k.id; N.raw({ a: 'connLink', id: k.id, key: key || '' }); };
  function wait(k, text) { openSheet({ title: 'Conectar ' + k.name, html: '<div class="cx-w"><i class="spin"></i><p>' + esc(text) + '</p></div>' + (k.auth === 'conta' ? '<p class="fine">Termine o login no navegador e volte para cá. Se fechou a página sem querer, cancele e tente de novo.</p>' : ''), onClose: () => { if (busy != null) { busy = null; N.post({ a: 'connCancel' }); } }, actions: [{ label: 'Cancelar' }] }); }
  function done(r) {
    const mine = busy != null && (busy === r.id || busy === ''); if (!mine) { if (r.error && r.error !== 'Login cancelado.') toast(r.error); return; } busy = null;
    if (r.error) { const k = get(r.id); openSheet({ title: 'Não conectou', html: '<p>' + esc(r.error) + '</p>', actions: [{ label: 'Tentar de novo', kind: 'primary', keep: true, onClick: () => (k ? connect(k) : other()) }, { label: 'Fechar' }] }); return; }
    const k = get(r.id); if (k) ready(k); else closeSheet();
  }
  const chips = k => { const b = el('div', 'cx-ex'); info(k).ex.forEach(t => { const x = el('button', 'btn', esc(t)); x.type = 'button'; x.addEventListener('click', () => { closeSheet(); H.ask(t); }); b.appendChild(x); }); return b; };
  function ready(k) {
    const box = el('div', '', '<div class="cx-h">' + tile(k) + '<p><b>' + esc(k.name) + ' está pronta.</b><br>' + (k.auth === 'app' || k.auth === 'nada' ? 'Já pode pedir no chat.' : 'Por segurança, a IA só consulta. Para ela criar ou alterar, ligue essa opção em Ajustar.') + '</p></div>'); if (info(k).ex.length) box.append(el('label', 'fl', 'Experimente'), chips(k));
    openSheet({ title: 'Conectado', node: box, actions: [k.id === 'elevenlabs' ? { label: 'Usar nos vídeos', kind: 'primary', icon: 'film', onClick: () => setTimeout(H.voiceSheet, 200) } : { label: 'Pronto', kind: 'primary' }, { label: 'Ajustar', keep: true, onClick: () => manage(get(k.id) || k) }] });
  }
  function manage(k) {
    const i = info(k), box = el('div', '', '<div class="cx-h">' + tile(k) + '<p>' + esc(i.d) + '</p></div>'), opt = (key, t, s, warn) => { const r = el('label', 'row', '<span class="rt"><b>' + t + '</b><small>' + s + '</small></span>'), w = el('input', 'sw'); w.type = 'checkbox'; w.checked = !!k[key]; w.addEventListener('change', () => { if (warn && w.checked) { w.checked = false; openSheet({ title: 'Liberar alterações?', html: '<p>' + esc(warn) + '</p>', actions: [{ label: 'Liberar', kind: 'primary', keep: true, onClick: () => { N.post({ a: 'connSet', id: k.id, k: key, v: true }); k[key] = true; manage(k); } }, { label: 'Manter só leitura', keep: true, onClick: () => manage(k) }] }); return; } k[key] = w.checked; N.post({ a: 'connSet', id: k.id, k: key, v: w.checked }); }); r.appendChild(w); return r; };
    const o = el('div', 'opts'); o.append(opt('on', 'Ligada', 'A IA pode usar quando o pedido combinar')); if (k.auth !== 'app' && k.auth !== 'nada') o.append(opt('write', 'Pode criar e alterar', 'Desligado, a IA só consulta', 'A IA vai poder criar, mudar e apagar coisas na sua conta de ' + k.name + '. Ela pode errar. Libere só se precisar e confira o que ela fez.')); o.append(opt('always', 'Usar em toda conversa', 'Sem precisar citar o nome. Gasta mais do modelo')); box.append(o);
    if (k.tools.length) { const d = el('details', 'cx-d', '<summary>' + k.tools.length + (k.tools.length === 1 ? ' ação disponível' : ' ações disponíveis') + '</summary>'); d.append(el('p', '', k.tools.slice(0, 80).map(t => '<span class="' + (t.r ? '' : 'w') + '">' + esc(String(t.n).replace(/[_-]+/g, ' ')) + '</span>').join(''))); box.append(d); }
    if (k.info) box.append(el('p', 'lead', esc(k.info))); if (i.ex.length) box.append(el('label', 'fl', 'Experimente'), chips(k)); if (i.note) box.append(el('p', 'fine', esc(i.note)));
    openSheet({ title: k.name, node: box, actions: [...(k.id === 'elevenlabs' ? [{ label: 'Voz dos vídeos', kind: 'primary', icon: 'mic', onClick: () => setTimeout(H.voiceSheet, 200) }] : []), { label: 'Desconectar', kind: 'danger', keep: true, onClick: () => openSheet({ title: 'Desconectar ' + k.name + '?', html: '<p>O app apaga a chave deste celular' + (k.id === 'github' ? '. A opção de publicar projetos continua funcionando.' : '.') + '</p>', actions: [{ label: 'Desconectar', kind: 'danger', onClick: () => { N.post({ a: 'connDrop', id: k.id }); toast(k.name + ' desconectado'); } }, { label: 'Cancelar' }] }) }] });
  }
  function other() {
    openSheet({ title: 'Adicionar serviço', html: '<p>Funciona com qualquer serviço que ofereça um endereço <b>MCP remoto</b>. Procure por “MCP” na ajuda do serviço.</p><label class="fl" for="cx-u">Endereço</label><input id="cx-u" class="field" type="url" inputmode="url" placeholder="https://mcp.exemplo.com/mcp" autocapitalize="none" autocomplete="off" spellcheck="false"><label class="fl" for="cx-n">Nome</label><input id="cx-n" class="field" maxlength="30" placeholder="Como você vai chamar" autocomplete="off"><label class="fl" for="cx-k">Chave, se ele pedir</label><input id="cx-k" class="field" type="password" placeholder="Opcional" autocomplete="off"><p class="fine">Adicione só serviços em que você confia: eles recebem o que a IA mandar e influenciam as respostas dela.</p>',
      actions: [{ label: 'Conectar', kind: 'primary', keep: true, onClick: () => { const u = $('#cx-u').value.trim(), n = $('#cx-n').value.trim(), key = $('#cx-k').value.trim(); if (!/^https:\/\/\S+\.\S+/i.test(u)) { toast('O endereço precisa começar com https://'); return; } wait({ name: n || 'serviço', auth: key ? '' : 'conta' }, 'Conectando…'); busy = ''; N.raw({ a: 'connCustom', url: u, name: n, key }); } }] });
  }

  /* ---------- vozes da ElevenLabs para o estúdio de vídeo ---------- */
  function voices(cb) { if (vozes) { cb({ list: vozes }); return; } vozCb = cb; N.post({ a: 'elevenVoices' }); }
  return { render, open, connect: id => open(id), set(d) { list = d.list || []; render(); const s = $('#conn-s'); if (s) { const n = list.filter(k => k.linked); s.textContent = n.length ? n.map(k => k.name).join(', ') : 'ElevenLabs, Notion, Zapier e outros'; } }, done, voices, gotVoices(d) { if (d.list) vozes = d.list; const f = vozCb; vozCb = null; if (f) f(d); }, has: id => { const k = get(id); return !!k && k.linked && k.on && !k.broken; }, forget() { vozes = null; } };
};
