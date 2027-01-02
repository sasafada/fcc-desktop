---
name: criar-mundo
description: Use quando pedirem um mundo de blocos, jogo de minerar e construir, sobrevivência em mundo aberto, jogo no estilo Minecraft, ou qualquer mudança em um jogo que já usa mundo-kit.js.
---
# Criar mundos de blocos

O motor `mundo-kit.js` já faz o jogo inteiro: mundo infinito em 3D com biomas, cavernas, minérios, vilas, ruínas e masmorras; quebrar e colocar blocos; mochila, receitas, bancada, fornalha e baús; fome, vida, armadura e ferramentas; criaturas, chefes, aldeões com trocas; água, lava, plantações, explosões; dia e noite; missões; som; toque e teclado; salvar sozinho. **Você não programa nada disso. Você descreve o que este mundo tem de único.**

O aplicativo coloca os arquivos na pasta, abre o jogo, joga sozinho e avisa se algum nome estiver errado. Nunca leia, copie ou altere `mundo-kit.js` e `three.min.js`, nem estranhe se eles não estiverem lá. Entregue uma pasta com `index.html`:

```html
<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ilha do Trovão</title></head><body>
<script src="three.min.js"></script><script src="mundo-kit.js"></script>
<script>
Mundo.criar({
  titulo: 'Ilha do Trovão', instrucoes: 'Junte pó de trovão, forje a espada e derrote o dragão Zuko.',
  terreno: { tipo: 'ilhas', minerios: { pedra_trovao: { quantidade: 6, de: 8, ate: 45, veio: 5 } },
    biomas: { tropical: {}, floresta_roxa: { nome: 'Floresta roxa', temp: .1, umid: .4, altura: 3, relevo: 8, tinta: '#a06ad8', arvores: { gigante: .006 }, plantas: { capim: .1 } } } },
  arvores: { gigante: { tronco: 'tronco_cerejeira', folhas: 'folhas_roxas', altura: [9, 13], copa: 'chapeu' } },
  blocos: {
    pedra_trovao: { nome: 'Pedra de trovão', textura: 'minerio', cor: '#ffe14a', brilho: 8, dureza: 2, ferramenta: 'picareta', nivel: 1, solta: [['po_trovao', 1, 3]] },
    folhas_roxas: { nome: 'Folhas roxas', textura: 'folhas', cor: '#9a5ae0', forma: 'folhas', dureza: .2, som: 'folha', solta: [['maca', 1, 1, .1]] },
    trampolim: { nome: 'Trampolim', textura: 'la', cor: '#ff5fa2', topo: { textura: 'blocado', cor: '#ffffff' }, dureza: .5, aoTocar(m) { m.empurrar(0, 16, 0); m.som('pega'); } },
    altar: { nome: 'Altar do dragão', desenho: ['aaaaaaaa', 'abbbbbba', 'abccccba', 'abcddcba', 'abcddcba', 'abccccba', 'abbbbbba', 'aaaaaaaa'], cores: { a: '#3a2a5a', b: '#6a4ab0', c: '#a07af0', d: '#ffe14a' }, brilho: 10, dureza: 3,
      aoUsar(m, x, y, z) { if (m.tirar('po_trovao', 3)) { m.criatura('zuko', x + 4, y + 4, z); m.titulo('Zuko acordou!'); m.tremer(1); } else m.avisar('O altar pede 3 pós de trovão'); } }
  },
  itens: { po_trovao: { nome: 'Pó de trovão', figura: 'monte', cor: '#ffe14a' }, espada_raio: { nome: 'Espada do raio', figura: 'espada', cor: '#ffe14a', ferramenta: 'espada', nivel: 4, velocidade: 1, dano: 12, dura: 500 } },
  receitas: [{ faz: 'espada_raio', usa: { po_trovao: 6, graveto: 1 }, onde: 'bancada' }, { faz: 'altar', usa: { pedregulho: 4, po_trovao: 4 }, onde: 'bancada' }, { faz: 'trampolim', usa: { '#la': 1, po_trovao: 1 } }],
  criaturas: { zuko: { nome: 'Zuko', corpo: 'dragao', cor: '#5a3ad0', cor2: '#ffe14a', tamanho: 1.8, vida: 180, dano: 5, velocidade: 4, hostil: true, chefe: true, natural: false, solta: [['po_trovao', 5, 9]] },
    tito: { nome: 'Mestre Tito', corpo: 'bipede', pessoa: true, cor: '#4a5ac8', cabelo: '#f0f0f0', natural: false, vida: 20, velocidade: 1, falas: ['O dragão só acorda com pó de trovão.'], trocas: [{ da: ['maca', 2], recebe: ['la_rosa', 2] }] } },
  construcoes: { cabana: { nome: 'Cabana do Tito', onde: [12, 12], base: 'pedregulho', legenda: { t: 'tabua_palmeira', P: 'porta', T: { criatura: 'tito' }, B: { bau: 'do_tito' }, l: 'lampada', v: 'vidro' },
    andares: ['ttttt\nttttt\nttttt\nttttt\nttttt', 'ttttt\ntB.lt\nt.T.t\nt...t\nttPtt', 'tvtvt\nt...t\nv...v\nt...t\nttPtt', 'ttttt\nttttt\nttttt\nttttt\nttttt'] } },
  tesouros: { do_tito: [['tocha', 4, 8], ['maca', 2, 4], ['picareta_madeira', 1, 1]] },
  missoes: [{ titulo: 'Fale com o Tito', texto: 'Ele mora na cabana perto da praia.', falar: 'tito', premio: [['pao', 2]] }, { titulo: 'Pó de trovão', texto: 'Quebre as pedras amarelas.', pegar: 'po_trovao', quantidade: 10 }, { titulo: 'Acorde o dragão', texto: 'Faça o altar, coloque no chão e toque nele.', derrotar: 'zuko', final: 'A ilha está em paz!' }],
  quando: { noite(m) { m.avisar('Trovões ao longe...'); } }
});
</script></body></html>
```

