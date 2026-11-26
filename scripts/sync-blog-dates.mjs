import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// writtenAt is explicit article metadata. Never derive it from a build, Git,
// filesystem modification time, or the current date.
export function syncBlogDates() {
  const blogs = JSON.parse(readFileSync(new URL('../src/data/blogs.json', import.meta.url), 'utf8'));
  for (const blog of blogs) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(blog.writtenAt)) {
      throw new Error(`Missing fixed writtenAt date for ${blog.url}`);
    }
    const page = new URL(`../public${blog.url}index.html`, import.meta.url);
    const current = readFileSync(page, 'utf8');
    if (!current.includes('</h1>')) throw new Error(`Missing article title: ${blog.url}`);
    const label = /<html[^>]*lang="zh/.test(current) ? '首次撰写：' : 'First written: ';
    const metadata = `<p class="blog-meta">${label}<time datetime="${blog.writtenAt}">${blog.writtenAt}</time></p>`;
    const html = current
      .replace(/\n?<p class="blog-meta">[\s\S]*?<\/p>/g, '')
      .replace('</h1>', `</h1>\n${metadata}`);
    if (html !== current) writeFileSync(page, html);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) syncBlogDates();
