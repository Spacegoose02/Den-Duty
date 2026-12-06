import { test } from 'node:test';
import assert from 'node:assert/strict';
import { family, fakeClaude, type Sent } from './test-helpers.ts';
import { cleanRoom, expireHassCache, houseLive, RECENT_MS, setHassFetch } from './routes/housemap.ts';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.ha-long-lived-token';

/** A small stand-in for Home Assistant: a few entities, and the service calls it was asked to make. */
function fakeHass() {
  const now = new Date().toISOString();
  const states: Record<string, { state: string; attributes: Record<string, unknown>; last_changed: string }> = {
    'light.kitchen': { state: 'on', attributes: { friendly_name: 'Kitchen' }, last_changed: now },
    'light.kitchen_island': { state: 'off', attributes: { friendly_name: 'Island' }, last_changed: now },
    'switch.den_lamp': { state: 'off', attributes: { friendly_name: 'Den lamp' }, last_changed: now },
    'binary_sensor.kitchen_motion': { state: 'on', attributes: { friendly_name: 'Kitchen motion', device_class: 'motion' }, last_changed: now },
    'binary_sensor.den_motion': { state: 'off', attributes: { device_class: 'motion' }, last_changed: new Date(Date.now() - 30_000).toISOString() },
    'binary_sensor.back_door': { state: 'off', attributes: { device_class: 'door' }, last_changed: now },
    'sensor.temp': { state: '70', attributes: {}, last_changed: now },
  };
  const calls: { url: string; body: unknown }[] = [];
  let down = false;
  setHassFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
    if (down) throw new Error('ECONNREFUSED');
    const url = String(input);
    if ((init?.headers as Record<string, string>).authorization !== `Bearer ${TOKEN}`) return Response.json({ message: 'nope' }, { status: 401 });
    if (url === 'http://ha.lan:8123/api/config') return Response.json({ location_name: 'Our House', version: '2026.12.0' });
    if (url === 'http://ha.lan:8123/api/states') return Response.json(Object.entries(states).map(([entity_id, s]) => ({ entity_id, ...s })));
    const m = /\/api\/services\/(light|switch)\/turn_(on|off)$/.exec(url);
    if (m) {
      const body = JSON.parse(String(init?.body)) as { entity_id: string[] };
      calls.push({ url, body });
      for (const id of body.entity_id) states[id].state = m[2];
      return Response.json([]);
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch);
  return { states, calls, setDown: (v: boolean) => { down = v; } };
}

test('rooms are cleaned: a name, corners on the canvas, known things and entity ids only', () => {
  const r = cleanRoom({
    name: '  Kitchen ', kind: 'kitchen', points: [[-5, 0], [400, 0], [400, 9999], [0, 300], ['x', 1]],
    things: [{ kind: 'stove', x: 50, y: 50 }, { kind: 'rocket', x: 1, y: 1 }],
    lights: ['light.kitchen', 'light.kitchen', 'lock.front_door', 'switch.x'], motion: ['binary_sensor.m', 'sensor.temp'],
  }, 700)!;
  assert.equal(r.name, 'Kitchen');
  assert.deepEqual(r.points, [[0, 0], [400, 0], [400, 700], [0, 300]]);
  assert.deepEqual(r.things, [{ kind: 'stove', x: 50, y: 50 }]);
  assert.deepEqual(r.lights, ['light.kitchen', 'switch.x']);
  assert.deepEqual(r.motion, ['binary_sensor.m']);
  assert.equal(cleanRoom({ name: 'Line', points: [[0, 0], [100, 0], [200, 0]] }, 700), null, 'a flat shape is not a room');
  assert.equal(cleanRoom({ name: '', points: [[0, 0], [100, 0], [100, 100]] }, 700), null);
  assert.equal(cleanRoom({ name: 'Odd', kind: 'dungeon', points: [[0, 0], [100, 0], [100, 100]] }, 700)!.kind, 'room');
});

