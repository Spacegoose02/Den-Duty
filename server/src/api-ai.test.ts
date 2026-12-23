// The API made for AI assistants: typed routes with tool names, the parts of the app added to /api/v1, safe retries
// with Idempotency-Key, an events feed that never skips, and the MCP server at /api/v1/mcp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { family } from './test-helpers.ts';

const { V1_ROUTES } = await import('./routes/v1.ts');
const { mcpTools } = await import('./routes/mcp.ts');
const { nextDate } = await import('./routes/reminders.ts');

async function tokens() {
  const fam = await family();
  const { call, mom, base } = fam;
  const v1 = base.replace('/api/', '/api/v1/');
  const mk = async (scope: string) => ({ authorization: `Bearer ${(await call(mom, 'POST', `${base}/tokens`, { name: scope === 'control' ? 'Assistant' : 'Viewer', scope })).body.token}` });
  const read = await mk('read');
  const control = await mk('control');
  const as = (h: Record<string, string>, method: string, url: string, body?: unknown, extra: Record<string, string> = {}) => call({}, method, url, body, { ...h, ...extra });
  return { ...fam, v1, read, control, as };
}

test('every v1 route has a unique snake_case tool name, typed inputs and a matching OpenAPI operation', async () => {
  const names = V1_ROUTES.map((r) => r.name);
  assert.equal(new Set(names).size, names.length, 'tool names are unique');
  for (const r of V1_ROUTES) {
    assert.match(r.name, /^[a-z]+(_[a-z]+)*$/, r.name);
    for (const b of r.body ?? []) assert.ok(b.schema.type, `${r.name}.${b.name} has a type`);
  }
  const { call } = await family();
  const spec = (await call({}, 'GET', '/api/v1/openapi.json')).body;
  const ops = Object.values(spec.paths).flatMap((p) => Object.values(p as Record<string, { operationId: string }>));
  assert.deepEqual(ops.map((o) => o.operationId).sort(), [...names].sort());
  const create = spec.paths['/homes/{homeId}/chores'].post;
  assert.equal(create.requestBody.content['application/json'].schema.properties.points.type, 'integer');
  assert.deepEqual(create.requestBody.content['application/json'].schema.required, ['title', 'memberIds']);
  // MCP tools: every route but the other apps' own, homeId comes from the token.
  const tools = mcpTools();
  assert.ok(!tools.some((t) => t.name === 'report_gaming'));
  assert.ok(tools.every((t) => !('homeId' in (t.inputSchema.properties as object))));
});

