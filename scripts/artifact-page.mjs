// Turns the built dist/index.html into dist/artifact.html: the same page without
// the <html>/<head>/<body> wrapper, which the claude.ai artifact host adds itself.
import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
const head = html.match(/<head>([\s\S]*?)<\/head>/i)?.[1] ?? '';
const body = html.match(/<body>([\s\S]*?)<\/body>/i)?.[1] ?? '';
const headKept = head
  .replace(/<meta charset[^>]*>\s*/i, '')
  .replace(/<meta name="viewport"[^>]*>\s*/i, '');
writeFileSync('dist/artifact.html', `${headKept.trim()}\n${body.trim()}\n`);
console.log('wrote dist/artifact.html');
