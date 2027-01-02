#!/bin/bash
# sasa-remotion — instala (na primeira vez) e usa Node.js + Remotion dentro do Linux do aplicativo.
# O Remotion não vem no APK: é baixado do site oficial no aparelho de quem pediu, sob a licença dele (https://remotion.dev/license).
export PATH=/opt/node/bin:/usr/local/bin:/usr/bin:/bin HOME=/root DEBIAN_FRONTEND=noninteractive npm_config_fund=false npm_config_audit=false npm_config_update_notifier=false
B=/root/.sasa/remotion; L=$B/trabalho.log; S=$B/estado; mkdir -p "$B/projetos"
V=4.0.553; NODEV=22
diz() { echo "$*" | tee -a "$L" >&2; }
falha() { echo "ERRO: $*" > "$S"; echo "ERRO: $*" >> "$L"; exit 1; }
pronto() { [ -x /opt/node/bin/node ] && [ -f "$B/.pronto-$V" ]; }

instala() {
  pronto && return 0
  livre=$(df -Pm "$B" | awk 'NR==2{print $4}'); [ "${livre:-9999}" -ge 1500 ] || falha "faltam espaço: precisa de 1500 MB livres e há ${livre} MB."
  if [ ! -x /opt/node/bin/node ]; then
    echo "1/4 baixando o Node.js" > "$S"; case "$(uname -m)" in aarch64|arm64) a=arm64;; x86_64) a=x64;; *) falha "aparelho não compatível ($(uname -m))";; esac
    u=https://nodejs.org/dist/latest-v$NODEV.x; t=$(mktemp -d); curl -fsSL --retry 3 "$u/SHASUMS256.txt" -o "$t/s" || falha "sem internet para baixar o Node.js"
    f=$(grep -o "node-v[0-9.]*-linux-$a.tar.xz" "$t/s" | head -1); [ -n "$f" ] || falha "versão do Node.js não encontrada"
    curl -fsSL --retry 3 "$u/$f" -o "$t/$f" || falha "o download do Node.js caiu"; (cd "$t" && grep " $f\$" s | sha256sum -c --quiet) || falha "o Node.js chegou corrompido; tente de novo"
    rm -rf /opt/node.novo && mkdir -p /opt/node.novo && tar -xJf "$t/$f" -C /opt/node.novo --strip-components=1 --no-same-owner || falha "não consegui abrir o Node.js"
    rm -rf "$t" /opt/node /opt/node.novo/include /opt/node.novo/share; mv /opt/node.novo /opt/node; for x in node npm npx; do ln -sf "/opt/node/bin/$x" "/usr/local/bin/$x"; done
  fi
  node -v >> "$L" 2>&1 || falha "o Node.js não abriu neste aparelho"
  echo "2/4 preparando o navegador de gravação" > "$S"
  { apt-get update && apt-get install -y --no-install-recommends libnss3 libdbus-1-3 libatk1.0-0t64 libatk-bridge2.0-0t64 libgbm1 libasound2t64 libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 libxdamage1 libpango-1.0-0 libcairo2 libcups2t64 fonts-noto-color-emoji; } >> "$L" 2>&1 || falha "não consegui instalar as partes do navegador"
  echo "3/4 baixando o Remotion" > "$S"; cd "$B" || exit 1
  cat > package.json <<J
{"name":"sasa-remotion","private":true,"dependencies":{"remotion":"$V","@remotion/cli":"$V","@remotion/transitions":"$V","@remotion/three":"$V","@remotion/media-utils":"$V","@remotion/google-fonts":"$V","react":"19.2.3","react-dom":"19.2.3","three":"0.178.0","@react-three/fiber":"9.2.0"}}
J
  npm install --no-package-lock --omit=dev --loglevel=error >> "$L" 2>&1 || falha "o download do Remotion caiu"
  echo "4/4 baixando o navegador" > "$S"; npx remotion browser ensure >> "$L" 2>&1 || falha "não consegui baixar o navegador de gravação"
  apt-get clean; touch "$B/.pronto-$V"
}

