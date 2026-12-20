import { test } from 'node:test';
import assert from 'node:assert/strict';
import { family } from './test-helpers.ts';

test('santa tv: off by default, parents set it up, the M3U and guide work only while it is on', async () => {
  const { call, mom, base, tablet } = await family();
  const first = (await call(mom, 'GET', `${base}/santa-tv`)).body;
  assert.equal(first.settings.on, false);
  assert.ok(first.settings.token.length >= 20, 'a secret link is made');
  assert.equal(first.links.m3u, `/api/santa-tv/${first.settings.token}.m3u`);
  assert.equal((await call(mom, 'GET', `${base}/santa-tv`)).body.settings.token, first.settings.token, 'and kept');
  // Off: the links lead nowhere.
  assert.equal((await call({}, 'GET', first.links.m3u)).status, 404);
  // The tablet can't see or change it.
  assert.equal((await call(tablet, 'GET', `${base}/santa-tv`)).status, 403);
  assert.equal((await call(tablet, 'PUT', `${base}/santa-tv`, { on: true })).status, 403);

  const saved = (await call(mom, 'PUT', `${base}/santa-tv`, {
    on: true, clipSec: 99, every: 5, radioUrl: 'javascript:alert(1)', token: 'mine-now-please-ok-yes',
    clips: [
      { url: 'https://www.youtube.com/watch?v=MpjBWBOlOA4', title: 'First Person Santa' },
      { url: 'https://www.youtube.com/watch?v=ynTNsdtmrdM&list=RDynTNsdtmrdM', title: 'New York', city: 'New York', start: '30', when: 'night' },
      { url: 'file:///etc/passwd', title: 'nope' },
    ],
  })).body.settings;
  assert.equal(saved.on, true);
  assert.equal(saved.clipSec, 30, 'clip breaks are kept short');
  assert.equal(saved.every, 15);
  assert.equal(saved.radioUrl, '', 'only web addresses for the radio');
  assert.equal(saved.token, first.settings.token, "the link can't be set by hand");
  assert.equal(saved.clips.length, 2, 'only web links for clips');
  assert.deepEqual([saved.clips[1].city, saved.clips[1].start, saved.clips[1].when, saved.clips[0].when], ['New York', 30, 'night', 'any']);
  // A partial save keeps the rest.
  assert.equal((await call(mom, 'PUT', `${base}/santa-tv`, { radioUrl: 'http://subwave.local:8000/stream.mp3' })).body.settings.clips.length, 2);

  // The playlist points TV apps back at the address they used.
  const list = await call({}, 'GET', first.links.m3u, undefined, { host: 'den.home:8080' });
  assert.equal(list.status, 200);
  assert.match(String(list.body), /^#EXTM3U url-tvg="http:\/\/den\.home:8080\/api\/santa-tv\/.+\.xml"/);
  assert.match(String(list.body), new RegExp(`\\nhttp://den\\.home:8080/api/santa-tv/${first.settings.token}/live\\.m3u8\\n`));
  const guide = await call({}, 'GET', first.links.guide);
  assert.equal(guide.status, 200);
  assert.equal((String(guide.body).match(/<programme /g) ?? []).length, 48);
  assert.equal((await call({}, 'GET', '/api/santa-tv/logo.png')).headers['content-type'], 'image/png');
  assert.equal((await call({}, 'GET', '/api/santa-tv/short.m3u')).status, 404);

  // A still of the channel for the settings card.
  const still = await call(mom, 'GET', `${base}/santa-tv/preview.png?at=2026-12-24T22:00:00Z`);
  assert.equal(still.status, 200);
  assert.equal(still.headers['content-type'], 'image/png');

  // Resetting the link retires the old one.
  const reset = (await call(mom, 'POST', `${base}/santa-tv/reset-link`, {})).body;
  assert.notEqual(reset.settings.token, first.settings.token);
  assert.equal((await call({}, 'GET', first.links.m3u)).status, 404);
  assert.equal((await call({}, 'GET', reset.links.m3u)).status, 200);
  // Turning it off closes the channel.
  await call(mom, 'PUT', `${base}/santa-tv`, { on: false });
  assert.equal((await call({}, 'GET', reset.links.m3u)).status, 404);
});

test('Santa TV: ffmpeg errors name the real reason, not the generic last line', async () => {
  const { ffmpegError } = await import('./santatv/channel.ts');
  const stderr = [
    '[tcp @ 0x55d1c2a0] Connection to tcp://127.0.0.1:1 failed: Connection refused',
    '[in#0 @ 0x55d1c100] Error opening input: Connection refused',
    'Error opening input file http://127.0.0.1:1/stream.mp3.',
    'Error opening input files: Connection refused',
  ].join('\n');
  const msg = ffmpegError(stderr) ?? '';
  assert.match(msg, /Connection refused/);
  assert.doesNotMatch(msg, /0x55d1/);
  assert.doesNotMatch(msg, /Error opening input files/);
});