test('parents link Home Assistant, draw rooms, and the map shows lights and footprints', async () => {
  const { db, call, mom, base, tablet, ava, asKid } = await family();
  const ha = fakeHass();

  // Nothing yet; only parents can change things, and the wall can't look until it's turned on.
  let map = (await call(mom, 'GET', `${base}/house`)).body;
  assert.deepEqual(map.floors, []);
  assert.equal(map.settings.style, 'inked');
  assert.equal(map.hass.linked, false);
  assert.equal((await call(tablet, 'GET', `${base}/house`)).status, 403);
  assert.equal((await call(tablet, 'PUT', `${base}/house/hass`, { url: 'http://ha.lan:8123', token: TOKEN })).status, 403);

  // Linking: an http(s) address and a token, stored sealed.
  assert.equal((await call(mom, 'PUT', `${base}/house/hass`, { url: 'ftp://ha.lan' , token: TOKEN })).status, 400);
  assert.equal((await call(mom, 'PUT', `${base}/house/hass`, { url: 'http://ha.lan:8123' })).status, 400, 'needs a token the first time');
  assert.equal((await call(mom, 'PUT', `${base}/house/hass`, { url: 'http://ha.lan:8123/', token: TOKEN })).body.url, 'http://ha.lan:8123');
  const raw = db.prepare('SELECT hass_token FROM homes').get() as { hass_token: string };
  assert.ok(!raw.hass_token.includes(TOKEN));
  map = (await call(mom, 'GET', `${base}/house`)).body;
  assert.deepEqual(map.hass, { url: 'http://ha.lan:8123', linked: true, tokenHint: '…oken' });
  const t = (await call(mom, 'POST', `${base}/house/hass/test`)).body;
  assert.deepEqual(t, { ok: true, name: 'Our House', version: '2026.12.0', lights: 3, sensors: 3 });
  const ents = (await call(mom, 'GET', `${base}/house/entities`)).body;
  assert.deepEqual(ents.lights.map((e: { id: string }) => e.id), ['light.kitchen', 'light.kitchen_island', 'switch.den_lamp']);
  assert.deepEqual(ents.sensors.map((e: { id: string }) => e.id), ['binary_sensor.den_motion', 'binary_sensor.kitchen_motion', 'binary_sensor.back_door'], 'motion sensors first');

  // A floor with a picture, and two rooms.
  const floor = (await call(mom, 'POST', `${base}/house/floors`, { aspect: 0.5 })).body;
  assert.equal(floor.name, 'Main floor');
  assert.equal(floor.height, 500);
  const pic = (await call(mom, 'PATCH', `${base}/house/floors/${floor.id}`, { image: PNG, name: 'Upstairs' })).body;
  assert.equal(pic.name, 'Upstairs');
  assert.ok(pic.image);
  assert.equal((await call(mom, 'GET', pic.image)).headers['content-type'], 'image/png');
  const saved = (await call(mom, 'PUT', `${base}/house/floors/${floor.id}/rooms`, { rooms: [
    { name: 'Kitchen', kind: 'kitchen', points: [[0, 0], [500, 0], [500, 500], [0, 500]], lights: ['light.kitchen', 'light.kitchen_island'], motion: ['binary_sensor.kitchen_motion'] },
    { name: 'Den', kind: 'living', points: [[500, 0], [1000, 0], [1000, 500], [500, 500]], lights: ['switch.den_lamp'], motion: ['binary_sensor.den_motion'], things: [{ kind: 'sofa', x: 700, y: 200 }] },
  ] })).body;
  assert.equal(saved.rooms.length, 2);
  const [kitchen, den] = saved.rooms;
  assert.equal((await call(mom, 'PUT', `${base}/house/floors/${floor.id}/rooms`, { rooms: [{ name: 'Bad', points: [[0, 0]] }] })).status, 400);

  // Live: the kitchen has one of two lights on and someone in it; the den was walked through a moment ago.
  let live = (await call(mom, 'GET', `${base}/house/live`)).body;
  assert.equal(live.ok, true);
  assert.deepEqual(live.rooms[kitchen.id], { lightsOn: 1, lights: 2, motion: 'now' });
  assert.deepEqual(live.rooms[den.id], { lightsOn: 0, lights: 1, motion: 'recent' });
  const later = await houseLive(db, base.split('/').pop()!, Date.now() + RECENT_MS);
  assert.equal(later.rooms[den.id].motion, null, 'footprints fade after a while');

  // A tap flips a room: the kitchen had a light on, so everything goes off; the den lamp (a switch) goes on.
  assert.deepEqual((await call(mom, 'POST', `${base}/house/rooms/${kitchen.id}/lights`, {})).body, { on: false });
  assert.deepEqual(ha.calls.at(-1), { url: 'http://ha.lan:8123/api/services/light/turn_off', body: { entity_id: ['light.kitchen', 'light.kitchen_island'] } });
  await call(mom, 'POST', `${base}/house/rooms/${den.id}/lights`, { on: true });
  assert.equal(ha.calls.at(-1)!.url, 'http://ha.lan:8123/api/services/switch/turn_on');
  live = (await call(mom, 'GET', `${base}/house/live`)).body;
  assert.equal(live.rooms[kitchen.id].lightsOn, 0);
  assert.equal(live.rooms[den.id].lightsOn, 1);

  // On the wall: the tablet sees rooms but never the entity ids, and can't switch until a parent allows it.
  await call(mom, 'PUT', `${base}/house/settings`, { wall: true, style: 'arcade' });
  assert.equal((await call(mom, 'PUT', `${base}/house/settings`, { style: 'disco' })).status, 400);
  assert.equal((await call(tablet, 'GET', '/api/kiosk/wall')).body.houseMap, true);
  const seen = (await call(tablet, 'GET', `${base}/house`)).body;
  assert.equal(seen.hass, null);
  assert.equal(seen.settings.style, 'arcade');
  assert.equal(seen.canSwitch, false);
  assert.deepEqual(seen.floors[0].rooms[0].lights, ['', ''], 'only how many, not which');
  assert.equal((await call(tablet, 'GET', `${base}/house/live`)).status, 200);
  assert.equal((await call(tablet, 'GET', pic.image)).status, 200);
  await asKid(ava);
  assert.equal((await call(tablet, 'POST', `${base}/house/rooms/${den.id}/lights`, {})).status, 403);
  await call(mom, 'PUT', `${base}/house/settings`, { kidsLights: true });
  assert.deepEqual((await call(tablet, 'POST', `${base}/house/rooms/${den.id}/lights`, {})).body, { on: false });
  assert.equal((await call(tablet, 'PUT', `${base}/house/floors/${floor.id}/rooms`, { rooms: [] })).status, 403);

  // Home Assistant being down: the map still draws, just without lights.
  ha.setDown(true);
  expireHassCache();
  live = (await call(mom, 'GET', `${base}/house/live`)).body;
  assert.equal(live.ok, false);
  assert.equal(live.rooms[kitchen.id].lightsOn, 0);
  assert.equal((await call(mom, 'POST', `${base}/house/rooms/${kitchen.id}/lights`, { on: true })).status, 502);
  ha.setDown(false);

  // A new picture shape squeezes the rooms to match.
  const squeezed = (await call(mom, 'PATCH', `${base}/house/floors/${floor.id}`, { aspect: 1 })).body;
  assert.deepEqual(squeezed.rooms[0].points, [[0, 0], [500, 0], [500, 1000], [0, 1000]]);

  // Unlinking, and deleting the floor takes its rooms and picture with it.
  await call(mom, 'PUT', `${base}/house/hass`, { url: null });
  assert.equal((await call(mom, 'GET', `${base}/house/live`)).body.linked, false);
  await call(mom, 'DELETE', `${base}/house/floors/${floor.id}`);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM house_rooms').get() as { n: number }).n, 0);
  assert.equal((await call(mom, 'GET', pic.image)).status, 404);
  assert.equal((await call(tablet, 'GET', '/api/kiosk/wall')).body.houseMap, false, 'no floors, no tile');
});

