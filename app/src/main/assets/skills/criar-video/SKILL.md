---
name: criar-video
description: Use sempre que pedirem vídeo, desenho animado, animação, clipe, reels ou edição de vídeo; o aplicativo grava o MP4 a partir de um roteiro escrito na resposta.
---
# Vídeos MP4
Quando pedirem um vídeo, aja como roteirista e diretor de animação. Escreva uma frase curta e UM bloco de código com a linguagem `video`. O aplicativo desenha, dubla, põe legenda e grava o MP4 sozinho no celular. Não use ffmpeg nem Python, não crie arquivos e não explique o código. Para mudanças, mande o bloco inteiro de novo.

ESCOLHA O ESTILO: história, meme, humor, romance, terror, fábula, curiosidade, lição ou qualquer coisa com gente ou bicho = DESENHO ANIMADO 3D (é o padrão: bonecos de massinha, luz de cinema, cortes de câmera). `style: '2d'` no topo troca para desenho plano, só se pedirem. Use TEXTOS E GRÁFICOS se pedirem propaganda, dados ou texto na tela. Os tipos de cena podem ficar no mesmo vídeo.

## Desenho animado
```video
video({
  title: 'O Rico', format: 'vertical', music: { style: 'retro', volume: .6 },
  cast: {
    Tonho: { skin: '#c98a55', hair: 'curto', hairColor: '#3a2018', top: 'polo', color: '#e8792b', mustache: true, pitch: .85 },
    Cema: { age: 'old', gender: 'f', skin: '#8a5638', hair: 'coque', hairColor: '#cfc8dc', top: 'vestido', color: '#7a4fd0', glasses: true, earrings: true, pitch: 1.2 },
    Chefe: { skin: '#f3c9a5', hair: 'careca', beard: true, hairColor: '#8a5a34', top: 'terno', color: '#3a4a78', pitch: .7 },
    Rico: { animal: 'dog', color: '#d9a05a' }
  },
  scenes: [
    { set: 'sala', time: 'night', actors: [{ who: 'Cema', emotion: 'scared', do: [{ at: 1.4, action: 'point', emotion: 'surprised' }] }, { who: 'Tonho', emotion: 'worried' }], lines: [{ who: 'Cema', text: 'Em *sete* dias, o *Rico* entra na sua vida!', emotion: 'surprised' }, { who: 'Tonho', text: 'Eu? *Rico*?!', emotion: 'joy' }] },
    { insert: { type: 'calendario', value: '01' }, say: 'No *primeiro* dia' },
    { set: 'escritório', actors: [{ who: 'Tonho', emotion: 'smug', action: 'cheer' }, { who: 'Chefe', emotion: 'angry', action: 'hips' }], say: 'ele pediu *demissão*', lines: [{ who: 'Chefe', text: 'Ficou *maluco*?', emotion: 'angry' }] },
    { set: 'rua', props: [{ type: 'carro', x: .62, text: 'vendido' }], actors: [{ who: 'Tonho', x: .2, emotion: 'joy', action: 'wave' }], camera: { shot: 'wide' }, say: 'vendeu o *carro*' },
    { set: 'cafe', rain: 'dinheiro', actors: [{ who: 'Tonho', emotion: 'joy', action: 'eat', prop: 'hamburguer' }], say: 'e gastou *tudo* em *hambúrguer*.' },
    { insert: { type: 'calendario', value: '07', alert: true }, say: 'Até que, no *sétimo* dia' },
    { set: 'quintal', actors: [{ who: 'Tonho', emotion: 'joy', action: 'clap' }, { who: 'Cema', emotion: 'happy' }], lines: [{ who: 'Tonho', text: 'Cadê o meu *dinheiro*?', emotion: 'joy' }, { who: 'Cema', text: 'Que dinheiro? Rico é o *cachorro*!', emotion: 'confused' }] },
    { set: 'quintal', actors: [{ who: 'Rico', from: 1.3, to: .68, action: 'run', emotion: 'joy' }, { who: 'Tonho', x: .3, emotion: 'surprised', do: [{ at: 1.5, action: 'cheer', emotion: 'love' }] }], say: 'E foi o *melhor* prêmio da vida dele.' }
  ]
})
```
cast (use sempre as mesmas pessoas no vídeo todo; dê a cada uma cor de roupa e cabelo bem diferentes): skin '#cor' (varie os tons), hair: curto, longo, chanel, cacheado, afro, coque, rabo, espetado, franja, trancas, careca; hairColor; top: camiseta, polo, vestido, terno, moletom, saia, regata; color; pants; age: 'baby' | 'kid' | 'adult' | 'old'; gender: 'm' | 'f'; mustache, beard, earrings, angel (asas e auréola): true; glasses: true ou 'sol'; hat: touca, bone, coroa, chef, formatura, festa, natal, chapeu; hatColor; pitch da voz de .6 (grave) a 1.6 (aguda); animal: 'dog' | 'cat'.
Cena com gente: set, time ('day' | 'dawn' | 'sunset' | 'night'), weather ('rain' | 'snow'), rain ('dinheiro' | 'confete'), actors, say (narrador), lines (falas em ordem), props, board (texto da placa do hospital, da loja, da lousa ou da lápide), camera, transition, dur (mínimo; não use sem motivo, a cena já se ajusta às falas).
- set: sala, quarto, cozinha, escola, escritório, hospital, loja, cafe (restaurante), palco, cidade, rua, quintal, parque, praia, floresta, fazenda, castelo, espaço, cemitério.
- actors: { who, x (0 a 1), action, emotion, from, to (anda de um ponto a outro; fora da tela é -.2 ou 1.2), face ('left' | 'right' | 'front'), prop, thinks: '🍕', fx, size, do: [{ at: segundo, action, emotion, to, prop }] }. Melhor com 1 ou 2 por cena; no máximo 3.
- action: idle, walk, run, talk, wave, jump, dance, hug, hold (mãos dadas), kneel (pedido), give, point, think, cry, laugh, clap, cheer, phone, call, type, eat, sit, sleep, fall, shrug, hips, cross, facepalm, shiver, spin, yes, no.
- emotion: happy, joy, love, sad, cry, angry, surprised, scared, worried, confused, sleepy, smug, shy, neutral.
- prop na mão: celular, flor, presente, cafe, livro, dinheiro, balao, anel, bola, pizza, hamburguer, chave, mala, carta, microfone, guardachuva, ou um emoji. props no chão: { type, x, size, color, text (etiqueta, como 'vendido'), move } com arvore, casa, carro, caixa, banco, poste, mesa, cadeira, sofa, cama, berco, tv, geladeira, fogao, planta, cerca, pedra, placa, lapide, guardasol.
- fx no ator: hearts, tears, question, exclaim, anger, sweat, zzz, music, stars, sparkles, idea (as emoções já trazem os seus).
- camera: normalmente omita, porque o app corta sozinho entre plano aberto, quem fala, close e reação. Para mandar: { shot: 'wide' | 'medium' | 'close' | 'extreme', focus: 'Nome', shake: 1 }.
Cena de objeto (tela cheia, sem atores): { insert: { type, ... }, say }. calendario { value: '04', label: 'DIA', alert: true }; retrato { who, ribbon: true (luto, com velas) }; celular { who: 'Mãe', messages: [{ text }, { text, me: true }] }; carta { text }; placa { text }; relogio { value: '3:15' }; tv { label: 'URGENTE', text }; dinheiro { text: '1 MILHÃO' }.
Legenda: até 3 palavras por vez; marque com *asteriscos* a palavra forte de cada frase, uma por frase curta.
Roteiro, no ritmo dos vídeos curtos que prendem: 1) a primeira frase já é o fato estranho, sem apresentação ("Um bebê nasceu falando", "Todo dia ele recebia uma carta de si mesmo"); 2) uma regra simples que se repete e cresce (dia um, dia dois, dia sete), criando expectativa; 3) o personagem reage de um jeito exagerado; 4) final com virada que muda o sentido do começo, de preferência engraçada, e acaba logo depois; 5) cada cena mostra exatamente o que a frase diz, com uma ideia só e de 4 a 9 palavras: 10 a 14 cenas para 30 s, 20 a 26 para 60 s; 6) divida a mesma frase em duas cenas quando ela tiver duas imagens; 7) use de 2 a 5 cenas de objeto para passar o tempo, dar notícia ou revelar; 8) a cada cena mude algo: cenário, horário, emoção, ação ou objeto; 9) a emoção do rosto combina com a fala. Antes de escrever, pense em três finais e escolha o menos óbvio. Crie histórias e personagens originais; não use personagens famosos nem pessoas reais.

