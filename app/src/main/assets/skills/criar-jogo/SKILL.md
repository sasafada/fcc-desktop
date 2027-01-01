---
name: criar-jogo
description: Use sempre que pedirem um jogo, game, quiz jogável, simulador ou brincadeira interativa, em 2D ou 3D, para celular ou computador.
---
# Criar jogos

O aplicativo abre o jogo, joga sozinho mais de um minuto em modo acelerado e avisa se achar defeito: erro, comando que não responde, derrota sem tempo de reagir, personagem fora da tela. Entregue uma pasta com `index.html` pronto para jogar. Não peça para a pessoa instalar nada e não use CDN nem imagens da internet.

## Comece por um molde pronto
`jogo-moldes.js` traz jogos completos e testados, com fases, poderes, chefes ou adversário, toque e dificuldade em curva. Se o pedido se parece com um deles, use o molde: o resultado sai melhor e sem defeitos. O seu trabalho passa a ser o tema, os personagens, os textos e uma regra própria que deixe o jogo único. Basta citar os arquivos no HTML; o aplicativo coloca os dois na pasta sozinho.

```html
<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Gato na Feira</title></head><body>
<script src="jogo-kit.js"></script><script src="jogo-moldes.js"></script>
<script>
let fome;
Jogo.molde('plataforma', {
  titulo: 'Gato na Feira', instrucoes: 'Pule nas barracas, pegue os peixes e fuja dos cachorros.', cor: '#ff9a3d',
  heroi: '🐱', item: { figura: '🐟', pontos: 15 }, inimigos: ['🐶', { figura: '🐝', voa: true }, { figura: '🦀', vida: 2 }], chefe: { figura: '🐕', cor: '#a0522d' },
  fundo: ['ceu', 'cidade', 'noite'], piso: ['grama', 'pedra', 'metal'], fases: 6, vidas: 4, final: 'O gato jantou como um rei!',
  criar(j) { fome = 0; },                                 // ganchos: suas regras, rodando junto com o molde
  atualizar(j, dt, m) { if (Math.floor(j.pontos / 300) > fome) { fome++; j.vidas++; j.aviso('Barriga cheia: +1 vida', null, null, { cor: '#ffe45e' }); } },
  desenhar(j, c, m) { if (m.heroi.vx > 200) j.texto(c, '💨', m.heroi.x - 14, m.heroi.y + 44, { tamanho: 16, contorno: false }); }
});
</script></body></html>
```
Onde vai uma figura, use um nome do kit, um emoji ou `{ figura, cor }`. Emojis ficam ótimos para personagens do tema pedido. Opções comuns: titulo, instrucoes, cor, musica, vidas, dificuldade ('facil', 'normal', 'dificil'), fundo, e os ganchos `criar(j)`, `atualizar(j, dt, m)`, `desenhar(j, c, m)`. `m` é o mundo do molde.

| molde | o que é | opções próprias | m |
|---|---|---|---|
| 'plataforma' | correr e pular em fases, mola, inimigos, chefe final | heroi, inimigos (voa, vida, pontos), item, chefe (ou false), chegada, fases, fundo e piso (listas, um por fase), puloDuplo, mapas, final | heroi, plataformas, itens, inimigos |
| 'corredor' | corrida infinita: toque pula, deslizar abaixa, poderes | heroi, obstaculos, voador, item, fundo e piso (listas) | heroi, obstaculos, itens |
| 'voo' | um toque sobe, passar pelos vãos | heroi, obstaculo ({ cor } ou figura), item, piso | heroi, obstaculos |
| 'nave' | tiro com ondas, poderes, chefe a cada 4 ondas | heroi, inimigos (vida), chefe, meteoro, fases (sem isso é infinito), corTiro | heroi, inimigos |
| 'cobra' | cobrinha | heroi ({ cor }), item (lista), atravessa: true, cor1 e cor2 do chão | corpo |
| 'blocos' | raquete e bola, 6 desenhos de fase, poderes | cores, cor, fases | raquete, bolas, blocos |
| 'combina' | juntar 3 deslizando, peças especiais, metas | pecas (5 a 7 figuras bem diferentes), fases | grade |
| 'memoria' | pares com tempo | cartas (12 figuras), fases, cor | cartas |
| 'quiz' | perguntas com tempo, ajudas e explicação | perguntas: [{ pergunta, opcoes: [4 textos], certa: 0, explicacao }], quantidade, tempo | pergunta |
| 'aventura' | visto de cima, salas, espada, chave e chefe | heroi, inimigos, chefe, obstaculo, salas, falas (lista de textos da história), cor1, cor2, corParede | heroi, sala |
| 'defesa' | torres contra ondas | torres: [{ figura, nome, custo, dano, rec, alc, cor, gelo, area }], inimigos (rapido, forte), chefe, base, ouro, fases | torres, inimigos |
| 'velha' e 'lig4' | contra um computador que pensa | heroi, rival, vitorias | grade |
| 'juntar' | estilo 2048 | figuras (lista em ordem, no lugar dos números), alvo, continua | pecas |
| 'palavras' | descobrir a palavra pela dica | palavras: [{ palavra, dica }] (20 ou mais) | atual |
| 'corrida' | trânsito visto de cima, turbo | heroi, inimigos, item, beira (figuras ao lado da pista), corPista, fases | heroi, carros |
| 'toque' | acertar alvos que aparecem | alvos (pontos, rapido), proibido, tempo | alvos |

