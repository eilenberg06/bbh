import { browser, page } from './pw.mjs';
const b = await browser(); const p = await page(b);
await p.goto(`${process.env.BASE_URL}/b/atreum/kit/components`, { waitUntil: 'networkidle' });
console.log(await p.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => ({ src: i.src.slice(0, 60), alt: i.alt, cls: i.className.slice(0, 80), w: i.getBoundingClientRect().width, section: i.closest('section,[id]')?.id, parent: i.parentElement?.outerHTML.slice(0, 300) }))));
await b.close();
