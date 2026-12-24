import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOLIDAY_DEFAULTS, sleighRoute } from './holiday.ts';
import { cityMatches, clipWindow, cleanSantaTv, northPoleCamClips, playsNow, sleighWeatherLine, trackerMoment, weatherBreakDue, weatherStreamUrl, practiceStops, PRACTICE_STRETCH } from './santatv.ts';

test('santa tv: a clip set for a city matches the stop names', () => {
  assert.equal(cityMatches('New York', 'New York City, New York'), true);
  assert.equal(cityMatches('new york city', 'New York City, New York'), true);
  assert.equal(cityMatches('Paris', 'Paris, France'), true);
  assert.equal(cityMatches('Quebec', 'Québec City, Québec'), true, 'accents and case do not matter');
  assert.equal(cityMatches('York', 'New York City, New York'), true);
  assert.equal(cityMatches('Ork', 'New York City, New York'), false, 'whole words only');
  assert.equal(cityMatches('', 'Paris, France'), false);
});

test('santa tv: each break shows the next stretch of a long clip', () => {
  let cur = 0;
  const seen: number[] = [];
  for (let i = 0; i < 12; i++) {
    const w = clipWindow({ start: null }, 108, cur, 12);
    seen.push(w.from);
    cur = w.next;
  }
  assert.deepEqual(seen.slice(0, 11), [0, 12, 24, 36, 48, 60, 72, 84, 96, 0, 12], 'wraps at the end');
  assert.equal(clipWindow({ start: 30 }, 108, 50, 12).from, 30, 'a set start always starts there');
  assert.equal(clipWindow({ start: 200 }, 108, 0, 12).from, 96, 'but not past the end');
});

test('santa tv: settings are cleaned', () => {
  const s = cleanSantaTv({ every: 'x', clipSec: 3, clips: Array.from({ length: 80 }, (_, i) => ({ url: `https://e.com/${i}.mp4`, id: 'same' })) }, 't'.repeat(24));
  assert.equal(s.every, 45);
  assert.equal(s.clipSec, 5);
  assert.equal(s.clips.length, 60);
  assert.equal(new Set(s.clips.map((c) => c.id)).size, 60, 'ids are unique');
  assert.equal(s.practice, true);
});

test('santa tv: before the night, practice flights at the real pace; on the night, the real thing', () => {
  const route = sleighRoute({ ...HOLIDAY_DEFAULTS, place: { name: 'Salem', lat: 37.29, lon: -80.05 } }, 'America/New_York', '2026-12-20');
  const hour = Math.floor(Date.parse('2026-12-20T03:00:00Z') / 3600e3) * 3600e3;
  assert.equal(trackerMoment(route, new Date(hour + 30_000), true).practice, false, 'five minutes of countdown on the hour');
  const a = trackerMoment(route, new Date(hour + PRACTICE_STRETCH * 1000 + 10_000), true);
  const b = trackerMoment(route, new Date(hour + PRACTICE_STRETCH * 1000 + 70_000), true);
  assert.equal(a.practice, true);
  assert.equal(a.p.state, 'fly');
  assert.ok(Math.abs(b.min - a.min - 1) < 1e-6, 'one minute of the night per real minute');
  const next = trackerMoment(route, new Date(hour + 2 * PRACTICE_STRETCH * 1000 + 10_000), true);
  assert.ok(next.min > a.min + 5, 'the next stretch drops in further along the route');
  // Each drop-in starts just before a landing, and home is visited every hour.
  const landed = Array.from({ length: 11 }, (_, k) => trackerMoment(route, new Date(hour + (k + 1) * PRACTICE_STRETCH * 1000 + 100_000), true));
  assert.ok(landed.every((m) => m.p.landed));
  assert.ok(landed.some((m) => route.stops[m.p.i].home), 'home is one of the stops');
  const nextHour = practiceStops(route, 1), thisHour = practiceStops(route, 0);
  assert.notDeepEqual(nextHour, thisHour, 'a different set of places each hour');
  assert.equal(trackerMoment(route, new Date(hour + 600_000), false).p.state, 'parked', 'practice off: just the countdown');
  const real = trackerMoment(route, new Date('2026-12-25T03:00:00Z'), true);
  assert.equal(real.practice, false);
  assert.equal(real.p.state, 'fly');
});

