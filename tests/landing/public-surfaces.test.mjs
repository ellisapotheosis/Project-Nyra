import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const nyra = 'apps/projectnyra-landing';
const source = (file) => readFileSync(file, 'utf8');
test('Nyra links a separate spatial experience from its server-renderable classic landing', () => {
  const classic = source(`${nyra}/src/app/page.tsx`);
  assert.match(classic, /href="\/3d"/);
  assert.doesNotMatch(classic, /\{mounted &&/);
  const spatial = source(`${nyra}/src/app/3d/page.tsx`);
  assert.match(spatial, /href="\/"/);
  assert.match(spatial, /app\.projectnyra\.com/);
  for (const name of ['cs1', 'cs2', 'cs3', 'cs4']) {
    assert.match(spatial, new RegExp(name));
    assert.ok(existsSync(`${nyra}/public/characters/${name}.png`));
  }
  assert.match(source(`${nyra}/src/app/3d/spatial.module.css`), /prefers-reduced-motion/);
});
test('RateHunter classic and spatial sites have reciprocal links', () => {
  assert.match(source('apps/ratehunter/src/app/page.tsx'), /href="https:\/\/3d\.ratehunter\.net"/);
  assert.match(source('apps/ratehunter-3d/index.html'), /href="https:\/\/ratehunter\.net"/);
});

test('Nyra disables decorative interaction motion for coarse pointers or reduced motion', () => {
  const effects = source(`${nyra}/src/components/NyraEffects.tsx`);
  assert.match(effects, /matchMedia\("\(pointer: fine\) and \(prefers-reduced-motion: no-preference\)"\)/);
  const homepage = source(`${nyra}/src/app/page.tsx`);
  assert.match(homepage, /style=\{reduceMotion \? undefined : \{ opacity: heroOpacity, y: heroY \}\}/);
  assert.match(source(`${nyra}/src/app/globals.css`), /prefers-reduced-motion: reduce/);
});
