import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js';
import { syncBlogDates } from './sync-blog-dates.mjs';

// Pandoc preserves source TeX in annotations; MathJax renders it at authoring time.
// The committed page needs neither Pandoc nor a math runtime on GitHub Pages.
const directory = new URL('../public/blogs/gmm-em/', import.meta.url);
const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const document = mathjax.document('', {
  InputJax: new TeX({ packages: AllPackages }),
  OutputJax: new SVG({ fontCache: 'none' }),
});
let count = 0;
const body = execFileSync('pandoc', [
  fileURLToPath(new URL('gmm-em.md', directory)),
  '-f', 'markdown+tex_math_dollars', '-t', 'html5',
  '--mathml', '--shift-heading-level-by=-1',
], { encoding: 'utf8' }).replace(/<math\b[^>]*>[\s\S]*?<\/math>/g, (math) => {
  const annotation = math.match(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/);
  if (!annotation) throw new Error('Missing source TeX');
  const tex = adaptor.textContent(adaptor.body(adaptor.parse(annotation[1])));
  const display = math.includes('display="block"');
  const node = document.convert(tex, { display });
  adaptor.setAttribute(node, 'class', `MathJax math-${display ? 'block' : 'inline'}`);
  adaptor.setAttribute(node, 'role', 'math');
  adaptor.setAttribute(node, 'aria-label', tex.trim());
  adaptor.setAttribute(node, 'data-tex', tex.trim());
  const result = adaptor.outerHTML(node);
  if (result.includes('data-mml-node="merror"')) throw new Error(`Invalid TeX: ${tex}`);
  count++;
  return result;
});
const current = readFileSync(new URL('index.html', directory), 'utf8');
const header = current.slice(0, current.indexOf('</nav>') + '</nav>'.length);
if (!header.includes('../blog.css')) throw new Error('Missing shared blog stylesheet');
if (!header.includes('../blog.js')) throw new Error('Missing shared blog navigation');
writeFileSync(new URL('index.html', directory), `${header}${body}</main></body></html>`);
syncBlogDates();
console.log(`Rendered ${count} GMM formulas as self-contained SVG.`);
