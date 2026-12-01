import { test } from 'node:test';
import assert from 'node:assert/strict';
import { family } from './test-helpers.ts';
import { DOODLES_KEPT } from './routes/doodles.ts';

// A tiny real PNG (1x1), as the canvas would send it.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('drawing board: the tablet draws, the wall shows the newest, parents take them down', async () => {
  const { call, mom, base, ava, ben, tablet, asKid } = await family();

  // On by default, nothing drawn yet.
  let w = (await call(tablet, 'GET', '/api/kiosk/wall')).body;
  assert.equal(w.settings.draw, true);
  assert.deepEqual(w.doodles, []);
  assert.ok(w.home.id, 'the wall knows its home, to save drawings');

  // The tablet saves one with an artist picked; nonsense is refused.
  assert.equal((await call(tablet, 'POST', `${base}/doodles`, { image: 'data:text/html;base64,PGI+' })).status, 400);
  assert.equal((await call(tablet, 'POST', `${base}/doodles`, { image: PNG, kidId: 'nope' })).status, 400);
  const d = (await call(tablet, 'POST', `${base}/doodles`, { image: PNG, kidId: ben.id })).body;
  assert.equal(d.by.name, 'Benedict');
  const img = await call(tablet, 'GET', d.url);
  assert.equal(img.status, 200);
  assert.equal(img.headers['content-type'], 'image/png');

  // A kid signed in on the tablet is always the artist, whatever is sent.
  await asKid(ava);
  const d2 = (await call(tablet, 'POST', `${base}/doodles`, { image: PNG, kidId: ben.id })).body;
  assert.equal(d2.by.name, 'Avaleigh');
  // Kids can't take pictures down; parents can.
  assert.equal((await call(tablet, 'DELETE', `${base}/doodles/${d.id}`)).status, 403);
  await call(tablet, 'POST', '/api/kiosk/kid/logout', {});

  w = (await call(tablet, 'GET', '/api/kiosk/wall')).body;
  assert.deepEqual(w.doodles.map((x: { id: string }) => x.id), [d2.id, d.id], 'newest first');
  assert.equal((await call(mom, 'DELETE', `${base}/doodles/${d.id}`)).status, 200);
  assert.equal((await call(tablet, 'GET', d.url)).status, 404);
  assert.equal((await call(mom, 'GET', `${base}/doodles`)).body.length, 1);

  // Only the newest ones are kept.
  for (let i = 0; i < DOODLES_KEPT + 2; i++) await call(tablet, 'POST', `${base}/doodles`, { image: PNG });
  const all = (await call(mom, 'GET', `${base}/doodles`)).body;
  assert.equal(all.length, DOODLES_KEPT);
  assert.ok(!all.some((x: { id: string }) => x.id === d2.id), 'the oldest went');
  assert.equal((await call(tablet, 'GET', d2.url)).status, 404);

  // Turning the board off hides it from the wall.
  await call(mom, 'PATCH', `${base}/wall`, { draw: false });
  w = (await call(tablet, 'GET', '/api/kiosk/wall')).body;
  assert.equal(w.settings.draw, false);
  assert.deepEqual(w.doodles, []);
});

test('wall screensaver settings: off by default, minutes checked', async () => {
  const { call, mom, base, tablet } = await family();
  let w = (await call(tablet, 'GET', '/api/kiosk/wall')).body;
  assert.deepEqual(w.settings.screensaver, { on: false, minutes: 10 });
  assert.equal((await call(mom, 'PATCH', `${base}/wall`, { screensaver: { minutes: 0 } })).status, 400);
  assert.equal((await call(mom, 'PATCH', `${base}/wall`, { screensaver: { minutes: 2.5 } })).status, 400);
  const s = (await call(mom, 'PATCH', `${base}/wall`, { screensaver: { on: true, minutes: 3 } })).body;
  assert.deepEqual(s.screensaver, { on: true, minutes: 3 });
  assert.equal(s.draw, true, 'other settings stay');
  w = (await call(tablet, 'GET', '/api/kiosk/wall')).body;
  assert.deepEqual(w.settings.screensaver, { on: true, minutes: 3 });
});
