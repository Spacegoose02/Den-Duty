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

test('santa tv: parents can upload a video as a clip, and removing the clip deletes it', async (t) => {
  const { execFileSync } = await import('node:child_process');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  let video: Buffer;
  try {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'santa-up-')), 'tiny.mp4');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=10', '-t', '2', '-pix_fmt', 'yuv420p', out]);
    video = fs.readFileSync(out);
  } catch {
    t.skip('needs ffmpeg');
    return;
  }
  const { call, mom, base, tablet } = await family();
  const up = (jar: object, body: Buffer, q: string) => call(jar as never, 'POST', `${base}/santa-tv/clips/upload?${q}`, body, { 'content-type': 'application/octet-stream' });
  assert.equal((await up(tablet, video, 'ext=mp4')).status, 403);
  const bad = await up(mom, Buffer.from('not a video at all'), 'ext=mp4');
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /isn't a video/);
  assert.equal((await up(mom, video, 'ext=exe')).status, 400, 'only video files');

  const res = await up(mom, video, 'ext=mp4&title=Reindeer%20Stables&city=Paris&when=night');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const clip = res.body.settings.clips.at(-1);
  assert.match(clip.url, /^upload:u[a-z0-9]+\.mp4$/);
  assert.deepEqual([clip.title, clip.city, clip.when], ['Reindeer Stables', 'Paris', 'night']);
  assert.equal(res.body.clips[clip.id].state, 'ready');
  const file = path.join(res.body.folder, '..', 'uploads', clip.url.slice('upload:'.length));
  assert.ok(fs.existsSync(file), 'kept on the server');

  // Removed from the list: its file goes (once it's a minute old, so one being added isn't caught).
  fs.utimesSync(file, new Date(Date.now() - 120_000), new Date(Date.now() - 120_000));
  await call(mom, 'PUT', `${base}/santa-tv`, { clips: res.body.settings.clips.filter((c: { id: string }) => c.id !== clip.id) });
  assert.ok(!fs.existsSync(file), 'deleted');
});

test('Santa TV: upgraded radar, 9-reindeer sleigh, aurora, and wipe transition render cleanly', async () => {
  const { HOLIDAY_DEFAULTS, sleighRoute } = await import('../../shared/holiday.ts');
  const { Picture, camWipe } = await import('./santatv/picture.ts');

  const route = sleighRoute({ ...HOLIDAY_DEFAULTS, place: { name: 'Salem, Virginia', lat: 37.29, lon: -80.05 } }, 'America/New_York', '2026-12-23');
  const pic = new Picture();

  // Countdown (parked with aurora + North Pole launchpad)
  const countdown = await pic.tracker({ route, now: new Date('2026-12-23T20:30:07Z'), timeZone: 'America/New_York', lang: 'en', practice: false }, 4.2);
  assert.equal(countdown.length, 1280 * 720 * 4);

  // Live flight (9 reindeer + stardust + radar sweep + terminator)
  const live = await pic.tracker({ route, now: new Date('2026-12-25T06:00:00Z'), timeZone: 'America/New_York', lang: 'en', practice: false }, 12.7);
  assert.equal(live.length, 1280 * 720 * 4);

  // Wipe transition mutates CAM pixels safely
  const before = Buffer.from(live);
  camWipe(live, 0.5);
  assert.notEqual(Buffer.compare(before, live), 0);
});
