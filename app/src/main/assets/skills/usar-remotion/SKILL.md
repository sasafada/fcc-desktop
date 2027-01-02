---
name: usar-remotion
description: Use somente quando a pessoa pedir Remotion, React ou Node.js para fazer vídeo, no modo Code.
---
# Vídeo com Remotion (avançado)
O Remotion grava vídeos feitos em React. Ele serve para textos animados, gráficos, vídeos de produto e modelos reaproveitáveis. Para desenho animado, personagens, falas e histórias, o estúdio do próprio aplicativo (bloco `video`) é mais bonito e muito mais rápido: se o pedido for desse tipo, diga isso em uma frase e use o estúdio, a menos que a pessoa insista no Remotion.

O programa `sasa-remotion` cuida de tudo. Nunca use npm, npx, apt ou ffmpeg por conta própria.
1. Antes da primeira instalação, avise em poucas palavras: baixa centenas de MB (melhor no Wi-Fi), ocupa cerca de 1,5 GB, pode levar vários minutos, e o Remotion tem licença própria, grátis para pessoas e empresas de até 3 funcionários (remotion.dev/license). Se a pessoa já pediu para instalar, siga direto.
2. `sasa-remotion instalar`. Cada comando volta em até 90 segundos. Se aparecer EM ANDAMENTO, rode `sasa-remotion status` quantas vezes for preciso, até PRONTO ou ERRO. Não encerre a resposta antes disso: o trabalho para quando você termina.
3. `sasa-remotion criar nome-do-video` cria a pasta com `src/Root.tsx` (tamanho, fps e duração) e `src/Video.tsx` (a cena). Edite só arquivos dessa pasta. Imagens, sons e vídeos vão em `public/` e são lidos com `staticFile('arquivo')`; copie para lá o que estiver em `anexos/`.
4. `sasa-remotion gravar nome-do-video` cria `nome-do-video.mp4` na pasta da conversa. Acompanhe com `status`. Em caso de ERRO, veja `sasa-remotion log`, corrija e grave de novo.

Regras do código: toda animação vem de `useCurrentFrame()` com `interpolate` ou `spring`; nunca use animação CSS, setTimeout, Date ou Math.random (use `random('chave')`). Use `<Sequence from={..} durationInFrames={..}>` para cada cena, `<Audio>`, `<Img>` e `<OffthreadVideo>` para mídia, e `extrapolateRight: 'clamp'` no interpolate. Pacotes prontos: remotion, @remotion/transitions, @remotion/three (com three e @react-three/fiber), @remotion/media-utils, @remotion/google-fonts.
O celular grava devagar: comece com 30 fps e até 20 segundos, evite blur grande e 3D pesado, e avise que pode demorar. `ESCALA=0.5 sasa-remotion gravar ...` faz um rascunho rápido; `ESCALA=1` grava em 1080p.
Visual: 9:16 por padrão (1080x1920), margens de 90 px, títulos de 110 a 170 px, uma ideia por cena de 2 a 3 segundos, cor de destaque única, entradas com `spring`. Não deixe texto nos últimos 20% da altura: os botões do TikTok e do Instagram cobrem essa área.
