---
name: criar-site
description: Use sempre que pedirem um site, página, landing page, loja, cardápio, portfólio, convite, currículo online ou painel visual.
---
# Criar sites

Trabalhe como diretor de arte de um estúdio: o site precisa parecer feito para aquele negócio, não um modelo. O aplicativo abre o site sozinho, testa no tamanho de celular e avisa se algo quebrar. Entregue uma pasta com `index.html`. Sem CDN, sem etapa de build e sem imagens da internet (os endereços quebram).

## Antes do código, decida (sem escrever na resposta)
1. Quem visita e qual a única ação principal: pedir, agendar, comprar, ligar.
2. Uma ideia visual ligada ao assunto: a oficina pode parecer uma ficha técnica, a padaria uma vitrine de manhã, o show um cartaz. Essa ideia guia abertura, cores e textos.
3. A ordem das seções conforme a história do negócio. Não repita sempre "abertura, três cartões, depoimentos, chamada". Use de 5 a 8 seções, cada uma com um formato diferente da anterior.

## Base pronta: site-kit
Cite `site-kit.css` e `site-kit.js`; o aplicativo coloca os dois e as fontes na pasta sozinho. Não copie nem reescreva. Eles trazem 9 temas, tipografia, componentes responsivos, ícones, ilustrações, animações, sacola de pedidos e WhatsApp. Seu `<style>` vem depois e deve personalizar: é nele que mora a ideia visual.

```html
<!doctype html><html lang="pt-BR" data-tema="brasa"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Brasa 12 | Hambúrguer na lenha</title><meta name="description" content="Hambúrguer feito na lenha, de quarta a domingo.">
<link rel="stylesheet" href="site-kit.css">
<style>
.abertura h1 em{font-style:normal;color:var(--cor2)}
.fogo{background:radial-gradient(120% 90% at 80% 100%,color-mix(in srgb,var(--cor) 38%,transparent),transparent 60%)}
</style></head>
<body data-sacola="">
<header class="topo"><div class="caixa"><a class="marca" href="#inicio"><i data-icone="fogo"></i>Brasa 12</a><nav class="menu"><a href="#cardapio">Cardápio</a><a href="#como">Como fazemos</a><a href="#onde">Onde estamos</a></nav></div></header>
<main id="inicio">
<section class="abertura fogo"><div class="caixa"><div class="fala"><h1>Doze minutos <em>na lenha</em></h1><p class="guia">Carne moída no dia, pão da casa e fogo de verdade. É o tempo exato para a crosta ficar crocante.</p><div class="acoes"><a class="botao" href="#cardapio">Montar pedido</a><a class="botao leve" href="#onde">Ver horários</a></div></div><div class="cena" data-arte="vitrine" data-emoji="🍔"></div></div></section>
<div class="letreiro cheio">Lenha de eucalipto · Pão da casa · Aberto até tarde · </div>
<section class="secao" id="cardapio"><div class="caixa"><header><h2>Escolha o seu</h2></header>
<div class="abas" data-abas="#itens"><button data-ver="tudo">Tudo</button><button data-ver="lanche">Lanches</button><button data-ver="doce">Doces</button></div>
<div class="grade" id="itens"><article class="cartao" data-tipo="lanche" data-surge><div data-arte="vitrine" data-emoji="🍔"></div><h3>Clássico da brasa</h3><p class="suave">Carne de 160 g, queijo prato e cebola tostada.</p><button class="botao" data-item="Clássico da brasa" data-preco="29,90">Adicionar · R$ 29,90</button></article><article class="cartao" data-tipo="doce" data-surge><div data-arte="vitrine" data-emoji="🍮"></div><h3>Pudim defumado</h3><p class="suave">Calda escura e um toque de fumaça.</p><button class="botao" data-item="Pudim defumado" data-preco="14">Adicionar · R$ 14,00</button></article></div></div></section>
<section class="secao papel" id="como"><div class="caixa"><header><h2>O caminho até o prato</h2></header><ol class="passos"><li data-surge><h3>Moemos cedo</h3><p class="suave">Dois cortes, moídos no mesmo dia.</p></li><li data-surge><h3>Lenha acesa</h3><p class="suave">Uma hora até a brasa ficar no ponto.</p></li><li data-surge><h3>Doze minutos</h3><p class="suave">Crosta por fora, suculento por dentro.</p></li></ol></div></section>
</main>
<footer class="rodape" id="onde"><div class="caixa"><div><h3>Brasa 12</h3><p class="suave">[endereço]</p></div><div><h3>Horários</h3><p class="suave">[dias e horários]</p></div></div></footer>
<script src="site-kit.js"></script></body></html>
```