test('santa tv: clips can be for before Christmas Eve, the night itself, or both', () => {
  const s = cleanSantaTv({ clips: [
    { url: 'https://e.com/a.mp4', when: 'before' }, { url: 'https://e.com/b.mp4', when: 'night' },
    { url: 'https://e.com/c.mp4' }, { url: 'https://e.com/d.mp4', when: 'sometimes' },
  ] }, 't'.repeat(24));
  assert.deepEqual(s.clips.map((c) => c.when), ['before', 'night', 'any', 'any'], 'older clips and odd values play both times');
  assert.equal(playsNow('before', false), true);
  assert.equal(playsNow('before', true), false);
  assert.equal(playsNow('night', false), false, 'not during the countdown or a practice flight');
  assert.equal(playsNow('night', true), true);
  assert.equal(playsNow('any', true) && playsNow('any', false), true);
});

test('santa tv: the family can add Elf News lines and pick the crawl speed', () => {
  const d = cleanSantaTv({}, 't'.repeat(24));
  assert.deepEqual(d.news, []);
  assert.equal(d.crawlSpeed, 'normal');
  const s = cleanSantaTv({ news: ['  Bedtime   is 8!  ', '', 42, 'x'.repeat(300), ...Array(30).fill('more')], crawlSpeed: 'fast' }, 't'.repeat(24));
  assert.equal(s.news[0], 'Bedtime is 8!');
  assert.equal(s.news[1].length, 140, 'long lines are cut');
  assert.equal(s.news.length, 20, 'blank lines dropped, twenty at most');
  assert.equal(cleanSantaTv({ crawlSpeed: 'warp' }, 't'.repeat(24)).crawlSpeed, 'normal');
});

test('santa tv: weather breaks tune in to Weather Scout\'s channel', () => {
  const d = cleanSantaTv({}, 't'.repeat(24));
  assert.equal(d.weather, true);
  assert.equal(d.weatherTheme, 'christmas', "Rocky's Christmas by default");
  const odd = cleanSantaTv({ weatherTheme: 'toString', weatherEvery: 99, weatherSec: 2 }, 't'.repeat(24));
  assert.equal(odd.weatherTheme, 'christmas', 'only a real channel');
  assert.equal(odd.weatherEvery, 10);
  assert.equal(odd.weatherSec, 10);
  assert.equal(weatherStreamUrl('http://ws.local:8080/', 'wsk_a b', 'christmas'), 'http://ws.local:8080/channel/live/christmas/index.m3u8?key=wsk_a%20b');
  assert.equal(weatherStreamUrl('http://ws.local/weather', null, 'kids'), 'http://ws.local/weather/channel/live/kids/index.m3u8');
  // Every third break, and every break with no clips.
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((b) => weatherBreakDue(b, 3, 4)), [false, false, true, false, false, true]);
  assert.deepEqual([0, 1, 2].map((b) => weatherBreakDue(b, 3, 0)), [true, true, true]);
  assert.deepEqual([0, 1].map((b) => weatherBreakDue(b, 1, 4)), [true, true]);
});

test('santa tv: the crawl says the weather at home, sleigh-pilot style', () => {
  assert.equal(sleighWeatherLine({ place: 'Salem', temp: 28, unit: '°F', icon: 'snow', label: 'Light snow', alert: null }, 'Home'),
    'Weather Scout in Salem: 28°F and light snow. Perfect sleigh weather!');
  assert.match(sleighWeatherLine({ place: null, temp: 40, unit: '°', icon: 'fog', label: 'Fog', alert: 'Winter Storm Warning' }, 'Our house')!,
    /^Weather Scout in Our house: 40° and fog\. Foggy! .* Weather alert: Winter Storm Warning\.$/);
  assert.equal(sleighWeatherLine({ place: 'X', temp: null, unit: '°', icon: 'clear', label: '', alert: null }, 'Home'), null);
  assert.equal(sleighWeatherLine(null, 'Home'), null);
});

test('santa tv: Holiday mode North Pole cams play before Christmas Eve by time of day', () => {
  assert.equal(cleanSantaTv({}, 't'.repeat(24)).northPoleCams, true);
  assert.equal(cleanSantaTv({ northPoleCams: false }, 't'.repeat(24)).northPoleCams, false);
  const cams = northPoleCamClips(HOLIDAY_DEFAULTS, 'America/New_York', new Date('2026-12-23T19:00:00Z')); // 2 PM EST -> day
  assert.equal(cams.length, 4);
  assert.equal(cams[1].title, 'TOY WORKSHOP');
  assert.equal(cams[1].when, 'before');
  assert.match(cams[1].url, /\/cam2_day\.mp4$/);
  assert.equal(northPoleCamClips({ ...HOLIDAY_DEFAULTS, cams: 'off' }, 'America/New_York', new Date()).length, 0);
});