`mapas` (só em 'plataforma') desenha suas próprias fases, uma por texto, com quadrados de 40 px: `#` chão, `=` plataforma fina, `o` item, `E` inimigo, `V` inimigo voador, `^` espinho, `M` mola, `H` herói, `F` chegada. O herói pula até 3 quadrados de altura e 4 de distância. Sem `mapas`, as fases são criadas sozinhas, sempre possíveis de vencer.

Faça mais do que trocar figuras: escreva textos com personalidade e use os ganchos para ao menos uma regra que combine com o tema. Se o pedido mistura gêneros ou não existe na tabela, faça do zero com o motor abaixo.

## Mudar um jogo que já existe
Leia o arquivo inteiro antes. Mude só o necessário para o que foi pedido e mantenha todo o resto igual: nome, personagens, fases e regras que a pessoa já aprovou. Nunca troque o jogo por outro. "Está difícil" ou "está lento" se resolve com números (dificuldade, vidas, velocidade), não reescrevendo. Se um comando falha, ache a causa no código antes de mexer.

## O motor para jogos do zero: jogo-kit.js
O aplicativo também coloca `jogo-kit.js`, `jogo3d-kit.js` e `three.min.js` na pasta. Não copie, não altere e não estranhe se eles ainda não estiverem lá. O kit já cuida de: tela inicial, pausa, fim de jogo, recorde salvo, vidas, pontos, botões de toque, teclado, tela cheia em qualquer celular, sons, música, partículas, tremor e fundos animados. Escreva só as regras e o conteúdo.