test('GET /me tells a token its home, and the new parts of the app work on /api/v1', async () => {
  const { as, v1, read, control, call, mom, base, ava, ben, today, db } = await tokens();
  const me = (await as(read, 'GET', '/api/v1/me')).body;
  assert.equal(me.homeId, base.split('/').pop());
  assert.equal(me.scope, 'read');
  assert.equal(me.today, today);
  assert.equal((await call({}, 'GET', '/api/v1/me')).status, 401);

  // Rewards shop: stock it, buy for a kid, hand it over.
  await as(control, 'POST', `${v1}/kids/${ava.id}/points`, { amount: 30, reason: 'Start' });
  const reward = (await as(control, 'POST', `${v1}/shop`, { title: 'Ice cream', price: 20, stock: 2 })).body;
  assert.equal((await as(read, 'POST', `${v1}/shop`, { title: 'No', price: 1 })).status, 403);
  const bought = (await as(control, 'POST', `${v1}/kids/${ava.id}/shop/${reward.id}/buy`)).body;
  assert.equal(bought.balance, 10);
  assert.equal((await as(read, 'GET', `${v1}/shop/orders`)).body[0].status, 'waiting');
  assert.equal((await as(control, 'POST', `${v1}/shop/orders/${bought.order.id}/given`)).body.status, 'given');
  assert.equal((await as(read, 'GET', `${v1}/shop`)).body[0].stock, 1);

  // Family goal.
  const goal = (await as(control, 'POST', `${v1}/team-goals`, { title: 'Zoo trip', target: 300 })).body;
  assert.equal((await as(read, 'GET', `${v1}/team-goals`)).body.length, 1);
  assert.equal((await as(control, 'PATCH', `${v1}/team-goals/${goal.id}`, { target: 200 })).body.target, 200);

  // Allowance jars.
  await call(mom, 'PATCH', `${base}/money/settings`, { enabled: true, split: { spend: 50, save: 50, give: 0 } });
  assert.deepEqual((await as(control, 'POST', `${v1}/money/kids/${ben.id}/deposit`, { cents: 1000, reason: 'Birthday' })).body.jars, { spend: 500, save: 500, give: 0 });
  assert.equal((await as(control, 'POST', `${v1}/money/kids/${ben.id}/withdraw`, { jar: 'spend', cents: 200, reason: 'Comic' })).body.jars.spend, 300);
  assert.equal((await as(read, 'GET', `${v1}/money`)).body.kids.find((k: { id: string }) => k.id === ben.id).total, 800);

  // Time-out with buy-back.
  const t = (await as(control, 'POST', `${v1}/kids/${ben.id}/timeouts`, { what: 'No Roblox', length: 2, unit: 'days', reason: 'Late to bed' })).body;
  assert.equal((await as(read, 'GET', `${v1}/timeouts`)).body[0].what, 'No Roblox');
  assert.ok((await as(control, 'PATCH', `${v1}/timeouts/${t.id}`, { end: true })).body.endedAt);

  // Reminders (parents only in the app; a token stands in for a parent).
  const rem = (await as(control, 'POST', `${v1}/reminders`, { title: 'Book the dentist', dueDate: '2099-01-31', repeat: { every: 1, unit: 'month' } })).body;
  assert.equal((await as(read, 'GET', `${v1}/reminders`)).body[0].title, 'Book the dentist');
  assert.equal((await as(control, 'POST', `${v1}/reminders/${rem.id}/done`)).body.dueDate, '2099-02-28');
  assert.equal((await as(control, 'POST', `${v1}/reminders/${rem.id}/done`)).body.dueDate, '2099-03-31', 'back on the 31st after February');
  assert.equal((await as(control, 'POST', `${v1}/reminders/${rem.id}/done`)).body.dueDate, '2099-04-30');
  // Moving it starts the series again from the new date.
  await as(control, 'PATCH', `${v1}/reminders/${rem.id}`, { dueDate: '2099-05-15' });
  assert.equal((await as(control, 'POST', `${v1}/reminders/${rem.id}/done`)).body.dueDate, '2099-06-15');
  assert.equal(db.prepare('SELECT repeat_anchor FROM reminders WHERE id = ?').get(rem.id)!.repeat_anchor, '2099-05-15');

  // Shared lists.
  const list = (await call(mom, 'POST', `${base}/lists`, { name: 'Groceries' })).body;
  const listId = (Array.isArray(list) ? list.find((l: { name: string }) => l.name === 'Groceries') : list).id;
  const after = (await as(control, 'POST', `${v1}/lists/${listId}/items`, { text: 'Milk' })).body;
  const lists = (await as(read, 'GET', `${v1}/lists`)).body;
  const milk = lists.find((l: { id: string }) => l.id === listId).items.find((i: { text: string }) => i.text === 'Milk');
  assert.ok(after && milk);
  await as(control, 'PATCH', `${v1}/list-items/${milk.id}`, { done: true });
  assert.ok((await as(read, 'GET', `${v1}/lists`)).body.find((l: { id: string }) => l.id === listId).items.some((i: { text: string; done: boolean }) => i.text === 'Milk' && i.done));

  // Family calendar (its own path, so it doesn't clash with the events log).
  const ev = (await as(control, 'POST', `${v1}/calendar/events`, { title: 'Soccer', date: today, time: '17:00', memberIds: [ava.id] })).body;
  assert.equal((await as(read, 'GET', `${v1}/calendar/events?from=${today}&to=${today}`)).body[0].title, 'Soccer');
  assert.equal((await as(control, 'DELETE', `${v1}/calendar/events/${ev.id}`)).status, 200);
  assert.ok(Array.isArray((await as(read, 'GET', `${v1}/events`)).body), 'the events log is still /events');

  // Routines, steps in order.
  await as(control, 'POST', `${v1}/chores`, { title: 'Brush teeth', memberIds: [ava.id], routine: 'bedtime', routinePos: 2 });
  await as(control, 'POST', `${v1}/chores`, { title: 'Pajamas on', memberIds: [ava.id], routine: 'bedtime', routinePos: 1 });
  const routines = (await as(read, 'GET', `${v1}/routines?kid=${ava.id}`)).body;
  assert.equal(routines.date, today);
  assert.deepEqual(routines.kids[0].routines[0].steps.map((s: { title: string }) => s.title), ['Pajamas on', 'Brush teeth']);
  assert.equal(routines.kids[0].routines[0].done, 0);
});

