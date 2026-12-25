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
  const nav = source(`${nyra}/src/components/LandingNavigation.tsx`);
  assert.match(classic, /<LandingNavigation view="classic"/);
  assert.match(spatial, /<LandingNavigation view="spatial"/);
  assert.match(nav, /href="https:\/\/app\.projectnyra\.com"/);
  assert.match(nav, /href="\/3d"/);
  assert.match(nav, /href="\/"/);
  assert.match(nav, /aria-current=/);
  for (const name of ['cs1', 'cs2', 'cs3', 'cs4']) {
    assert.match(spatial, new RegExp(name));
    assert.ok(existsSync(`${nyra}/public/characters/${name}.png`));
  }
  assert.match(source(`${nyra}/src/app/3d/spatial.module.css`), /prefers-reduced-motion/);
});
test('RateHunter classic and spatial sites have reciprocal links', () => {
  assert.match(source('apps/ratehunter/src/app/page.tsx'), /href="https:\/\/3d\.ratehunter\.net"/);
  assert.match(source('apps/ratehunter-3d/index.html'), /href="https:\/\/ratehunter\.net"/);
  const ratehunter = source('apps/ratehunter/src/app/page.tsx');
  const spatial = source('apps/ratehunter-3d/index.html');
  assert.match(ratehunter, /phoneHref:\s*"tel:\+19494499570"/);
  assert.match(ratehunter, /emailHref:\s*"mailto:Ellisandersen@ratehunter\.net"/);
  assert.match(spatial, /class="button primary" href="tel:\+19494499570"/);
  assert.match(spatial, /href="mailto:Ellisandersen@ratehunter\.net"/);
  for (const content of [ratehunter, spatial]) {
    assert.doesNotMatch(content, /19493783133|eandersen@westcapitallending\.com|calendly\.com/i);
  }
});

test('Nyra disables decorative interaction motion for coarse pointers or reduced motion', () => {
  const effects = source(`${nyra}/src/components/NyraEffects.tsx`);
  assert.match(effects, /matchMedia\("\(pointer: fine\) and \(prefers-reduced-motion: no-preference\)"\)/);
  const homepage = source(`${nyra}/src/app/page.tsx`);
  assert.doesNotMatch(homepage, /useScroll\(|useTransform\(|heroOpacity/);
  assert.match(source(`${nyra}/src/app/globals.css`), /prefers-reduced-motion: reduce/);
});