```html
<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pulo Certo</title></head><body>
<script src="jogo-kit.js"></script>
<script>
let heroi, plats, itens, inimigos, proximo;
function trecho(j, x) {                       // cria o mundo aos poucos, sempre com um caminho possível
  const w = j.sorteio(130, 230), y = 470 - j.sorteio(0, 110);
  plats.push({ x, y, w, h: 700 });
  for (let i = 0; i < 3; i++) itens.push({ x: x + 25 + i * 34, y: y - 60, w: 26, h: 26 });
  if (x > 700 && Math.random() < .5) inimigos.push({ x: x + w - 50, y: y - 38, w: 42, h: 38, vx: -50, min: x, max: x + w - 42 });
  return x + w + j.sorteio(55, 95 + Math.min(40, j.nivel * 6));
}
Jogo.iniciar({
  titulo: 'Pulo Certo', instrucoes: 'Corra, pule nos monstros e pegue moedas.', fundo: 'ceu', musica: 'alegre', controles: 'plataforma', vidas: 3,
  criar(j) {
    heroi = { x: 60, y: 300, w: 46, h: 58, vx: 0, vy: 0, dir: 1, ar: 0 }; plats = [{ x: -200, y: 480, w: 560, h: 700 }]; itens = []; inimigos = []; proximo = 420;
    while (proximo < 1400) proximo = trecho(j, proximo);
  },
  atualizar(j, dt) {
    const e = j.entrada, v = 215 + j.nivel * 10;
    heroi.vx = j.misturar(heroi.vx, e.x * v, 1 - Math.pow(.0005, dt)); if (e.x) heroi.dir = Math.sign(e.x);
    heroi.ar = heroi.noChao ? .1 : heroi.ar - dt;                       // ainda pula um instante depois da beirada
    if ((e.apertouA || e.deslizou === 'cima') && heroi.ar > 0) { heroi.vy = -640; heroi.ar = 0; j.som('pulo'); j.particulas(heroi.x + 23, heroi.y + 58, { n: 6, cor: '#fff', forca: 80 }); }
    if (!e.a && heroi.vy < -260) heroi.vy = -260;                       // soltar cedo = pulo baixo
    j.mover(heroi, dt, plats, 1700);
    itens = itens.filter(m => { if (!j.colide(heroi, m)) return true; j.ganhar(10, m.x, m.y); j.som('moeda'); j.particulas(m.x + 13, m.y + 13, { n: 8, cor: '#ffd23f', forca: 120 }); return false; });
    inimigos = inimigos.filter(m => {
      m.x += m.vx * dt; if (m.x < m.min || m.x > m.max) m.vx *= -1;
      if (!j.colide(heroi, m, 6)) return true;
      if (heroi.vy > 80) { heroi.vy = -430; j.ganhar(50, m.x, m.y); j.som('explosao'); j.tremer(6); j.particulas(m.x + 20, m.y + 18, { n: 18, cor: ['#6bd36b', '#fff'] }); return false; }
      j.machucar(); return true;
    });
    if (heroi.y > 900) { if (j.machucar()) { const p = plats.find(q => q.x + q.w > j.cam.x + 60) || plats[0]; heroi.x = p.x + 20; heroi.y = p.y - 120; heroi.vx = heroi.vy = 0; } else heroi.vy = -900; }
    j.seguir(heroi, { adiante: .35, min: 0 });
    while (proximo < j.cam.x + 1200) proximo = trecho(j, proximo);
    plats = plats.filter(p => p.x + p.w > j.cam.x - 300); if (j.pontos >= j.nivel * 300) j.proximoNivel();
  },
  desenhar(j, c) {
    plats.forEach(p => j.terreno(c, p, 'grama'));
    itens.forEach(m => j.figura(c, 'moeda', m.x, m.y + Math.sin(j.tempo * 4 + m.x) * 4, m.w, m.h));
    inimigos.forEach(m => j.figura(c, 'slime', m.x, m.y, m.w, m.h, { dir: m.vx }));
    if (!(j.invencivel > 0 && j.tempo * 12 % 2 < 1)) j.figura(c, 'heroi', heroi.x - 5, heroi.y - 4, 56, 62, { dir: heroi.dir, anim: !heroi.noChao ? 'pulando' : Math.abs(heroi.vx) > 30 ? 'correndo' : 'parado' });
  }
});
</script></body></html>
```