test('Claude traces a floor-plan picture into rooms, sending only the picture', async () => {
  const { call, mom, base } = await family();
  const floor = (await call(mom, 'POST', `${base}/house/floors`, {})).body;
  assert.equal((await call(mom, 'POST', `${base}/house/floors/${floor.id}/trace`)).status, 400, 'needs a picture');
  await call(mom, 'PATCH', `${base}/house/floors/${floor.id}`, { image: PNG });
  assert.equal((await call(mom, 'POST', `${base}/house/floors/${floor.id}/trace`)).status, 403, 'AI is off');
  await call(mom, 'PATCH', `${base}/ai`, { apiKey: 'sk-ant-api03-test-key-abcdefghijklmnop', enabled: true });
  const sent: Sent[] = [];
  fakeClaude(sent, () => ({ rooms: [
    { name: 'Kitchen', kind: 'kitchen', points: [[0, 0], [400, 0], [400, 300], [0, 300]], things: [{ kind: 'stove', x: 100, y: 50 }] },
    { name: 'Ghost', kind: 'room', points: [[0, 0]], things: [] },
  ] }));
  const res = (await call(mom, 'POST', `${base}/house/floors/${floor.id}/trace`)).body;
  assert.deepEqual(res.rooms.map((r: { name: string }) => r.name), ['Kitchen'], 'broken shapes are dropped');
  const msg = JSON.stringify(sent[0].body);
  assert.ok(msg.includes('"type":"image"'));
  assert.ok(msg.includes('1000 wide and 700 tall'));
  assert.ok(!msg.includes('Avaleigh') && !msg.includes('Den'), 'no names leave the server');
});