test('Idempotency-Key: a retried write is answered from the first time instead of running twice', async () => {
  const { as, v1, control, ava } = await tokens();
  const key = { 'idempotency-key': 'bonus-123' };
  const first = await as(control, 'POST', `${v1}/kids/${ava.id}/points`, { amount: 5, reason: 'Helped' }, key);
  const again = await as(control, 'POST', `${v1}/kids/${ava.id}/points`, { amount: 5, reason: 'Helped' }, key);
  assert.equal(first.status, 200);
  assert.equal(again.status, 200);
  assert.equal(again.headers['idempotent-replayed'], 'true');
  assert.deepEqual(again.body, first.body);
  assert.equal((await as(control, 'GET', `${v1}/kids/${ava.id}/ledger`)).body.balance, 5);
  assert.equal((await as(control, 'POST', `${v1}/kids/${ava.id}/points`, { amount: 9, reason: 'Other' }, key)).status, 422);
  assert.equal((await as(control, 'POST', `${v1}/kids/${ava.id}/points`, { amount: 5 }, { 'idempotency-key': 'bad key!' })).status, 400);
  // Without a key, nothing changes.
  await as(control, 'POST', `${v1}/kids/${ava.id}/points`, { amount: 5, reason: 'Helped' });
  assert.equal((await as(control, 'GET', `${v1}/kids/${ava.id}/ledger`)).body.balance, 10);
});

test('the events feed walks forward through a burst instead of skipping it', async () => {
  const { as, v1, read, control, ava, base, call, mom } = await tokens();
  await as(control, 'POST', `${v1}/kids/${ava.id}/points`, { amount: 1, reason: 'First' });
  const start = (await as(read, 'GET', `${v1}/events`)).body[0].id as number;
  for (let i = 0; i < 130; i++) await as(control, 'POST', `${v1}/kids/${ava.id}/points`, { amount: 1, reason: `#${i}` });

  const seen: number[] = [];
  let after = start;
  for (let polls = 0; polls < 5; polls++) {
    const page = await as(read, 'GET', `${v1}/events?after=${after}`);
    const got = page.body as { id: number }[];
    assert.deepEqual(got.map((e) => e.id), [...got.map((e) => e.id)].sort((a, b) => b - a), 'newest first, as before');
    seen.push(...got.map((e) => e.id));
    if (!got.length) break;
    after = Math.max(...got.map((e) => e.id));
    if (polls === 0) assert.equal(page.headers['x-more-events'], 'true');
    if (page.headers['x-more-events'] !== 'true') break;
  }
  assert.equal(seen.length, 130, 'every event, once');
  assert.equal(new Set(seen).size, 130);

  // Home Assistant's poll too (50 at a time).
  const ha = await call(mom, 'GET', `${base}/ha/events?after=${start}`);
  assert.equal(ha.body.length, 50);
  assert.equal(ha.body[ha.body.length - 1].id, start + 1, 'starts right after the last one seen');
  assert.equal(ha.headers['x-more-events'], 'true');
});

