// Реалістична версія: той самий клієнт, але модулі з realist/game/src підміняють однойменні з client/src.
// Збірка лягає в dist/real, тож сервер гри віддає її сам: http://localhost:3000/real/
import { defineConfig } from 'vite'; import path from 'node:path'; import fs from 'node:fs';
const here = import.meta.dirname, root = path.resolve(here, '../../client'), base = path.join(root, 'src').replaceAll('\\', '/'), mine = path.join(here, 'src').replaceAll('\\', '/');
export default defineConfig({
  root, base: '/real/', publicDir: path.join(here, 'public'), build: { outDir: path.resolve(here, '../../dist/real'), emptyOutDir: true, target: 'esnext', chunkSizeWarningLimit: 6000 },
  plugins: [{ name: 'real', enforce: 'pre', resolveId(id, from) {
    if (id.startsWith('base:')) return `${base}/${id.slice(5)}?base`; if (!from || !id.startsWith('.')) return null; const p = path.resolve(path.dirname(from.split('?')[0]), id).replaceAll('\\', '/'); if (path.posix.dirname(p) !== base) return null; const m = `${mine}/${path.posix.basename(p)}`; return fs.existsSync(m) ? m : null; },
    transformIndexHtml: (h) => h.replace(/<title>[^<]*<\/title>/, '<title>Голуб-шпигун: реалізм</title>') }],
});
