// Checks site/ before it goes live. Run: node tools/check.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const site = new URL('../site/', import.meta.url);
const names = readdirSync(site).filter(name => name.endsWith('.html'));
const pages = Object.fromEntries(names.map(name => [name, readFileSync(new URL(name, site), 'utf8')]));
const problems = [];
const fail = (page, text) => problems.push(`${page}: ${text}`);
const part = (html, tag) =>
  html.match(new RegExp(`<${tag}[ >][\\s\\S]*?</${tag}>`))?.[0].replace(/ aria-current="page"/g, '');

for (const [name, html] of Object.entries(pages)) {
  // Every local link, file and #anchor exists.
  for (const [, link] of html.matchAll(/(?:href|src|action)="([/#][^"]*)"/g)) {
    const [path, id] = link.split('#');
    const file = !path ? name : path === '/' ? 'index.html' : path.includes('.') ? path.slice(1) : `${path.slice(1)}.html`;
    if (!existsSync(new URL(file, site))) fail(name, `${link} doesn't exist`);
    else if (id && !pages[file]?.includes(`id="${id}"`)) fail(name, `${link} has no such id`);
  }
  // The header and footer are copied into each page, so they must stay the same.
  for (const tag of ['header', 'footer']) {
    if (part(html, tag) !== part(pages['index.html'], tag)) fail(name, `its ${tag} differs from index.html`);
  }
  if (html.match(/<h1/g)?.length !== 1) fail(name, 'needs exactly one h1');
  for (const [img] of html.matchAll(/<img [^>]*>/g)) {
    if (!/ alt="/.test(img) || !/ width="/.test(img)) fail(name, `needs alt and width: ${img}`);
  }
}

// Netlify finds the contact form by these.
for (const text of ['name="contact"', 'data-netlify="true"', 'name="form-name" value="contact"', 'name="bot-field"']) {
  if (!pages['contact.html'].includes(text)) fail('contact.html', `the form lost ${text}`);
}

console.log(problems.join('\n') || `${names.length} pages OK`);
process.exitCode = problems.length ? 1 : 0;