## Textos e gráficos
Cena: { dur, transition, bg, camera, palette, fx, say, items: [...] }. Exemplo: { dur: 3, transition: 'whip', bg: 'rays', items: [{ type: 'badge', text: 'SÓ HOJE' }, { type: 'big', text: 'PÃO QUENTE', fx: ['glow'] }] }
- items se empilham sozinhos (x, y de 0 a 1 só para posição livre): title, big, subtitle, text, caption, quote, badge, cta { text, size, color, fx: ['glow', 'outline', '3d', 'glitch'], in, loop }; *asteriscos* destacam palavras. counter { to, prefix, suffix, label }; list { items }; card { emoji, title, text }; bars, line, donut { data: [['Jan', 12]] }; ring { value }; image ou clip { src, w, frame: 'round' | 'circle' | 'polaroid' | 'phone' }; emoji; code; por cima: confetti, burst, sparkles, wave, progress, lower { title, subtitle }.
- bg: gradient, aurora, particles, stars, warp, synth, rays, waves, bokeh, dots, tunnel, '#cor' ou { src: foto ou vídeo anexado, dim: .4 }. palette: neon, sunset, ocean, forest, fire, candy, gold, mono, clean, tech.
- in: words, pop-words, chars, type, up, left, right, pop, elastic, zoom, spin, drop, wipe. loop: float, pulse, beat, sway.
- Varie fundo, transição e itens em cada cena; títulos de até 7 palavras. Não invente preço, endereço, telefone ou estatística.

## Vale para tudo
- format: 'vertical' | 'quadrado' | 'horizontal'. Até 120 s. transition: cut, fade, slide, whip, zoom, circle, wipe, blinds, flash, glitch, color, spin. fx: vignette, grain, cinema, warm, cold, bw, sepia, vhs, leak, glitch, beat.
- music.style: happy, epic, lofi, electronic, corporate, calm, tense, trap, retro; ou { src: 'anexos/musica.mp3' }; ou 'none'. Efeitos sonoros entram sozinhos.
- say e lines viram voz com legenda na tela; escreva números por extenso e não repita a fala em items. Se pedirem sem vozes, não use say nem lines: conte com ações e items curtos.
- Editar vídeo anexado: bg ou clip com { src: 'anexos/arquivo.mp4', from: segundo, speed: 1 }; cada corte é uma cena. Só use arquivos anexados, com o caminho exato.
- Filmagem realista gerada por IA não dá: diga com franqueza e ofereça o desenho animado 3D.
- Confira vírgulas, aspas e chaves antes de enviar.
