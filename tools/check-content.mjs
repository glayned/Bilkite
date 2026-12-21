// Run after `npm run build`: every old-site URL must lead to a built page,
// and every Bulgarian source file must be reachable in all three languages.
import fs from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';

const redirects = JSON.parse(fs.readFileSync('src/data/legacy-redirects.json', 'utf8'));
const exists = (p) => fs.existsSync(path.join('dist', p, 'index.html'));
const problems = [];

for (const [from, to] of Object.entries(redirects)) {
  if (!exists('/bg' + to)) problems.push(`old URL ${from} -> missing /bg${to}`);
}

const routes = { products: 'product', articles: 'articles', pages: 'info', categories: 'catalog' };
const own = { nachalo: '', 'za-nas': 'about', porachka: 'order', faq: 'faq', kontakti: 'contacts' };
const counts = {};
for (const [kind, route] of Object.entries(routes)) {
  const files = fs.readdirSync(`src/content/${kind}/bg`).filter((f) => f.endsWith('.md'));
  counts[kind] = { bg: files.length };
  for (const lang of ['ru', 'en']) {
    const dir = `src/content/${kind}/${lang}`;
    counts[kind][lang] = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')).length : 0;
  }
  for (const f of files) {
    const slug = f.slice(0, -3);
    for (const lang of ['bg', 'ru', 'en']) {
      const p = kind === 'pages' && slug in own ? `/${lang}/${own[slug]}` : `/${lang}/${route}/${slug}`;
      if (!exists(p)) problems.push(`${kind}/${slug} has no page at ${p}`);
    }
  }
}

for (const lang of ['bg', 'ru', 'en']) {
  if (!exists(`/${lang}/order`)) continue;
  const html = fs.readFileSync(`dist/${lang}/order/index.html`, 'utf8');
  const label = html.match(/<label for="f-address">([^<]+)<\/label>/)?.[1];
  if (!label?.endsWith(' *') || (lang === 'bg' && label !== 'Адрес за доставка *') ||
      !/<input id="f-address"[^>]*\srequired(?=[\s>])/.test(html)) {
    problems.push(`${lang} order page must mark the delivery address as required`);
  }
}

if (exists('/bg/catalog')) {
  const html = fs.readFileSync('dist/bg/catalog/index.html', 'utf8');
  const [, script] = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .find(([, body]) => body.includes('window.bilkiteList =')) ?? [];
  const file = fs.readdirSync('src/content/products/bg').find((f) => f.endsWith('.md'));
  const valid = JSON.stringify([{ slug: file.slice(0, -3), qty: 2 }]);
  let saved = JSON.stringify([...JSON.parse(valid), { slug: '__removed-product__', qty: 1 }]);
  const count = {};
  const element = { addEventListener() {} };
  const window = {};
  runInNewContext(script, {
    window,
    document: {
      ...element, body: { dataset: { lang: 'bg' } },
      querySelector: () => ({ ...element, querySelector: () => element }),
      querySelectorAll: (selector) => selector === '[data-count]' ? [count] : [],
    },
    localStorage: { getItem: () => saved, setItem: (_, value) => { saved = value; } },
  });
  if (saved !== valid || count.textContent !== 1 || JSON.stringify(window.bilkiteList?.read()) !== valid) {
    problems.push('saved cart did not discard removed products and update the header count');
  }
}

console.table(counts);
console.log(`${Object.keys(redirects).length} old URLs checked`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('OK');