test('reminders repeating by month or year come back on their own day', () => {
  assert.equal(nextDate('2026-02-28', 1, 'month', '2026-01-31'), '2026-03-31');
  assert.equal(nextDate('2026-04-30', 1, 'month', '2026-01-31'), '2026-05-31');
  assert.equal(nextDate('2026-02-28', 1, 'month'), '2026-03-28', 'without a first date, it counts from the date given');
  assert.equal(nextDate('2025-02-28', 1, 'year', '2024-02-29'), '2026-02-28');
  assert.equal(nextDate('2027-02-28', 1, 'year', '2024-02-29'), '2028-02-29');
  assert.equal(nextDate('2026-08-31', 6, 'month', '2026-02-28'), '2027-02-28');
  assert.equal(nextDate('2026-03-31', 2, 'week', '2026-01-01'), '2026-04-14', 'days and weeks never drift');
});

test('MCP: an assistant lists the tools its token may use and calls them', async () => {
  const { call, read, control, ava } = await tokens();
  const rpc = (h: Record<string, string>, method: string, params?: unknown, id: number | null = 1) =>
    call({}, 'POST', '/api/v1/mcp', { jsonrpc: '2.0', ...(id != null ? { id } : {}), method, ...(params ? { params } : {}) }, h);

  assert.equal((await rpc({}, 'initialize', {})).status, 401);
  const init = (await rpc(control, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })).body.result;
  assert.equal(init.protocolVersion, '2025-06-18');
  assert.equal(init.serverInfo.name, 'den-duty');
  assert.ok(init.capabilities.tools);
  assert.equal((await rpc(control, 'notifications/initialized', undefined, null)).status, 202);
  assert.equal((await rpc(control, 'ping')).body.result && 'ok', 'ok');

  const all = (await rpc(control, 'tools/list')).body.result.tools as { name: string; inputSchema: { required?: string[] }; annotations: { readOnlyHint: boolean } }[];
  const lookOnly = (await rpc(read, 'tools/list')).body.result.tools as { name: string }[];
  assert.ok(all.some((t) => t.name === 'give_points'));
  assert.ok(!lookOnly.some((t) => t.name === 'give_points'), 'a read token only sees read tools');
  assert.ok(lookOnly.length > 10 && lookOnly.length < all.length);
  assert.deepEqual(all.find((t) => t.name === 'give_points')!.inputSchema.required, ['kidId', 'amount']);
  assert.equal(all.find((t) => t.name === 'list_kids')!.annotations.readOnlyHint, true);

  const kids = (await rpc(read, 'tools/call', { name: 'list_kids', arguments: {} })).body.result;
  assert.equal(kids.isError, undefined);
  assert.deepEqual(JSON.parse(kids.content[0].text).map((k: { name: string }) => k.name), ['Avaleigh', 'Benedict']);

  const give = (await rpc(control, 'tools/call', { name: 'give_points', arguments: { kidId: ava.id, amount: 4, reason: 'Set the table' } })).body.result;
  assert.equal(give.isError, undefined);
  const ledger = JSON.parse((await rpc(read, 'tools/call', { name: 'get_points_history', arguments: { kidId: ava.id, limit: 5 } })).body.result.content[0].text);
  assert.equal(ledger.balance, 4);
  assert.equal(ledger.entries[0].by, '🔑 Assistant');

  // Mistakes come back as tool errors the assistant can read.
  const bad = (await rpc(control, 'tools/call', { name: 'give_points', arguments: { kidId: ava.id, amount: 0 } })).body.result;
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /HTTP 400/);
  assert.equal((await rpc(control, 'tools/call', { name: 'give_points', arguments: { amount: 1 } })).body.result.isError, true);
  assert.equal((await rpc(control, 'tools/call', { name: 'give_points', arguments: { kidId: ava.id, amount: 1, homeId: 'x' } })).body.result.isError, true);
  assert.equal((await rpc(read, 'tools/call', { name: 'give_points', arguments: { kidId: ava.id, amount: 1 } })).body.error.code, -32602);
  assert.equal((await rpc(control, 'tools/call', { name: 'report_gaming', arguments: {} })).body.error.code, -32602);
  assert.equal((await rpc(control, 'nope')).body.error.code, -32601);
  assert.equal((await call({}, 'GET', '/api/v1/mcp', undefined, control)).status, 405);
  assert.equal((await call({}, 'POST', '/api/v1/mcp', [{ jsonrpc: '2.0', id: 1, method: 'ping' }], control)).status, 400);
});