Tudo é opcional: `Mundo.criar({ titulo: 'Meu mundo' })` já é um jogo completo. Nomes usam letras minúsculas, sem acento, com `_`. O que você cria se soma ao que vem de fábrica.

## O que vem pronto (use estes nomes)
- **Blocos**: grama, terra, pedra, pedregulho, areia, cascalho, neve, gelo, argila, musgo, agua, lava, minerio_carvao, minerio_ferro, minerio_ouro, minerio_cristal, tijolo, pedra_lisa, pedra_musgo, vidro, bloco_ferro, bloco_ouro, bloco_cristal, bancada, fornalha, bau, tocha, lampada, porta, cama, dinamite, estante, laje, laje_madeira, cacto, abobora, terra_arada, capim, flor_vermelha, flor_amarela, flor_azul, cogumelo, cogumelo_luz, arbusto_seco, cana, muda, trigo_1 a trigo_3, rocha_eterna; tronco, tabua e folhas (e com _pinheiro, _cerejeira, _palmeira); la_branca, la_vermelha, la_azul, la_amarela, la_verde, la_preta, la_rosa, la_laranja, la_roxa.
- **Itens**: graveto, carvao, pederneira, barra_ferro, barra_ouro, cristal, maca, coco, carne_crua, carne, trigo, sementes, pao, ensopado, maca_dourada, couro, pena, fio, polvora, gosma, flecha, arco, balde, balde_agua, nucleo, mapa_vila; picareta, machado, pa, espada e enxada com _madeira, _pedra, _ferro, _ouro, _cristal; armadura_couro, armadura_ferro, armadura_cristal.
- **Criaturas**: galinha, porco, vaca, ovelha, lobo, aldeao; hostis: sombra, aranha, arqueiro, gosma, faisca (explode); chefe: guardiao. **Biomas**: planicie, floresta, pinhal, neve, deserto, savana, montanha, cerejal, encantado, tropical. **Árvores**: carvalho, pinheiro, cerejeira, palmeira, savana, cacto. **Construções**: vila, ruina, masmorra, templo. Há receitas para tudo isso e 9 missões que ensinam a jogar.
- `#tabua`, `#tronco` e `#la` valem para qualquer tipo, em receitas e missões.