test('a map exports to a file and imports into another home', async () => {
  const a = await family();
  const f = (await a.call(a.mom, 'POST', `${a.base}/house/floors`, { name: 'Upstairs', aspect: 0.5 })).body;
  await a.call(a.mom, 'PUT', `${a.base}/house/floors/${f.id}/rooms`, { rooms: [
    { name: 'Kitchen', kind: 'kitchen', points: [[0, 0], [500, 0], [500, 500], [0, 500]], lights: ['light.kitchen'], things: [{ kind: 'stove', x: 50, y: 50 }] },
  ] });
  const file = (await a.call(a.mom, 'GET', `${a.base}/house/export`)).body;
  assert.equal(file.denDutyHouseMap, 1);
  assert.deepEqual(file.floors[0].rooms[0].lights, ['light.kitchen']);
  assert.equal((await a.call(a.tablet, 'GET', `${a.base}/house/export`)).status, 403);

  const b = await family();
  assert.equal((await b.call(b.mom, 'POST', `${b.base}/house/import`, { floors: [] })).status, 400);
  assert.equal((await b.call(b.mom, 'POST', `${b.base}/house/import`, { floors: [{ name: 'X', rooms: [{ name: 'Bad', points: [] }] }] })).status, 400);
  let res = (await b.call(b.mom, 'POST', `${b.base}/house/import`, file)).body;
  assert.equal(res.floors.length, 1);
  assert.equal(res.floors[0].height, 500);
  assert.equal(res.floors[0].rooms[0].name, 'Kitchen');
  res = (await b.call(b.mom, 'POST', `${b.base}/house/import`, file)).body;
  assert.equal(res.floors.length, 2, 'adds by default');
  res = (await b.call(b.mom, 'POST', `${b.base}/house/import`, { ...file, replace: true })).body;
  assert.equal(res.floors.length, 1, 'or replaces');
});