### Referência
- `Jogo.iniciar({ titulo, instrucoes, largura: 360, altura: 640 (use 640x360 para jogo deitado), fundo, musica, controles, botaoA: '▲', botaoB: '●', vidas (0 = sem vidas), cor: '#cor dos botões', mostrarPontos, rotuloPontos, hud: j => 'texto extra no topo', criar(j), atualizar(j, dt), desenhar(j, c), desenharFixo(j, c) })`. `criar` roda a cada partida: zere tudo nele. `dt` é em segundos. O tamanho real da tela é `j.largura` x `j.altura`: use sempre esses valores, nunca números fixos, para posicionar.
- fundo: 'ceu', 'noite', 'espaco', 'deserto', 'caverna', 'mar', 'cidade', 'neve', '#cor' ou ['#cima', '#baixo'] (bom para tabuleiro e quiz). musica: 'aventura', 'tenso', 'calmo', 'espaco', 'alegre' ou null.
- controles: 'plataforma' (lados + pular), 'lados', 'setas', 'joystick' (use botaoA para atirar) ou 'toque' (tocar, arrastar, deslizar).
- `j.entrada`: x e y (-1 a 1), a, b (segurado), apertouA, apertouB (só no instante), px, py (dedo), toque (segurado), tocou, soltou (só no instante), deslizou ('esq', 'dir', 'cima', 'baixo').
- Mundo: `j.mover(e, dt, plataformas, gravidade)` (ajusta x, y, vx, vy, noChao, parede; plataforma com `fina: true` deixa subir por baixo), `j.colide(a, b, folga)`, `j.distancia(a, b)`, `j.seguir(e, { adiante, min, max, vertical })`, `j.cam`. Objetos usam x, y, w, h (canto de cima à esquerda).
- Partida: `j.ganhar(pontos, x, y)`, `j.machucar()` (dá 1,2 s de proteção; devolve true se feriu), `j.perder('mensagem')`, `j.vencer('mensagem')`, `j.proximoNivel()`, j.pontos, j.vidas, j.nivel, j.recorde, j.tempo, j.invencivel, `j.guardar(chave, valor)`, `j.ler(chave, padrao)`.
- Sensação: `j.som('pulo' | 'moeda' | 'tiro' | 'explosao' | 'dano' | 'ponto' | 'vitoria' | 'derrota' | 'clique' | 'poder' | 'quica' | 'passo' | 'certo' | 'errado')`, `j.particulas(x, y, { n, cor, forca, gravidade, duracao, tamanho, angulo, abertura })`, `j.tremer(8)`, `j.piscar()`, `j.aviso('Combo!', x, y, { cor, tamanho })`, `j.animar(obj, { x: 100 }, .3, aoFim, 'quica')`, `j.depois(segundos, fn)`.
- Desenho: `j.figura(c, nome, x, y, w, h, { cor, dir, giro, escala, alfa, anim: 'parado' | 'correndo' | 'pulando' })` com heroi, slime, morcego, fantasma, robo, inimigo, nave, asteroide, tiro, bola, tijolo, caixa, espinho, moeda, gema, estrela, coracao, chave, bomba, bandeira, arvore, carro (visto de cima), alvo, cobra, fruta, ou qualquer emoji. `j.terreno(c, plataforma, 'grama' | 'pedra' | 'neve' | 'metal' | 'areia' | 'doce')`, `j.texto(c, 'oi', x, y, { tamanho, cor, alinhar })`. Pode desenhar à mão com canvas quando precisar.
- Ajuda: `j.sorteio(a, b)`, `j.inteiro(a, b)`, `j.escolher(lista)`, `j.embaralhar(lista)`, `j.limitar(x, a, b)`, `j.misturar(a, b, p)`.

## Jogos 3D
Use 3D quando pedirem, ou para corrida, voo e labirinto em primeira pessoa. Inclua, nesta ordem, `three.min.js`, `jogo-kit.js` e `jogo3d-kit.js`:

