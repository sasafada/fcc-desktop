#!/bin/bash
# Gera app/src/main/assets/apk/molde.apk. Só é preciso rodar quando algo desta pasta mudar.
# Uso: montar.sh /caminho/do/android.jar   (precisa de javac, aapt e dalvik-exchange)
set -e; mkdir -p "$(dirname "$0")"/res/{mipmap-xxxhdpi,drawable-nodpi}; cd "$(dirname "$0")"; J=$(realpath "$1"); T=$(mktemp -d)
python3 -I - <<'P'
import zlib,struct
def png(p,n):
    raw=b''.join(b'\0'+b'\x7c\x5c\xf5\xff'*n for _ in range(n)); c=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
    open(p,'wb').write(b'\x89PNG\r\n\x1a\n'+c(b'IHDR',struct.pack('>IIBBBBB',n,n,8,6,0,0,0))+c(b'IDAT',zlib.compress(raw,9))+c(b'IEND',b''))
png('res/mipmap-xxxhdpi/icone.png',192); png('res/drawable-nodpi/fundo.png',8); png('res/drawable-nodpi/frente.png',8)
P
javac -nowarn -source 8 -target 8 -bootclasspath "$J" -d "$T/c" src/app/sasa/molde/*.java 2>&1 | grep -v '^warning\|^Note\|warnings\?$' || true
dalvik-exchange --dex --min-sdk-version=24 --output="$T/classes.dex" "$T/c"
aapt package -f -M AndroidManifest.xml -S res -I "$J" -F "$T/molde.apk"
(cd "$T" && aapt add molde.apk classes.dex >/dev/null)
mkdir -p ../../app/src/main/assets/apk; cp "$T/molde.apk" ../../app/src/main/assets/apk/molde.apk; rm -rf "$T" res/mipmap-xxxhdpi/icone.png res/drawable-nodpi/*.png; rmdir res/mipmap-xxxhdpi res/drawable-nodpi
