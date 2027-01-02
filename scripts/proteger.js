// Enxuga o JavaScript e cifra os arquivos do app em assets/sasa.bin, com chave tirada do certificado de assinatura.
// Roda no GitHub Actions, antes de compilar. Uso: node scripts/proteger.js certificado.der [pasta de assets] [--manter]
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const [cert, dir = path.join(__dirname, '../app/src/main/assets')] = process.argv.slice(2).filter(a => !a.startsWith('--')), keep = process.argv.includes('--manter');
const { minify } = require(process.env.TERSER || 'terser');
const IN = ['ui', 'skills', 'admin', 'obra', 'apk'];   // fora: rootfs, scripts do Linux e a fonte do terminal
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
(async () => {
  const der = fs.readFileSync(cert); if (der[0] !== 0x30) throw new Error('o certificado precisa estar em DER');
  const parts = [], names = IN.flatMap(d => walk(path.join(dir, d))).map(f => path.relative(dir, f).split(path.sep).join('/')).sort(); let before = 0, after = 0;
  for (const n of names) {
    let b = fs.readFileSync(path.join(dir, n)); before += b.length;
    if (n.endsWith('.js') && !/\.min\.js$|\/vendor\//.test(n)) {
      const r = await minify(b.toString('utf8'), { compress: { passes: 2 }, mangle: true, format: { ascii_only: true, comments: false } });   // nomes globais ficam: os arquivos conversam por eles
      b = Buffer.from(r.code);
    }
    after += b.length; const h = Buffer.alloc(2), s = Buffer.alloc(4), nb = Buffer.from(n); h.writeUInt16BE(nb.length); s.writeUInt32BE(b.length); parts.push(h, nb, s, b);
  }
  const count = Buffer.alloc(4); count.writeUInt32BE(names.length);
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), key = crypto.createHash('sha256').update('sasa-ai/cofre/1').update(salt).update(der).digest();
  const c = crypto.createCipheriv('aes-256-gcm', key, iv), body = Buffer.concat([c.update(zlib.deflateSync(Buffer.concat([count, ...parts]), { level: 9 })), c.final(), c.getAuthTag()]);
  fs.writeFileSync(path.join(dir, 'sasa.bin'), Buffer.concat([Buffer.from('SASA1'), salt, iv, body]));
  if (!keep) for (const d of IN) fs.rmSync(path.join(dir, d), { recursive: true });
  console.log(names.length + ' arquivos cifrados; ' + before + ' → ' + after + ' bytes, sasa.bin ' + (body.length + 33));
})().catch(e => { console.error(e); process.exit(1); });