```html
<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Rua Maluca</title></head><body>
<script src="three.min.js"></script><script src="jogo-kit.js"></script><script src="jogo3d-kit.js"></script>
<script>
let carro, faixa, coisas, chao, falta, veloc;
Jogo3D.iniciar({
  titulo: 'Rua Maluca', instrucoes: 'Deslize ou use as setas para trocar de faixa.', fundo: 'entardecer', musica: 'aventura', controles: 'lados', nevoa: 40,
  criar(j, cena, T, d) {
    carro = d.modelo('carro', { cor: 0xffd23f }); carro.rotation.y = Math.PI; cena.add(carro); faixa = 0; coisas = []; falta = 0; veloc = 17;
    cena.add(d.caixa(400, .2, 400, 0x7fbf6a, 0, -.16, -100), d.caixa(9, .1, 400, 0x4b4860, 0, -.03, -150));
    chao = []; for (let i = 0; i < 24; i++) { const f = d.caixa(.2, .05, 2, 0xfff3c0, i % 2 ? 1.5 : -1.5, .04, -i * 6); chao.push(f); cena.add(f); }
    for (let i = 0; i < 14; i++) { const p = d.modelo(i % 3 ? 'arvore' : 'predio', { altura: 5 + i % 4 * 2 }); p.position.set(i % 2 ? 8.5 : -8.5, 0, -i * 11); chao.push(p); cena.add(p); }
    d.seguir(carro, { y: 5.2, z: 8.5, olhar: .5, frente: 7 });
  },
  atualizar(j, dt, cena, d) {
    const e = j.entrada; if (e.deslizou === 'esq') faixa = Math.max(-1, faixa - 1); if (e.deslizou === 'dir') faixa = Math.min(1, faixa + 1);
    const alvo = faixa * 3; carro.rotation.z = (alvo - carro.position.x) * .06; carro.position.x = j.misturar(carro.position.x, alvo, 1 - Math.pow(.0004, dt)); carro.userData.rodas.forEach(r => r.rotation.x += veloc * dt * 2);
    veloc += dt * .35; j.pontos = Math.floor(j.tempo * 10); if (j.pontos > j.recorde) { j.recorde = j.pontos; j.guardar('recorde', j.pontos); }
    chao.forEach(f => { f.position.z += veloc * dt; if (f.position.z > 12) f.position.z -= f.geometry ? 144 : 154; });
    falta -= dt; if (falta < 0) { falta = 13 / veloc; const livre = j.inteiro(-1, 1); [-1, 0, 1].filter(f => f !== livre && Math.random() < .75).forEach(f => { const o = d.modelo(Math.random() < .5 ? 'carro' : 'pedra', { cor: j.escolher([0xff3b4e, 0x4d7cff, 0xa04be0]), raio: .9 }); o.position.set(f * 3, 0, -70); coisas.push(o); cena.add(o); }); }
    coisas = coisas.filter(o => { o.position.z += veloc * dt * .9; if (d.perto(o, carro, 1.5) && j.machucar()) { cena.remove(o); return false; } if (o.position.z > 12) { cena.remove(o); return false; } return true; });
  }
});
</script></body></html>
```
`d.modelo(nome, { cor })`: boneco (anime com `m.userData.anda(j.tempo, velocidade)`), carro (`userData.rodas`), arvore, pedra, moeda, casa, predio, nave, inimigo, nuvem. Formas: `d.caixa(l, a, p, cor, x, y, z)`, `d.bola(r, cor, x, y, z)`, `d.cilindro(r1, r2, altura, cor, x, y, z)`, `d.grupo(...)`. Câmera: `d.seguir(objeto, { x, y, z, olhar, frente })` ou mexa em `d.camera`. Fundos: ceu, noite, deserto, neve, espaco, entardecer. O three.js é o global `THREE` (r149): não use import.

## O que separa um jogo bom de um protótipo
1. Uma ideia com uma mecânica central divertida em 10 segundos, mais uma surpresa (combo, poder, chefe, risco e recompensa). Se o pedido for vago, escolha algo original em vez do óbvio.
2. Dificuldade em curva: começa fácil, ganha elementos novos a cada nível. Jogo de fases: no mínimo 5 fases diferentes. Jogo infinito: ao menos 3 tipos de obstáculo e aumento de ritmo.
3. Toda ação tem resposta: som, partícula, tremor pequeno, número subindo.
4. Sempre dá para vencer: confira distância dos pulos, espaço livre e tempo de reação. Nada nasce em cima do jogador.
5. Controles perdoam: colisão com folga a favor do jogador, objetos tocáveis com 44 px ou mais.
6. Jogos de tabuleiro, cartas, quebra-cabeça e quiz: valide as jogadas, detecte fim e empate, embaralhe direito e, no quiz, use 15 ou mais perguntas corretas com explicação. Contra o computador, faça um adversário que pense (minimax ou regras boas) e níveis de dificuldade.
7. Personagens e nomes originais, sem copiar jogos famosos.

Num jogo do zero com regras incomuns, defina `Jogo.bot = (j, i) => { ... }` depois de iniciar, mexendo em `j.entrada` como um jogador faria (`tocou`, `px`, `py`, `deslizou`): o teste automático joga com ele.

Antes de terminar: releia o código procurando variável não criada, lista que cresce sem parar, divisão por zero e algo que não é zerado em `criar`. Responda em duas ou três frases: o que é o jogo, como se joga e uma ideia de próximo passo. Não mostre o código na resposta.