cria() {  # cria <pasta>: modelo inicial na pasta da conversa
  d="${1:?diga o nome da pasta}"; [ -e "$d" ] && { echo "A pasta $d já existe; edite os arquivos dela."; return 0; }; mkdir -p "$d/src" "$d/public"
  cat > "$d/src/index.ts" <<'J'
import {registerRoot} from 'remotion';
import {Root} from './Root';
registerRoot(Root);
J
  cat > "$d/src/Root.tsx" <<'J'
import React from 'react';
import {Composition} from 'remotion';
import {Video} from './Video';
export const Root: React.FC = () => (
  <Composition id="Video" component={Video} durationInFrames={150} fps={30} width={1080} height={1920} />
);
J
  cat > "$d/src/Video.tsx" <<'J'
import React from 'react';
import {AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
const Palavra: React.FC<{t: string; i: number}> = ({t, i}) => {
  const f = useCurrentFrame(), {fps} = useVideoConfig(), s = spring({frame: f - i * 6, fps, config: {damping: 14}});
  return <span style={{display: 'inline-block', marginRight: 28, opacity: s, transform: `translateY(${interpolate(s, [0, 1], [90, 0])}px)`}}>{t}</span>;
};
export const Video: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{background: `linear-gradient(${140 + f / 3}deg, #12082b, #6a2bd9 60%, #ff7a59)`, fontFamily: 'sans-serif'}}>
      <Sequence from={8}>
        <AbsoluteFill style={{justifyContent: 'center', padding: 90, color: 'white', fontSize: 150, fontWeight: 900, lineHeight: 1.05}}>
          <div>{'Seu vídeo começa aqui'.split(' ').map((t, i) => <Palavra key={i} t={t} i={i} />)}</div>
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
};
J
  echo "Modelo criado em $d. Edite $d/src/Video.tsx e a duração em $d/src/Root.tsx."
}

grava() {  # grava <pasta de origem> <saída.mp4>
  instala || exit 1; p="$B/projetos/$(basename "$1")"; rm -rf "$p"; mkdir -p "$p"; (cd "$1" && tar --exclude=node_modules -cf - .) | tar -xf - -C "$p"; cd "$p" || falha "pasta não encontrada"
  echo "gravando 0%" > "$S"; o="$B/saida.mp4"; rm -f "$o"
  npx remotion render src/index.ts "${3:-Video}" "$o" --concurrency=1 --scale="${ESCALA:-0.75}" --gl="${GL:-swangle}" --timeout=180000 --jpeg-quality=85 --x264-preset=veryfast --log=info ${NAVEGADOR:+--browser-executable="$NAVEGADOR"} 2>&1 | tr '\r' '\n' | while IFS= read -r l; do echo "$l" >> "$L"; n=$(echo "$l" | grep -oE 'Rendered [0-9]+/[0-9]+|Encoded [0-9]+/[0-9]+' | grep -oE '[0-9]+/[0-9]+' | tail -1); [ -n "$n" ] && echo "gravando $(( ${n%/*} * 100 / ${n#*/} ))%" > "$S"; done
  [ -s "$o" ] || { sed 's/\x1b\[[0-9;]*m//g' "$L" | grep -iE 'error|cannot|unexpected|not found' | tail -6 > "$B/erro.txt"; falha "a gravação falhou: $(tr '\n' ' ' < "$B/erro.txt" | cut -c1-700)"; }
  cp "$o" "$2" && echo "PRONTO: $(basename "$2")" > "$S"
}

espera() {  # devolve o controle em até 90 s para o assistente não ficar preso
  for _ in $(seq 1 30); do e=$(cat "$S" 2>/dev/null); case "$e" in PRONTO*|ERRO*) echo "$e"; return;; esac; kill -0 "$(cat "$B/pid" 2>/dev/null)" 2>/dev/null || { sleep 1; e=$(cat "$S"); case "$e" in PRONTO*|ERRO*) echo "$e";; *) echo "ERRO: o trabalho parou no meio ($e). Rode o mesmo comando de novo.";; esac; return; }; sleep 3; done
  echo "EM ANDAMENTO: $(cat "$S"). Rode 'sasa-remotion status' de novo até aparecer PRONTO ou ERRO."
}
segundo_plano() { if kill -0 "$(cat "$B/pid" 2>/dev/null)" 2>/dev/null; then echo "Já existe um trabalho em andamento."; else : > "$L"; echo "começando" > "$S"; setsid nohup "$0" "$@" > /dev/null 2>&1 & echo $! > "$B/pid"; sleep 1; fi; espera; }

case "${1:-}" in
  instalar) pronto && { echo "PRONTO: Node $(node -v) e Remotion $V instalados"; exit 0; }; segundo_plano _instalar;;
  criar) cria "$2";;
  gravar) [ -d "$2/src" ] || { echo "ERRO: a pasta $2 não tem src/."; exit 1; }; segundo_plano _gravar "$(realpath "$2")" "$PWD/$(basename "$2").mp4" "${3:-Video}";;
  status) espera;;
  log) sed 's/\x1b\[[0-9;]*m//g' "$L" | tail -n "${2:-40}" | cut -c1-240;;
  remover) rm -rf "$B" /opt/node /usr/local/bin/node /usr/local/bin/npm /usr/local/bin/npx; echo "Removido.";;
  _instalar) instala && echo "PRONTO: Node $(node -v) e Remotion $V instalados" > "$S";;
  _gravar) grava "$2" "$3" "$4";;
  *) echo "uso: sasa-remotion instalar | criar <pasta> | gravar <pasta> [Composição] | status | log | remover";;
esac
