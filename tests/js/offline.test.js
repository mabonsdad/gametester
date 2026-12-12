// The Home Screen app and offline play: the service worker keeps every file
// the player view needs, and links and room codes are read correctly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLink } from '../../static/js/appshell.js';

const STATIC = join(dirname(fileURLToPath(import.meta.url)), '../../static');
const read = (f) => readFileSync(join(STATIC, f), 'utf8');
const shell = () => {
  const src = read('sw.js');
  return JSON.parse(src.match(/const SHELL = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));
};

// Every module the player view loads, following the imports from player.js.
function modules(entry = 'js/player.js', seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const m of read(entry).matchAll(/^\s*import[^'"]*['"](\.\/[^'"]+)['"]/gm)) {
    modules(normalize(join(dirname(entry), m[1])).replace(/\\/g, '/'), seen);
  }
  return seen;
}

test('The service worker keeps every module the player view imports, and the theme stylesheets', () => {
  const list = shell();
  for (const m of modules()) assert.ok(list.includes(m), `${m} is not in sw.js SHELL`);
  for (const f of readdirSync(join(STATIC, 'css/themes'))) assert.ok(list.includes(`css/themes/${f}`), `css/themes/${f} is not in sw.js SHELL`);
  for (const f of list) assert.ok(existsSync(join(STATIC, f)), `${f} in sw.js SHELL does not exist`);
});

test('play.html links the manifest; its icons exist and it keeps the link it was added from', () => {
  assert.match(read('play.html'), /rel="manifest" href="manifest.webmanifest"/);
  assert.match(read('play.html'), /viewport-fit=cover/);
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.start_url, undefined, 'no start_url: the app opens the game link it was added from');
  assert.ok(m.icons.length >= 2);
  for (const i of m.icons) assert.ok(existsSync(join(STATIC, i.src)), i.src);
});

test('A pasted game link, room link or room code is understood', () => {
  assert.deepEqual(parseLink('https://shwsh.co.uk/experiments/gametester/play.html#s=MUqqcJ_JhQ1J1_o60JOWhmBh'), { token: 'MUqqcJ_JhQ1J1_o60JOWhmBh' });
  assert.deepEqual(parseLink('play.html#s=abc-DEF_123&fast=1'), { token: 'abc-DEF_123' });
  assert.deepEqual(parseLink('MUqqcJ_JhQ1J1_o60JOWhmBh'), { token: 'MUqqcJ_JhQ1J1_o60JOWhmBh' });
  assert.deepEqual(parseLink(' abcd-1234 '), { room: 'ABCD-1234' });
  assert.deepEqual(parseLink('https://x.org/play.html#room=WOLF-0042'), { room: 'WOLF-0042' });
  assert.equal(parseLink('zz'), null);
  assert.equal(parseLink(''), null);
});

test('play.html preloads every module and draws its own loading screen', () => {
  const html = read('play.html');
  for (const m of modules()) assert.ok(html.includes(`<link rel="modulepreload" href="${m}">`), `${m} is not preloaded in play.html`);
  assert.match(html, /class="pv-boot"/);
  assert.match(html, /localStorage\.getItem\('cgtb\.look'\)/);
});
