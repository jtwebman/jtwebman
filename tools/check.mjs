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

// What search engines and link previews read, on every page but the ones kept out of search.
const sitemap = readFileSync(new URL('sitemap.xml', site), 'utf8');
const titles = new Set();
for (const [name, html] of Object.entries(pages)) {
  if (html.includes('content="noindex"')) continue;
  const url = `https://jtwebman.com/${name === 'index.html' ? '' : name.slice(0, -5)}`;
  const meta = key => html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`))?.[1] ?? '';
  const title = html.match(/<title>([^<]*)/)?.[1];
  if (!title || titles.has(title)) fail(name, 'needs a title of its own');
  titles.add(title);
  if (!meta('description') || meta('description').length > 160) fail(name, 'needs a description of up to 160 letters');
  if (!html.includes(`rel="canonical" href="${url}"`) || meta('og:url') !== url) fail(name, `its address should be ${url}`);
  if (!sitemap.includes(`<loc>${url}</loc>`)) fail(name, 'is missing from sitemap.xml');
  if (!meta('og:image:alt') || !existsSync(new URL(meta('og:image').replace('https://jtwebman.com/', ''), site))) fail(name, 'needs a preview picture');
  try {
    const facts = JSON.stringify(JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]));
    // Each project on the page is in its list for search engines.
    for (const [, id] of html.matchAll(/<li id="([^"]*)">\s*<div>\s*<h3>/g)) if (!facts.includes(`${url}#${id}"`)) fail(name, `${id} is missing from its ld+json`);
  } catch {
    fail(name, 'its ld+json is broken');
  }
}

// Netlify finds the contact form by these.
for (const text of ['name="contact"', 'data-netlify="true"', 'name="form-name" value="contact"', 'name="bot-field"']) {
  if (!pages['contact.html'].includes(text)) fail('contact.html', `the form lost ${text}`);
}

console.log(problems.join('\n') || `${names.length} pages OK`);
process.exitCode = problems.length ? 1 : 0;