## Campos
- **Geral**: titulo, instrucoes, modo: 'sobrevivencia' | 'criativo' (itens sem fim, voa tocando duas vezes em pular), jogador: { vida: 20, visual: { cor (roupa), cor2 (pele), cabelo } }, itensIniciais: { tocha: 8 }, inicio: 'nome do bioma', ceu: { dia: ['#alto', '#horizonte'], noite: [...] }, nevoa: true, musica: false, receitasDeFabrica: false, criaturasDeFabrica: false.
- **regras**: dificuldade 'pacifico' | 'facil' | 'normal' | 'dificil', gravidade 1, velocidade 4.6, pulo 1.28 (em blocos), dia 720 (segundos), hora (fixa, 0 a 24), criaturas 1 (quantidade), mineracao 1, crescimento 1, fome true, queda true, perderItens false, explosoesQuebram true, voar false.
- **terreno**: tipo 'normal' | 'ilhas' | 'ceu' | 'plano', semente (texto ou número; sem ela cada mundo é diferente), mar 32, montanhas 1, cavernas 1 (0 tira), liquido: 'lava', construcoes: false, minerios: { bloco: { quantidade por pedaço, de, ate (altura, 1 a 90), veio } } (número multiplica um de fábrica; 0 tira), biomas: ['neve', 'pinhal'] ou { nome: {...} } (só existem os que você listar). A superfície fica perto da altura 36.
- **Bioma**: nome, temp e umid (-.6 a .7; decide onde aparece, então dê valores bem diferentes a cada um), altura, relevo, pico (montanha: 50), topo, baixo, praia, fundo, tinta (cor da grama e das folhas de carvalho), arvores: { nome: chance de .001 a .02 }, plantas: { nome: chance }, congela.
- **Árvore**: tronco, folhas, altura: [min, max], copa: 'redonda' | 'cone' | 'chapeu' | 'palmeira' | 'nada'.
- **Bloco**: nome, textura + cor, ou desenho (8 ou 16 linhas de letras) + cores; topo, lado, baixo e frente aceitam outra { textura, cor } ou desenho. Texturas: liso, terra, areia, pedra, pedregulho, tabua, tronco, folhas, grama, tijolo, blocado, vidro, minerio (cor2 = pedra de fundo), la, metal, cristal, cacto, lampada, estante, flor, capim, cogumelo, muda, cana, plantio. dureza (0 na hora, 1.5 pedra, -1 inquebrável), ferramenta 'picareta' | 'machado' | 'pa', nivel (1 madeira, 2 pedra, 3 ferro, 4 cristal: mínimo para soltar), solta: 'item' ou [[item, min, max, chance]] ou false, brilho 0 a 15, forma 'planta' | 'folhas' | 'laje' | 'liquido' | [x0, y0, z0, x1, y1, z1] de 0 a 16, transparente, passa, cai, escorrega, queima, machuca, cresce: 'outro_bloco' com tempo em segundos, som 'pedra' | 'madeira' | 'terra' | 'areia' | 'vidro' | 'la' | 'metal' | 'folha'. Ganchos: aoUsar(m, x, y, z), aoQuebrar(m, x, y, z), aoTocar(m, x, y, z).
- **Item**: nome, descricao, figura + cor (cor2), ou desenho + cores. Figuras: picareta, machado, pa, espada, enxada, arco, flecha, graveto, barra, gema, pedaco, fruta, pao, carne, monte, espiga, balde, armadura, fio, tigela, pocao, estrela. comida (pontos de fome), cura, efeito 'veloz' | 'pulo' | 'forca' com duracao; ferramenta, nivel, velocidade, dano, dura; armadura (0 a .8); coloca: 'bloco'; usar(m, alvo) com gasta: true; aoAcertar(m, criatura).
- **Receita**: { faz, qtd, usa: { item: n }, onde: 'bancada' | 'fornalha' | um bloco seu } (sem onde, faz na mão).
- **Criatura**: nome, corpo 'bipede' | 'quadrupede' | 'ave' | 'aranha' | 'gosma' | 'faisca' | 'peixe' | 'dragao', cor, cor2, olhos, cabelo, chifre: '#cor', manchas, lanosa, rosto (8 linhas) + cores, tamanho, vida, velocidade (jogador: 4.6), dano, hostil, deDia, queima (ao sol), atira: 'flecha', explode: raio, escala (paredes), voa, chefe (barra de vida), pisao, doma: 'item', segue: 'item', foge, biomas: [...], natural: false (só aparece em construções ou por regra), pessoa + falas + trocas: [{ da: [item, n], recebe: [item, n] }], solta, aCadaPasso(m, criatura, dt). `porco: false` tira uma de fábrica.
- **Construção**: nome, andares (de baixo para cima; cada andar é um mapa visto de cima), legenda (letra → bloco, { bau: 'tesouro' } ou { criatura }), `.` não mexe, `_` é ar; chance, distancia (blocos entre uma e outra, 128), biomas, longe (do começo), onde: [x, z] para um lugar fixo, contado a partir de onde o jogador começa (use de 10 a 40; o jogo ajusta para chão firme), fundo: true (enterrada), sobe. Todas as linhas de um andar com a mesma largura. Porta ocupa dois andares. **Tesouro**: [[item, min, max, chance]].
- **Missão**: titulo, texto (ensina como fazer, em uma frase), um objetivo: pegar, fazer, quebrar, colocar, derrotar, domar, falar, chegar (bioma ou construção) ou sobreviver (dias); quantidade; premio: [[item, n]]; final: 'texto de vitória'; aoCumprir(m). `missoes: false` tira todas. Uma seta mostra o caminho em chegar, falar e derrotar.
- **quando**: iniciar(m), cadaSegundo(m), atualizar(m, dt), quebrar(m, bloco, x, y, z), colocar(m, bloco, x, y, z), fazer(m, item), pegar(m, item, n), comer(m, item), derrotar(m, nome), ferir(m, dano, causa), morrer(m), falar(m, nome, criatura), bioma(m, nome), noite(m, dia), dia(m, dia). Devolver `false` em quebrar e colocar impede; em falar, um texto devolvido vira a fala.
- **m**: jogador (x, y, z, vida), bloco(x, y, z), colocar(nome, x, y, z) ('ar' apaga), altura(x, z), construir(nome, x, y, z), dar, tirar (devolve true se tinha), tem(item), soltar(item, n, x, y, z), criatura(nome, x, y, z), criaturas(nome), ferir(criatura, n), curar, alimentar, efeito(nome, segundos), empurrar(x, y, z), teleportar(x, y, z), explodir(x, y, z, raio), avisar(texto, dourado), titulo(texto), vencer(texto), som('missao' | 'explode' | 'faz' | 'pega' | 'fera' | 'noite'), particulas(x, y, z, cor, n), tremer(s), chance(p), sorteio(a, b), guardar(chave, valor), ler(chave, padrao), regras, hora, dia, noite, bioma, naMao, missao.

