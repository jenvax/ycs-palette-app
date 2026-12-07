import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const template = readFileSync(new URL('../shopify-theme/sections/ycs-learning-lesson-reader.liquid', import.meta.url), 'utf8');
const script = [...template.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .find(([, source]) => source.includes('function renderPalette'))[1]
  .replace('{{ lesson_tags | json }}', '",DIYMEMBER,"');

async function render(search, analysis) {
  const nodes = new Map();
  const node = () => ({
    children: [], style: {}, querySelector,
    appendChild(el) { this.children.push(el); },
    setAttribute() {},
    removeAttribute(key) { delete this[key]; }
  });
  function querySelector(key) {
    if (!nodes.has(key)) nodes.set(key, node());
    return nodes.get(key);
  }
  runInNewContext(script, {
    document: { querySelector, createElement: node }, window: { location: { search } }, URLSearchParams,
    fetch: async () => ({ ok: true, json: async () => ({ analysis }) })
  });
  await new Promise(resolve => setImmediate(resolve));
  return { wrap: querySelector('[data-diy-mini-palette]'), image: querySelector('[data-diy-mini-palette-image]'),
    undertone: querySelector('[data-diy-trait=undertone]') };
}

test('CWM builds 15 swatches without image or pre-existing swatch markup', async () => {
  for (const args of [['?result=CWM', null], ['', { code: 'CWM', undertone: 'Medium Warm' }]]) {
    const { wrap, image, undertone } = await render(...args);
    assert.equal(wrap.children[0].children.length, 15);
    assert.equal(image.hidden, true);
    assert.equal(image.src, undefined);
    assert.equal(undertone.textContent, 'Warm');
  }
});

test('other mini palettes retain their existing image', async () => {
  const { wrap, image } = await render('?result=CWL');
  assert.equal(wrap.children.length, 0);
  assert.equal(image.hidden, false);
  assert.match(image.src, /mini-color-palette/);
});
