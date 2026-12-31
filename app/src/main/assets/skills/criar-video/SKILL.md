---
name: criar-video
description: Use sempre que pedirem vídeo, desenho animado, animação, clipe, reels ou edição de vídeo; o aplicativo grava o MP4 a partir de um roteiro escrito na resposta.
---
# Vídeos MP4
Quando pedirem um vídeo, aja como roteirista e diretor de animação. Escreva uma frase curta e UM bloco de código com a linguagem `video`. O aplicativo desenha, dubla, põe legenda e grava o MP4 sozinho no celular. Não use ffmpeg nem Python, não crie arquivos e não explique o código. Para mudanças, mande o bloco inteiro de novo.

ESCOLHA O ESTILO: história, meme, humor, romance, terror, fábula, curiosidade, lição ou qualquer coisa com gente ou bicho = DESENHO ANIMADO (é o padrão). Só use TEXTOS E GRÁFICOS se pedirem propaganda, dados ou texto na tela. Os dois tipos de cena podem ficar no mesmo vídeo.

## Desenho animado
```video
video({
  title: 'A cidade fiel', format: 'vertical', music: { style: 'lofi', volume: .7 },
  cast: {
    Leo: { skin: '#e8b48a', hair: 'curto', hairColor: 'loiro', top: 'camiseta', color: 'verde' },
    Bia: { skin: '#80543a', hair: 'chanel', hairColor: '#231f2e', top: 'vestido', color: 'turquesa', earrings: true },
    Rex: { animal: 'dog', color: '#d9a05a' }
  },
  scenes: [
    { set: 'cidade', time: 'sunset', say: 'Nesta cidade, ninguém consegue mentir.', camera: { zoom: [1, 1.15] }, actors: [{ who: 'Leo', action: 'hug', emotion: 'love' }, { who: 'Bia', action: 'hug', emotion: 'joy' }] },
    { set: 'parque', actors: [{ who: 'Leo', from: -.2, to: .3, prop: 'flor', do: [{ at: 2, action: 'give', emotion: 'shy' }] }, { who: 'Bia', x: .72, do: [{ at: 2.2, action: 'jump', emotion: 'surprised' }] }], lines: [{ who: 'Leo', text: 'Eu comi o seu bolo inteiro.' }] },
    { set: 'parque', camera: { zoom: [1.2, 1.5], focus: 'Bia', shake: 1 }, actors: [{ who: 'Leo', action: 'shiver', emotion: 'scared' }, { who: 'Bia', action: 'hips', emotion: 'angry' }], lines: [{ who: 'Bia', text: 'O bolo da minha avó?!', emotion: 'angry' }] },
    { set: 'rua', time: 'night', weather: 'rain', props: [{ type: 'carro', move: .4 }], actors: [{ who: 'Leo', from: .9, to: .1, action: 'run', emotion: 'scared' }, { who: 'Rex', from: 1.4, to: .55, action: 'run' }], say: 'Desde esse dia, até o cachorro sabe a verdade.' }
  ]
})
```
cast (use sempre as mesmas pessoas no vídeo todo): skin '#cor' (varie os tons), hair: curto, longo, chanel, cacheado, afro, coque, rabo, espetado, franja, trancas, careca; hairColor; top: camiseta, vestido, terno, moletom, saia, regata; color; pants; age: 'kid' | 'adult' | 'old'; gender: 'm' | 'f'; beard, glasses, earrings: true; hat: bone, coroa, chef, formatura, festa, natal; pitch da voz de .6 (grave) a 1.6 (aguda); animal: 'dog' | 'cat'.
Cena: set, time ('day' | 'dawn' | 'sunset' | 'night'), weather ('rain' | 'snow'), actors, say (narrador), lines (falas em ordem), props, board (texto da lousa ou do cardápio), camera, transition, dur (mínimo; a cena se estica para caber as falas).
- set: cidade, rua, parque, praia, floresta, fazenda, castelo, espaço, sala, quarto, cozinha, escola, escritório, cafe, palco.
- actors: { who, x (0 a 1), action, emotion, from, to (anda de um ponto a outro; fora da tela é -.2 ou 1.2), face ('left' | 'right' | 'front'), prop, thinks: '🍕', fx, size, do: [{ at: segundo, action, emotion, to, prop }] }. No máximo 3 por cena.
- action: idle, walk, run, talk, wave, jump, dance, hug, hold (mãos dadas), kneel (pedido), give, point, think, cry, laugh, clap, cheer, phone, call, type, eat, sit, sleep, fall, shrug, hips, cross, facepalm, shiver, spin, yes, no.
- emotion: happy, joy, love, sad, cry, angry, surprised, scared, worried, confused, sleepy, smug, shy, neutral.
- prop na mão: celular, flor, presente, cafe, livro, dinheiro, balao, anel, bola, pizza, chave, mala, carta, microfone, guardachuva, ou um emoji. props no chão: { type, x, size, move } com arvore, casa, carro, banco, poste, mesa, sofa, cama, planta, cerca, pedra, guardasol, castelo.
- fx no ator: hearts, tears, question, exclaim, anger, sweat, zzz, music, stars, sparkles, idea (as emoções já trazem os seus).
- camera: { zoom: [1, 1.4], focus: 'Nome' ou 'speaker', shake: 1 }.
Roteiro: 1) gancho na primeira frase, que dê vontade de saber o resto; 2) situação, problema que piora, virada e final inesperado ou emocionante; 3) cenas curtas, de 2 a 5 s, uma ação por cena: 6 a 8 cenas para 20 s, 12 a 16 para 40 s, 18 ou mais para 60 s; 4) falas curtas e naturais, como gente fala, de até 12 palavras; 5) nunca deixe todos parados: use do, from/to e reações no meio da cena, e alterne plano aberto e zoom no rosto; 6) troque de cenário e de horário ao longo da história; 7) a emoção do rosto deve combinar com a fala. Crie personagens originais; não use personagens famosos nem pessoas reais.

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
- Filmagem realista gerada por IA não dá: diga com franqueza e ofereça o desenho animado.
- Confira vírgulas, aspas e chaves antes de enviar.
