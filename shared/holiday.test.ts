import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HOLIDAY_DEFAULTS, bigDayDate, camClips, camPeriod, cleanHoliday, countdown, elfFor, holidayActive, niceLevel, niceScore, onNaughtyList,
  routePath, SLEIGH_DWELL, sleighAt, sleighRoute, splitJoke, zonedTime,
} from './holiday.ts';
import { HOLIDAY_TEXT, SLEIGH_STOPS } from './holiday-data.ts';

test('holiday settings are cleaned and default to off', () => {
  const s = cleanHoliday(undefined);
  assert.equal(s.mode, 'off');
  assert.deepEqual(s, HOLIDAY_DEFAULTS);
  const t = cleanHoliday({ mode: 'dates', from: '2026-12-01', to: 'nope', day: '13-40', elfPoints: 500, camUrl: 'javascript:alert(1)', place: { lat: 95, lon: 0 } });
  assert.equal(t.mode, 'dates');
  assert.equal(t.from, '2026-12-01');
  assert.equal(t.to, null);
  assert.equal(t.day, '12-25');
  assert.equal(t.elfPoints, 5);
  assert.equal(t.camUrl, '/holiday-cams');
  assert.equal(t.place, null);
  assert.equal(cleanHoliday({ camUrl: 'https://nas.local/cams/' }).camUrl, 'https://nas.local/cams');
});

test('holiday mode turns itself on and off between dates', () => {
  const s = { mode: 'dates' as const, from: '2026-12-01', to: '2027-01-01' };
  assert.equal(holidayActive(s, '2026-11-30'), false);
  assert.equal(holidayActive(s, '2026-12-01'), true);
  assert.equal(holidayActive(s, '2027-01-01'), true);
  assert.equal(holidayActive(s, '2027-01-02'), false);
  assert.equal(holidayActive({ mode: 'on', from: null, to: null }, '2026-06-01'), true);
  assert.equal(holidayActive({ mode: 'off', from: '2026-01-01', to: null }, '2026-06-01'), false);
  assert.equal(holidayActive({ mode: 'dates', from: null, to: null }, '2026-06-01'), false, 'dates mode with no dates stays off');
});

test('countdown to the big day in the home time zone', () => {
  const at = zonedTime('2026-12-25', '07:00', 'America/New_York');
  assert.equal(at.toISOString(), '2026-12-25T12:00:00.000Z');
  const c = countdown({ day: '12-25', time: '07:00' }, 'America/New_York', '2026-11-20', new Date('2026-11-20T12:00:00Z'));
  assert.equal(c.date, '2026-12-25');
  assert.equal(c.days, 35);
  assert.equal(c.sleeps, 35);
  assert.equal(c.party, false);
  const party = countdown({ day: '12-25', time: '07:00' }, 'America/New_York', '2026-12-25', new Date('2026-12-25T15:00:00Z'));
  assert.equal(party.party, true);
  assert.equal(party.msLeft, 0);
  // A week after, it counts to next year.
  assert.equal(bigDayDate({ day: '12-25' }, '2027-01-02'), '2027-12-25');
  assert.equal(bigDayDate({ day: '12-25' }, '2026-12-30'), '2026-12-25');
});

test('elf of the day', () => {
  const e = elfFor({ day: '12-25' }, '2026-12-01');
  assert.equal(e.trial, false);
  assert.equal(e.name, 'Elf Pip');
  assert.equal(e.joke.question, 'What do elves learn in school?');
  assert.equal(e.joke.answer, 'The elf-abet!');
  assert.equal(elfFor({ day: '12-25' }, '2026-12-31').index, 0, 'day 31 starts over');
  assert.equal(elfFor({ day: '12-25' }, '2026-11-20').trial, true);
  assert.equal(elfFor({ day: '12-25' }, '2026-12-02', 'es').name, HOLIDAY_TEXT.es.elves[1][0]);
  for (const lang of ['en', 'es', 'fr'] as const) assert.equal(HOLIDAY_TEXT[lang].elves.length, 30);
  assert.deepEqual(splitJoke('No question here'), { question: 'No question here', answer: '' });
});

test('nice meter', () => {
  assert.equal(niceScore({ done: 0, due: 0, kind: 0, penalties: 0 }), 75);
  assert.equal(niceScore({ done: 10, due: 10, kind: 0, penalties: 0 }), 100);
  assert.equal(niceScore({ done: 5, due: 10, kind: 0, penalties: 0 }), 70);
  assert.equal(niceScore({ done: 0, due: 10, kind: 0, penalties: 20 }), 0);
  assert.equal(niceScore({ done: 5, due: 10, kind: 2, penalties: 1 }), 71);
  assert.equal(niceScore({ done: 0, due: 0, kind: 0, penalties: 0, naughty: 7 }), 68, 'each naughty point takes one off');
  assert.equal(niceScore({ done: 0, due: 0, kind: 0, penalties: 0, naughty: 500 }), 0);
  assert.equal(niceScore({ done: 0, due: 0, kind: 0, penalties: 0, nicePoints: 7 }), 82, 'each nice point adds one');
  assert.equal(niceScore({ done: 0, due: 0, kind: 0, penalties: 0, naughty: 5, nicePoints: 8 }), 78);
  assert.equal(niceScore({ done: 0, due: 0, kind: 0, penalties: 0, nicePoints: 500 }), 100);
  assert.equal(onNaughtyList(34, 35), true);
  assert.equal(onNaughtyList(35, 35), false);
  assert.equal(onNaughtyList(0, 0), false, '0 turns the naughty list off');
  assert.equal(cleanHoliday({}).naughtyBelow, 35);
  assert.equal(cleanHoliday({ naughtyBelow: 50 }).naughtyBelow, 50);
  assert.equal(cleanHoliday({ naughtyBelow: 0 }).naughtyBelow, 0);
  assert.equal(cleanHoliday({ naughtyBelow: 101 }).naughtyBelow, 35);
  assert.equal(cleanHoliday({ naughtyBelow: 'x' }).naughtyBelow, 35);
  assert.equal(niceLevel(100), 4);
  assert.equal(niceLevel(75), 3);
  assert.equal(niceLevel(0), 0);
});