## Como fazer bem
1. Comece da ideia da pessoa e dê ao mundo uma identidade: 2 ou 3 biomas próprios com cores marcantes, 3 a 6 blocos novos, 3 a 6 itens, 2 a 4 criaturas, uma construção, e 5 a 8 missões que contem uma história e terminem em um chefe ou grande obra. Nomes originais: nada de marcas, personagens ou nomes de jogos famosos.
2. Todo item novo precisa de um caminho: nasce em minério, planta, baú ou criatura, e serve para uma receita, missão ou uso. Confira isso antes de terminar.
3. Equilíbrio: sombra tem vida 18 e dano 3; jogador, 20 de vida. Espada de ferro dá 9 de dano. Chefe: vida 120 a 300, dano 4 a 7.
4. Para mudar um mundo que já existe, leia o `index.html`, altere só o pedido e mantenha o resto. Não troque `titulo` nem `id`: é com eles que o mundo salvo é encontrado. Bioma, minério e construção novos só aparecem em terreno ainda não visitado: avise para andar mais longe ou tocar em Mundo novo.
5. Se o teste apontar um nome errado, corrija o nome. Não mexa no que não foi apontado.

## Ensine enquanto faz
A pessoa costuma ser leiga e quer aprender. Ao terminar, responda em português simples, sem jargão, com estas quatro partes curtas:
- **O que mudou**, em uma ou duas frases.
- **Como isso funciona**: o trecho do jogo que você escreveu, com 3 a 8 linhas em um bloco de código, e uma frase explicando o número ou a palavra mais interessante dele. Neste tipo de jogo, mostrar esse trecho é bem-vindo.
- **Teste assim**: onde ir e o que tocar para ver a novidade. Lembre que o botão da lâmpada, a Oficina, mostra a ficha de qualquer bloco ou criatura e deixa mexer em gravidade, velocidade e pulo na hora.
- **Agora tente você**: uma mudança pequena que a pessoa pode pedir ou inventar em seguida.