### Temas (`<html data-tema="...">`)
brasa (escuro quente: carne, bar), feira (verde claro: mercado, saudável), oceano (azul limpo: clínica, serviço; é o padrão), neon (escuro e limão: jogos, tecnologia), doce (rosa: confeitaria, infantil), nobre (verde escuro e dourado: casamento, advocacia, joias), oficina (amarelo e preto, cantos retos: mecânica, obra, academia), editorial (branco, preto e vermelho: portfólio, revista), noite (azul e rosa: eventos, música). Se nenhum servir, ou se a pessoa disser as cores, defina no seu `:root{}`: --fundo --papel --texto --suave --linha --cor --cor2 --sobre (texto sobre --cor) --raio --titulo --corpo --peso. Fontes: Fraunces, Bricolage, Grotesk, Syne, Manrope, Baloo, Playfair.

### Peças
- Aberturas: `.abertura` (texto e `.cena`; `.vira` inverte), `.abertura.capa` (com `<img class="fundo">` ou `<div class="fundo" data-arte>` atrás), `.abertura.manchete` (título gigante). Dentro: `.fala` com h1, `.guia`, `.acoes`.
- Seções: `.secao` + `.papel` | `.cheio` (cor principal) | `.inverso`; `.caixa` centraliza; `.grade` + `.cartao`; `.bento` com `.largo`, `.alto`, `.arte`; `.cardapio` (li com div e `.preco`), `.duas`; `.lista`; `ol.passos` (só para sequência real); `.numeros`; `.galeria` e `.carrossel` (deslizam); `.letreiro`; `.planos` com `.plano.destaque` e `.valor`; `details/summary` para perguntas; `blockquote`; `.rodape`; `.botao`, `.botao.leve`.
- Ícones: `<i data-icone="nome">`: menu seta certo estrela coracao relogio mapa telefone email calendario sacola carrinho caminhao moto cafe pao pizza hamburguer sorvete bolo garfo folha sol lua raio fogo gota casa predio chave ferramenta martelo carro pneu halter bola trofeu medalha escudo cadeado usuario usuarios bebe cachorro gato pata tesoura pincel paleta camera filme musica microfone livro escola ideia codigo celular computador grafico dinheiro cartao presente anel flor arvore montanha aviao mala hospital remedio olho lupa baixar play jogo foguete mundo conversa balanca cama wifi cerveja vinho peixe maca roupa oculos maquiagem faca instagram facebook whatsapp.
- Ilustrações nas cores do tema: `data-arte="vitrine"` + `data-emoji="🥐"` (produto), pessoa, montanhas, cidade, ondas, folhas, bolhas, raios, grade, malha; `data-semente="7"` muda o desenho. Se a pessoa anexou fotos, use as fotos dela primeiro (copie para a pasta do site) com `alt` descritivo.
- Movimento: `data-surge` (aparece ao rolar), `data-conta="1200" data-depois=" pedidos"`, `data-paralaxe`, `data-ate="2027-02-10T20:00"` (contagem regressiva). Pouco e com intenção: uma animação marcante vale mais que tudo se mexendo.
- Funções: `data-zap="11999998888" data-texto="Olá"` em botão; `<form data-whatsapp="...">` manda os campos; `<body data-sacola="...">` + botões `data-item` e `data-preco` montam o pedido; `.abas data-abas="#id"` + `data-ver` filtram itens com `data-tipo`. Número com DDD; se não souber, deixe vazio e avise a pessoa: o botão mostra um aviso em vez de falhar.

## Regras de acabamento
1. Texto específico e curto, com a voz do negócio. Nada de "Bem-vindo", "soluções inovadoras", "qualidade e excelência" ou texto de exemplo.
2. Nunca invente telefone, endereço, preço real, depoimento, prêmio, número de clientes ou nome de pessoa. Use [colchetes] onde falta dado e liste no fim o que preencher. Preços de cardápio pedidos sem valores: sugira e diga que são sugestões.
3. Pense primeiro na tela de 360 px: nada passa da largura, botões com 44 px, texto com 16 px ou mais.
4. Contraste forte e no máximo duas famílias de fonte. Evite roxo em degradê, cartão com borda colorida do lado, etiqueta pequena em maiúsculas acima de todo título e emoji como ícone.
5. Botões e links funcionam: âncoras existem, menu abre, formulário responde. Sistema com dados (agenda, estoque, tarefas): salve em localStorage com try/catch e trate a lista vazia.
6. Várias páginas: repita topo e rodapé iguais e links relativos (`sobre.html`).

Responda em poucas frases: a ideia do visual, o que dá para fazer no site e o que falta preencher. Não mostre o código na resposta.
