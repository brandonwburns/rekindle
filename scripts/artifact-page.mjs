// Turns a built page into an artifact page: the same page without the <html>/<head>/<body>
// wrapper, which the claude.ai artifact host adds itself.
// Usage: node scripts/artifact-page.mjs [dir] [page]   (defaults: dist index.html)
import { readFileSync, writeFileSync } from 'node:fs';

const dir = process.argv[2] ?? 'dist';
const page = process.argv[3] ?? 'index.html';
const html = readFileSync(`${dir}/${page}`, 'utf8');
const head = html.match(/<head>([\s\S]*?)<\/head>/i)?.[1] ?? '';
const body = html.match(/<body>([\s\S]*?)<\/body>/i)?.[1] ?? '';
const headKept = head
  .replace(/<meta charset[^>]*>\s*/i, '')
  .replace(/<meta name="viewport"[^>]*>\s*/i, '');
writeFileSync(`${dir}/artifact.html`, `${headKept.trim()}\n${body.trim()}\n`);
console.log(`wrote ${dir}/artifact.html`);