test('the sleigh flies east to west and reaches home at the ETA', () => {
  const home = { name: 'Springfield', lat: 39.8, lon: -89.6 };
  const r = sleighRoute({ day: '12-25', eta: '23:59', place: home }, 'America/Chicago', '2026-12-10');
  assert.equal(r.night, '2026-12-24');
  for (let i = 1; i < r.stops.length; i++) assert.ok(r.stops[i].t >= r.stops[i - 1].t, 'stops in time order');
  assert.equal(r.stops[0].northPole, true);
  assert.equal(r.stops.at(-1)!.northPole, true);
  const h = r.stops.find((s) => s.home)!;
  // 23:59 in Chicago (UTC-6) is 05:59 UTC the next day: 1799 minutes after 00:00 UTC on the 24th.
  assert.equal(h.t, 1799);
  assert.equal(r.homeT, 1799);
  assert.equal(sleighAt(r, 0).state, 'parked');
  assert.equal(sleighAt(r, r.stops[0].t - 60).state, 'pre');
  const at = sleighAt(r, r.homeT);
  assert.equal(at.state, 'fly');
  assert.ok(Math.abs(at.lat - home.lat) < 0.01 && Math.abs(at.lon - home.lon) < 0.01);
  assert.equal(sleighAt(r, r.stops.at(-1)!.t + 60).state, 'after');
  assert.ok(!routePath(r.stops.map((s) => [s.lat, s.lon])).includes('NaN'));
});

test('the sleigh visits every place and reaches Salem, VA at 2 AM on Christmas morning', () => {
  const salem = { name: 'Salem, VA', lat: 37.29, lon: -80.05 };
  const r = sleighRoute({ day: '12-25', eta: '02:00', place: salem }, 'America/New_York', '2026-12-20');
  const at = (t: number) => new Date(Date.parse(`${r.night}T00:00:00Z`) + t * 60e3);
  const home = r.stops.find((s) => s.home)!;
  assert.equal(at(home.t).toISOString(), '2026-12-25T07:00:00.000Z');
  // Every place is on the route (named with its state or country), in time order.
  const names = r.stops.filter((s) => !s.northPole && !s.home).map((s) => s.name);
  assert.equal(names.length, SLEIGH_STOPS.length);
  for (const n of ['Lynchburg, Virginia', 'Atlanta, Georgia', 'Bethlehem, Palestine', 'Sydney, Australia', 'Honolulu, Hawaii', 'Singapore']) assert.ok(names.includes(n), n);
  for (let i = 1; i < r.stops.length; i++) assert.ok(r.stops[i].t > r.stops[i - 1].t, `${r.stops[i - 1].name} before ${r.stops[i].name}`);
  // Each one is reached within about half an hour of 2 AM local time.
  for (const [city, region, , , off] of SLEIGH_STOPS) {
    const s = r.stops.find((x) => x.name === (city === region ? city : `${city}, ${region}`))!;
    const local = (((s.t + off * 60) % 1440) + 1440) % 1440;
    assert.ok(Math.abs(local - 120) <= 31, `${city} at ${Math.floor(local / 60)}:${Math.round(local % 60)}`);
  }
  // He lands at each stop and stays a moment before flying on.
  const i = r.stops.findIndex((s) => s.name === 'Atlanta, Georgia');
  const p = sleighAt(r, r.stops[i].t + 0.1);
  assert.equal(p.landed, true);
  assert.equal(p.i, i);
  assert.equal(p.lat, r.stops[i].lat);
  const h = sleighAt(r, home.t + 0.5);
  assert.ok(h.landed && h.toHome < 0 && Math.abs(h.lon - salem.lon) < 0.01);
  assert.equal(sleighAt(r, home.t + SLEIGH_DWELL + 0.1).landed, false);
});

test('the default lands at 2 AM and places right by home are left out', () => {
  assert.equal(HOLIDAY_DEFAULTS.eta, '02:00');
  const r = sleighRoute({ day: '12-25', eta: '02:00', place: { name: 'Our house', lat: 37.4, lon: -79.1 } }, 'America/New_York', '2026-12-20');
  assert.equal(r.stops.filter((s) => s.name.startsWith('Lynchburg')).length, 0);
  assert.equal(r.stops.filter((s) => s.home).length, 1);
});

test('cams pick a scene by the time of day', () => {
  assert.equal(camPeriod(4 * 60), 'evening');
  assert.equal(camPeriod(6 * 60), 'morning');
  assert.equal(camPeriod(12 * 60), 'day');
  assert.equal(camPeriod(20 * 60), 'evening');
  assert.equal(camClips({ cams: 'off', camUrl: '' }, 'day').length, 0);
  assert.equal(camClips({ cams: 'local', camUrl: '/holiday-cams' }, 'day')[0], '/holiday-cams/cam1_day.mp4');
  assert.match(camClips({ cams: 'hosted', camUrl: '' }, 'morning')[3], /^https:\/\/github\.com\/DKAnord\/nordpol-card\/releases\/download\/media\/cam4_morning\.mp4$/);
});
