// Gera publico/TERMOS.md a partir dos termos do app. Uso: node scripts/termos.js
const fs = require('fs'), d = __dirname + '/../'; global.window = {};
new Function('window', fs.readFileSync(d + 'app/src/main/assets/ui/termos.js', 'utf8'))(window); const T = window.TERMOS;
fs.writeFileSync(d + 'publico/TERMOS.md', '# Termos de uso do Sasa AI\n\nVersão ' + T.v + ', de ' + T.data + '.\n\n## Em resumo\n\n' + T.resumo.map(x => '- **' + x[0] + '.** ' + x[1]).join('\n') + '\n\n' + T.texto.map(x => '## ' + x[0] + '\n\n' + x[1]).join('\n\n') + '\n');
