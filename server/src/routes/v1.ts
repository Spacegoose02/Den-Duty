// The public API, /api/v1: a fixed list of the app's own endpoints that other apps, scripts and AI assistants may call
// with a home's API token (Settings → Home Assistant and API tokens), plus a few made just for it. Read tokens can call
// the GET endpoints; control tokens can call all of them. A signed-in parent can call them from the browser too.
//
// Most v1 endpoints are the app's own routes served again under /api/v1, so they can't drift from what the app does.
// Anything private stays out: Doctors, Helpdesk, AI, sign-in, devices, tokens and the home's join code.
//
// V1_ROUTES is the single description of the API: the OpenAPI file, the docs page and the MCP tools (routes/mcp.ts)
// are all made from it. Each route has a tool name and typed parameters so AI tools can call it without guessing.
import crypto from 'node:crypto';
import type { FastifyInstance, FastifyRequest, RouteOptions } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { homeCtx } from '../auth.ts';
import type { Row } from '../db.ts';
import { HttpError } from '../util.ts';
import { agenda, homeInfo, homeToday, kidsWithPageOff } from '../chores.ts';
import { eventPage } from '../events.ts';
import { getKid, listKids } from './homes.ts';
import { addDays, daysBetween, isIsoDate, startOfWeek } from '../../../shared/schedule.ts';
import { CHEERS, ROUTINES } from '../../../shared/catalog.ts';

export type ApiScope = 'read' | 'control';

/** A JSON Schema, as OpenAPI and MCP take it. */
export type Schema = Record<string, unknown>;

interface Param { name: string; in: 'path' | 'query'; schema: Schema; required?: boolean }
interface Field { name: string; schema: Schema; required?: boolean }
export interface V1Route {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** The path under /api/v1. */
  path: string;
  /** The app's own route this serves, when it isn't one made just for the API. */
  from?: string;
  /** The operationId in OpenAPI and the tool name over MCP: snake_case, a verb first. */
  name: string;
  scope: ApiScope;
  tag: string;
  summary: string;
  /** Path parameters are found from the path; these describe them (homeId is always described). */
  params?: Record<string, string>;
  query?: Param[];
  body?: Field[];
  /** Made for another app (LootDen, BookBandit), not for people or assistants: left out of the MCP tools. */
  appOnly?: boolean;
  /** Changes or removes something in a way that's hard to take back (MCP's destructiveHint). */
  destructive?: boolean;
}

// ---------- small schema helpers ----------

const str = (description: string, maxLength?: number): Schema => ({ type: 'string', description, ...(maxLength ? { maxLength } : {}) });
const int = (description: string, minimum?: number, maximum?: number): Schema => ({ type: 'integer', description, ...(minimum != null ? { minimum } : {}), ...(maximum != null ? { maximum } : {}) });
const bool = (description: string): Schema => ({ type: 'boolean', description });
const date = (description: string): Schema => ({ type: 'string', format: 'date', description: `${description} (YYYY-MM-DD)` });
const time = (description: string): Schema => ({ type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$', description: `${description} (HH:MM, 24-hour)` });
const oneOf = (values: readonly string[], description: string): Schema => ({ type: 'string', enum: [...values], description });
const ids = (description: string): Schema => ({ type: 'array', items: { type: 'string' }, description });
const orNull = (s: Schema): Schema => ({ ...s, type: [s.type as string, 'null'] });
const q = (name: string, schema: Schema, required = false): Param => ({ name, in: 'query', schema, required });
const f = (name: string, schema: Schema, required = false): Field => ({ name, schema, required });

const KID = 'A kid id from list_kids';
const JAR = ['spend', 'save', 'give'] as const;
const KID_QUERY = q('kid', str('Only this kid (a kid id from list_kids)'));

const CHORE_FIELDS: Field[] = [
  f('title', str('What to do', 80), true),
  f('memberIds', ids('Kid ids it belongs to (may be empty for a bonus chore)'), true),
  f('icon', str('One emoji (default ⭐)', 16)),
  f('points', int('Points it pays (default 1)', 0, 10000)),
  f('schedule', oneOf(['daily', 'weekly', 'once', 'interval', 'monthly'], 'How often (default daily)')),
  f('weekdays', { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'For weekly: 0 = Sunday … 6 = Saturday' }),
  f('dueDate', date('For once: the day')),
  f('everyDays', int('For interval: every 2 to 365 days', 2, 365)),
  f('monthDay', int('For monthly: day 1 to 31 (short months use their last day)', 1, 31)),
  f('dueTime', orNull(time('Due by this time of day'))),
  f('latePoints', orNull(int('Points when finished after the due time', 0, 10000))),
  f('routine', orNull(oneOf(ROUTINES.map((r) => r.id), 'Make it a step in a routine'))),
  f('routinePos', int('Step order in the routine', 0, 99)),
  f('minutes', orNull(int('Timer for the routine step', 1, 120))),
  f('rotate', orNull(oneOf(['daily', 'weekly'], 'Kids take turns, in the order of memberIds'))),
  f('autoApprove', bool('Counts straight away when a kid marks it done, without a review')),
  f('photo', bool('Ask for a photo when it is done')),
  f('bonus', bool('Opt-in bonus chore')),
  f('claimLimit', oneOf(['each', 'one'], 'Bonus chores: every kid, or first come (one per day)')),
];
const optional = (fields: Field[]): Field[] => fields.map((x) => ({ ...x, required: false }));

const REMINDER_FIELDS: Field[] = [
  f('title', str('What to remember', 120), true),
  f('notes', orNull(str('Details', 1000))),
  f('kidId', orNull(str(`The kid it's about (${KID})`))),
  f('dueDate', orNull(date('When it is due (needed for a repeat)'))),
  f('dueTime', orNull(time('Time of day'))),
  f('repeat', orNull({
    type: 'object', description: 'Repeat after it is ticked off, counted from the first date', additionalProperties: false, required: ['every', 'unit'],
    properties: { every: int('Every how many', 1, 100), unit: oneOf(['day', 'week', 'month', 'year'], 'Unit') },
  })),
];

const EVENT_FIELDS: Field[] = [
  f('title', str('What it is', 120), true),
  f('date', date('The day (the first day, for several days)'), true),
  f('endDate', orNull(date('Last day, for an event over several days'))),
  f('time', orNull(time('Start time (leave out for all day)'))),
  f('endTime', orNull(time('End time'))),
  f('location', orNull(str('Where', 200))),
  f('notes', orNull(str('Details', 1000))),
  f('memberIds', ids('Kids it is for (empty: the whole family)')),
  f('kidsSee', bool('Show it on the kids\' screens (default true)')),
];

const TIMEOUT_LENGTH = oneOf(['hours', 'days', 'weeks'], 'Unit of length');

/** Every v1 endpoint, with what the docs page and the MCP tools say about it. */
export const V1_ROUTES: V1Route[] = [
  // ----- home -----
  { method: 'GET', path: '/me', name: 'get_me', scope: 'read', tag: 'Home', summary: "Who this token is: its home id, the home's name, time zone and today's date there, and whether it can read or also change things. Start here." },
  { method: 'GET', path: '/homes/:homeId', name: 'get_home', scope: 'read', tag: 'Home', summary: "The home: name, time zone, week start, points name and icon, and today's date there." },
  { method: 'GET', path: '/homes/:homeId/kids', from: '/homes/:homeId/kids', name: 'list_kids', scope: 'read', tag: 'Kids', summary: 'Every kid with their id, avatar, color, age, balance and which pages are switched off.' },

  // ----- chores -----
  { method: 'GET', path: '/homes/:homeId/chores', from: '/homes/:homeId/chores', name: 'list_chores', scope: 'read', tag: 'Chores', summary: 'Active chores with their schedule, points, routine and the kids they belong to.' },
  { method: 'POST', path: '/homes/:homeId/chores', from: '/homes/:homeId/chores', name: 'create_chore', scope: 'control', tag: 'Chores', summary: 'Create a chore.', body: CHORE_FIELDS },
  { method: 'PATCH', path: '/homes/:homeId/chores/:choreId', from: '/homes/:homeId/chores/:choreId', name: 'update_chore', scope: 'control', tag: 'Chores', summary: 'Change a chore. Send only the fields to change.', params: { choreId: 'A chore id from list_chores' }, body: optional(CHORE_FIELDS) },
  { method: 'DELETE', path: '/homes/:homeId/chores/:choreId', from: '/homes/:homeId/chores/:choreId', name: 'retire_chore', scope: 'control', tag: 'Chores', summary: 'Retire a chore. Past days keep what was done.', params: { choreId: 'A chore id from list_chores' }, destructive: true },
  {
    method: 'GET', path: '/homes/:homeId/instances', name: 'list_chore_days', scope: 'read', tag: 'Chores',
    summary: "Each kid's chores per day with their status: pending (to do), submitted (waiting for a grown-up), approved, rejected, or planned for future days. The id of a day's chore is what mark_chore_done, approve_chore and the like take. At most 92 days at a time.",
    query: [
      q('from', date('First day (default: start of this week)')),
      q('to', date('Last day (default: 6 days after from)')),
      KID_QUERY,
      q('status', oneOf(['pending', 'submitted', 'approved', 'rejected', 'planned'], 'Only this status')),
    ],
  },
  {
    method: 'GET', path: '/homes/:homeId/routines', name: 'list_routines', scope: 'read', tag: 'Chores',
    summary: "Each kid's morning, after-school and bedtime routines for a day: the steps in order, each with its timer and status, and how many are done.",
    query: [q('date', date("The day (default today)")), KID_QUERY],
  },
  { method: 'GET', path: '/homes/:homeId/review', from: '/homes/:homeId/review', name: 'list_review_queue', scope: 'read', tag: 'Chores', summary: 'Chores kids marked done that are waiting for a grown-up to approve or send back.' },
  {
    method: 'POST', path: '/homes/:homeId/review/approve', from: '/homes/:homeId/review/approve', name: 'approve_chores', scope: 'control', tag: 'Chores',
    summary: 'Approve several waiting chores at once ("approve everything"). One that can\'t be approved doesn\'t stop the rest. Answers { approved, awarded, failed }.',
    body: [f('ids', ids('Ids from list_review_queue'), true)],
  },
  { method: 'POST', path: '/homes/:homeId/instances/:id/done', from: '/homes/:homeId/instances/:id/done', name: 'mark_chore_done', scope: 'control', tag: 'Chores', summary: "Tick a kid's chore off as a grown-up: it counts straight away and pays its points.", params: { id: "A day's chore id from list_chore_days" } },
  {
    method: 'POST', path: '/homes/:homeId/instances/:id/approve', from: '/homes/:homeId/instances/:id/approve', name: 'approve_chore', scope: 'control', tag: 'Chores', summary: 'Approve a chore waiting for review: it pays its points.',
    params: { id: 'An id from list_review_queue' }, body: [f('cheer', oneOf(CHEERS.map((c) => c.id), `A cheer the kid sees: ${CHEERS.map((c) => `${c.id} ${c.icon} ${c.text}`).join(', ')}`))],
  },
  {
    method: 'POST', path: '/homes/:homeId/instances/:id/reject', from: '/homes/:homeId/instances/:id/reject', name: 'send_chore_back', scope: 'control', tag: 'Chores', summary: 'Send a chore back to try again ("not yet").',
    params: { id: 'An id from list_review_queue' }, body: [f('note', str('What to fix (the kid sees it)', 200))],
  },
  { method: 'POST', path: '/homes/:homeId/instances/:id/undo', from: '/homes/:homeId/instances/:id/undo', name: 'undo_chore', scope: 'control', tag: 'Chores', summary: 'Undo: an approval is taken back with a reversing ledger row, a waiting chore goes back to to-do.', params: { id: "A day's chore id from list_chore_days" }, destructive: true },

  // ----- points and goals -----
  { method: 'GET', path: '/homes/:homeId/kids/:kidId/ledger', from: '/homes/:homeId/kids/:memberId/ledger', name: 'get_points_history', scope: 'read', tag: 'Points', summary: "A kid's balance and newest points rows (every point earned or spent, with the reason).", query: [q('limit', int('Rows (default 100)', 1, 500))] },
  {
    method: 'POST', path: '/homes/:homeId/kids/:kidId/points', from: '/homes/:homeId/kids/:memberId/points', name: 'give_points', scope: 'control', tag: 'Points',
    summary: 'Give bonus points (a positive amount) or take some away (negative). Penalties stop at zero unless the home allows negative balances.',
    body: [f('amount', int('Points, not zero', -100000, 100000), true), f('reason', str('Why (the kid sees it)', 120))],
  },
  { method: 'GET', path: '/homes/:homeId/kids/:kidId/goals', from: '/homes/:homeId/kids/:memberId/goals', name: 'list_goals', scope: 'read', tag: 'Points', summary: "A kid's own goals and how close they are.", query: [q('all', oneOf(['1'], '1 to include redeemed goals'))] },
  {
    method: 'POST', path: '/homes/:homeId/kids/:kidId/goals', from: '/homes/:homeId/kids/:memberId/goals', name: 'add_goal', scope: 'control', tag: 'Points', summary: 'Add a goal for a kid ("Ice cream trip, 20 points").',
    body: [f('title', str('The goal', 80), true), f('targetPoints', int('Points needed', 1), true), f('reward', str('What they get', 200))],
  },
  { method: 'POST', path: '/homes/:homeId/goals/:goalId/redeem', from: '/homes/:homeId/goals/:goalId/redeem', name: 'redeem_goal', scope: 'control', tag: 'Points', summary: 'Hand over a reached goal’s reward: spends its points.', params: { goalId: 'A goal id from list_goals' }, destructive: true },

  // ----- rewards shop -----
  { method: 'GET', path: '/homes/:homeId/shop', from: '/homes/:homeId/shop', name: 'list_shop_rewards', scope: 'read', tag: 'Shop', summary: 'The rewards in the shop with their price and how many are left (null: unlimited).' },
  {
    method: 'POST', path: '/homes/:homeId/shop', from: '/homes/:homeId/shop', name: 'add_shop_reward', scope: 'control', tag: 'Shop', summary: 'Put a reward in the shop.',
    body: [f('title', str('The reward', 60), true), f('price', int('Price in points', 1, 100000), true), f('icon', str('One emoji (default 🎁)', 16)), f('stock', orNull(int('How many (leave out for unlimited)', 0, 10000))), f('gameMinutes', orNull(int('LootDen game time it hands out by itself', 5, 600)))],
  },
  {
    method: 'PATCH', path: '/homes/:homeId/shop/:id', from: '/homes/:homeId/shop/:id', name: 'update_shop_reward', scope: 'control', tag: 'Shop', summary: 'Change a reward (title, icon, price, stock). Send only what changes.',
    params: { id: 'A reward id from list_shop_rewards' },
    body: [f('title', str('The reward', 60)), f('price', int('Price in points', 1, 100000)), f('icon', str('One emoji', 16)), f('stock', orNull(int('How many (null for unlimited)', 0, 10000)))],
  },
  { method: 'DELETE', path: '/homes/:homeId/shop/:id', from: '/homes/:homeId/shop/:id', name: 'remove_shop_reward', scope: 'control', tag: 'Shop', summary: 'Take a reward out of the shop. Orders already made stay.', params: { id: 'A reward id from list_shop_rewards' }, destructive: true },
  { method: 'POST', path: '/homes/:homeId/kids/:kidId/shop/:id/buy', from: '/homes/:homeId/kids/:memberId/shop/:id/buy', name: 'buy_reward_for_kid', scope: 'control', tag: 'Shop', summary: "Buy a shop reward for a kid with their points: the points come off now and the order waits to be handed over.", params: { id: 'A reward id from list_shop_rewards' } },
  { method: 'GET', path: '/homes/:homeId/shop/orders', from: '/homes/:homeId/shop/orders', name: 'list_shop_orders', scope: 'read', tag: 'Shop', summary: 'Rewards kids bought: waiting ones first, then the last 30 days.' },
  { method: 'POST', path: '/homes/:homeId/shop/orders/:id/given', from: '/homes/:homeId/shop/orders/:id/given', name: 'hand_over_order', scope: 'control', tag: 'Shop', summary: 'The kid got their reward: closes a waiting order.', params: { id: 'An order id from list_shop_orders' } },
  { method: 'POST', path: '/homes/:homeId/shop/orders/:id/refund', from: '/homes/:homeId/shop/orders/:id/refund', name: 'refund_order', scope: 'control', tag: 'Shop', summary: 'Give the points back for a waiting order and put the reward back on the shelf.', params: { id: 'An order id from list_shop_orders' }, destructive: true },

  // ----- family goals -----
  { method: 'GET', path: '/homes/:homeId/team-goals', from: '/homes/:homeId/team-goals', name: 'list_family_goals', scope: 'read', tag: 'Family goals', summary: "Family goals the whole family fills together, with each kid's share and whether it's reached." },
  {
    method: 'POST', path: '/homes/:homeId/team-goals', from: '/homes/:homeId/team-goals', name: 'add_family_goal', scope: 'control', tag: 'Family goals', summary: 'Start a family goal ("Trip to the zoo, 300 points together"). Up to 3 at a time. Nobody\'s points are spent.',
    body: [f('title', str('The goal', 80), true), f('target', int('Points the family earns together', 1, 1000000), true), f('icon', str('One emoji (default 🏕️)', 16)), f('reward', str('What the family gets', 200))],
  },
  {
    method: 'PATCH', path: '/homes/:homeId/team-goals/:id', from: '/homes/:homeId/team-goals/:id', name: 'update_family_goal', scope: 'control', tag: 'Family goals', summary: 'Change a family goal (title, target, reward).',
    params: { id: 'A family goal id from list_family_goals' }, body: [f('title', str('The goal', 80)), f('target', int('Points', 1, 1000000)), f('reward', orNull(str('What the family gets', 200)))],
  },
  { method: 'POST', path: '/homes/:homeId/team-goals/:id/done', from: '/homes/:homeId/team-goals/:id/done', name: 'celebrate_family_goal', scope: 'control', tag: 'Family goals', summary: '"We did it!": a reached family goal got its reward. It stays on screen a while as a trophy.', params: { id: 'A family goal id from list_family_goals' } },
  { method: 'DELETE', path: '/homes/:homeId/team-goals/:id', from: '/homes/:homeId/team-goals/:id', name: 'remove_family_goal', scope: 'control', tag: 'Family goals', summary: 'Remove a family goal.', params: { id: 'A family goal id from list_family_goals' }, destructive: true },

  // ----- allowance -----
  { method: 'GET', path: '/homes/:homeId/money', from: '/homes/:homeId/money', name: 'get_allowance', scope: 'read', tag: 'Allowance', summary: "Allowance settings and each kid's Spend, Save and Give jars (in cents), weekly allowance and recent money history." },
  {
    method: 'PATCH', path: '/homes/:homeId/money/kids/:kidId', from: '/homes/:homeId/money/kids/:memberId', name: 'set_weekly_allowance', scope: 'control', tag: 'Allowance', summary: "Set a kid's weekly allowance and the day it pays.",
    body: [f('allowanceCents', int('Cents a week (0 for none)', 0, 100000)), f('allowanceDay', int('Day it pays: 0 = Sunday … 6 = Saturday', 0, 6))],
  },
  { method: 'POST', path: '/homes/:homeId/money/kids/:kidId/cashout', from: '/homes/:homeId/money/kids/:memberId/cashout', name: 'turn_points_into_money', scope: 'control', tag: 'Allowance', summary: "Turn some of a kid's points into money at the home's rate, split into their jars.", body: [f('points', int('Points to turn into money', 1), true)] },
  {
    method: 'POST', path: '/homes/:homeId/money/kids/:kidId/deposit', from: '/homes/:homeId/money/kids/:memberId/deposit', name: 'add_money', scope: 'control', tag: 'Allowance', summary: 'Put money in (birthday money…), split into the jars or into one jar.',
    body: [f('cents', int('Amount in cents', 1), true), f('reason', str('Why', 80)), f('jar', oneOf(JAR, 'One jar (leave out to split by the home\'s percentages)'))],
  },
  {
    method: 'POST', path: '/homes/:homeId/money/kids/:kidId/withdraw', from: '/homes/:homeId/money/kids/:memberId/withdraw', name: 'take_money_out', scope: 'control', tag: 'Allowance', summary: 'Take money out of a jar (it was spent or given).',
    body: [f('jar', oneOf(JAR, 'Which jar'), true), f('cents', int('Amount in cents', 1), true), f('reason', str('What it was for', 80), true)],
  },
  {
    method: 'POST', path: '/homes/:homeId/money/kids/:kidId/move', from: '/homes/:homeId/money/kids/:memberId/move', name: 'move_money', scope: 'control', tag: 'Allowance', summary: 'Move money between two of a kid\'s jars.',
    body: [f('from', oneOf(JAR, 'From jar'), true), f('to', oneOf(JAR, 'To jar'), true), f('cents', int('Amount in cents', 1), true)],
  },

  // ----- time-outs -----
  { method: 'GET', path: '/homes/:homeId/timeouts', from: '/homes/:homeId/timeouts', name: 'list_timeouts', scope: 'read', tag: 'Time-outs', summary: 'Time-outs that are on or coming up, with time left, buy-back settings and any waiting buy-back request.' },
  {
    method: 'POST', path: '/homes/:homeId/kids/:kidId/timeouts', from: '/homes/:homeId/kids/:memberId/timeouts', name: 'start_timeout', scope: 'control', tag: 'Time-outs',
    summary: 'Pause something for a kid for a while ("No Roblox", 2 days), with a reason they see worded kindly. Can lock LootDen games or pause Dendrop chat, and can let the kid buy time back with points.',
    body: [
      f('what', str('What is paused', 80), true),
      f('length', { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'How long, in unit' }, true),
      f('unit', TIMEOUT_LENGTH, true),
      f('reason', str('Why (the kid sees it)', 300)),
      f('startsAt', { type: 'string', format: 'date-time', description: 'A later start (default now)' }),
      f('games', orNull(oneOf(['all', 'roblox'], 'Lock games in LootDen'))),
      f('chat', orNull(oneOf(['all', 'chores'], 'Pause Dendrop chat: all the time-out, or until today\'s chores are done'))),
      f('buyUnit', orNull(oneOf(['hour', 'day'], 'Let the kid buy time back, priced per hour or per day'))),
      f('buyPrice', int('Points per hour or day', 1, 100000)),
      f('buyMaxUnits', int('Most hours or days that can be bought back', 1, 1000)),
    ],
  },
  {
    method: 'PATCH', path: '/homes/:homeId/timeouts/:id', from: '/homes/:homeId/timeouts/:id', name: 'change_timeout', scope: 'control', tag: 'Time-outs', summary: 'Change a time-out: what or why, add time, or end it now.',
    params: { id: 'A time-out id from list_timeouts' },
    body: [
      f('what', str('What is paused', 80)), f('reason', orNull(str('Why', 300))),
      f('extend', { type: 'object', description: 'Add time', additionalProperties: false, required: ['length', 'unit'], properties: { length: { type: 'number', exclusiveMinimum: 0, maximum: 1000 }, unit: TIMEOUT_LENGTH } }),
      f('end', bool('true ends it now')),
    ],
  },
  { method: 'POST', path: '/homes/:homeId/timeout-requests/:rid/approve', from: '/homes/:homeId/timeout-requests/:rid/approve', name: 'approve_time_buyback', scope: 'control', tag: 'Time-outs', summary: "Say yes to a kid's ask to buy time back: the points are spent and the time-out gets shorter.", params: { rid: 'The waiting request id (pending.id on a time-out from list_timeouts)' } },
  { method: 'POST', path: '/homes/:homeId/timeout-requests/:rid/deny', from: '/homes/:homeId/timeout-requests/:rid/deny', name: 'deny_time_buyback', scope: 'control', tag: 'Time-outs', summary: "Say no to a kid's ask to buy time back. Nothing is spent.", params: { rid: 'The waiting request id (pending.id on a time-out from list_timeouts)' } },

  // ----- parent reminders -----
  { method: 'GET', path: '/homes/:homeId/reminders', from: '/homes/:homeId/reminders', name: 'list_reminders', scope: 'read', tag: 'Reminders', summary: "Parents' reminders, soonest first, with their state (overdue, today, upcoming, someday, done). Kids never see these." },
  { method: 'POST', path: '/homes/:homeId/reminders', from: '/homes/:homeId/reminders', name: 'add_reminder', scope: 'control', tag: 'Reminders', summary: 'Add a reminder for the parents ("call to book the dentist"), optionally dated and repeating.', body: REMINDER_FIELDS },
  { method: 'PATCH', path: '/homes/:homeId/reminders/:id', from: '/homes/:homeId/reminders/:id', name: 'update_reminder', scope: 'control', tag: 'Reminders', summary: 'Change a reminder. Send only what changes.', params: { id: 'A reminder id from list_reminders' }, body: optional(REMINDER_FIELDS) },
  { method: 'POST', path: '/homes/:homeId/reminders/:id/done', from: '/homes/:homeId/reminders/:id/done', name: 'complete_reminder', scope: 'control', tag: 'Reminders', summary: 'Tick a reminder off. A repeating one moves to its next date.', params: { id: 'A reminder id from list_reminders' } },
  { method: 'POST', path: '/homes/:homeId/reminders/:id/reopen', from: '/homes/:homeId/reminders/:id/reopen', name: 'reopen_reminder', scope: 'control', tag: 'Reminders', summary: 'Undo ticking off a one-time reminder.', params: { id: 'A reminder id from list_reminders' } },
  { method: 'DELETE', path: '/homes/:homeId/reminders/:id', from: '/homes/:homeId/reminders/:id', name: 'delete_reminder', scope: 'control', tag: 'Reminders', summary: 'Delete a reminder.', params: { id: 'A reminder id from list_reminders' }, destructive: true },

  // ----- shared lists -----
  { method: 'GET', path: '/homes/:homeId/lists', from: '/homes/:homeId/lists', name: 'list_lists', scope: 'read', tag: 'Lists', summary: 'The family\'s shared lists (groceries, packing…) with their open items and the last done ones.' },
  { method: 'POST', path: '/homes/:homeId/lists/:id/items', from: '/homes/:homeId/lists/:id/items', name: 'add_list_item', scope: 'control', tag: 'Lists', summary: 'Add an item to a list ("milk"). An item already on the list isn\'t added twice.', params: { id: 'A list id from list_lists' }, body: [f('text', str('The item', 120), true), f('note', str('A note (2 bags, the big one…)', 200))] },
  {
    method: 'PATCH', path: '/homes/:homeId/list-items/:id', from: '/homes/:homeId/list-items/:id', name: 'update_list_item', scope: 'control', tag: 'Lists', summary: 'Tick a list item off (or back on), or change its words.',
    params: { id: 'An item id from list_lists' }, body: [f('done', bool('Ticked off')), f('text', str('The item', 120)), f('note', orNull(str('A note', 200)))],
  },
  { method: 'DELETE', path: '/homes/:homeId/list-items/:id', from: '/homes/:homeId/list-items/:id', name: 'remove_list_item', scope: 'control', tag: 'Lists', summary: 'Remove an item from a list.', params: { id: 'An item id from list_lists' }, destructive: true },
  { method: 'POST', path: '/homes/:homeId/lists/:id/clear-done', from: '/homes/:homeId/lists/:id/clear-done', name: 'clear_done_items', scope: 'control', tag: 'Lists', summary: 'Remove the ticked-off items from a list.', params: { id: 'A list id from list_lists' }, destructive: true },

  // ----- family calendar -----
  { method: 'GET', path: '/homes/:homeId/calendar/events', from: '/homes/:homeId/events', name: 'list_calendar_events', scope: 'read', tag: 'Calendar', summary: 'Family calendar events (practice, parties, school nights) between two dates, including ones from linked calendars.', query: [q('from', date('First day (default today)')), q('to', date('Last day (default 60 days after from)'))] },
  { method: 'POST', path: '/homes/:homeId/calendar/events', from: '/homes/:homeId/events', name: 'add_calendar_event', scope: 'control', tag: 'Calendar', summary: 'Add a family calendar event, for everyone or some kids.', body: EVENT_FIELDS },
  { method: 'PATCH', path: '/homes/:homeId/calendar/events/:id', from: '/homes/:homeId/events/:id', name: 'update_calendar_event', scope: 'control', tag: 'Calendar', summary: 'Change a family calendar event. Events from a linked calendar are changed there instead.', params: { id: 'An event id from list_calendar_events' }, body: optional(EVENT_FIELDS) },
  { method: 'DELETE', path: '/homes/:homeId/calendar/events/:id', from: '/homes/:homeId/events/:id', name: 'delete_calendar_event', scope: 'control', tag: 'Calendar', summary: 'Delete a family calendar event.', params: { id: 'An event id from list_calendar_events' }, destructive: true },

  // ----- parent duty -----
  { method: 'GET', path: '/homes/:homeId/parent-duty', from: '/homes/:homeId/parent-duty', name: 'list_parent_duty', scope: 'read', tag: 'Parent Duty', summary: 'Open Parent Duty cards: things parents need to do for a kid (forms, projects, things to buy), plus a general list.', query: [q('kid', str('A kid id, or "general"'))] },
  {
    method: 'GET', path: '/homes/:homeId/parent-duty/history', from: '/homes/:homeId/parent-duty/history', name: 'list_parent_duty_history', scope: 'read', tag: 'Parent Duty', summary: 'Closed Parent Duty cards, newest first.',
    query: [q('kid', str('A kid id, or "general"')), q('q', str('Search titles and notes')), q('limit', int('Cards (default 100)', 1, 500))],
  },
  {
    method: 'POST', path: '/homes/:homeId/parent-duty', from: '/homes/:homeId/parent-duty', name: 'add_parent_duty', scope: 'control', tag: 'Parent Duty', summary: 'Add a Parent Duty card.',
    body: [f('title', str('What to do', 120), true), f('kidId', str(`The kid it is for (leave out for the general list; ${KID})`)), f('notes', str('Details')), f('dueDate', date('Shows on the calendar')), f('status', oneOf(['todo', 'doing', 'done'], 'Default todo'))],
  },
  {
    method: 'PATCH', path: '/homes/:homeId/parent-duty/:id', from: '/homes/:homeId/parent-duty/:id', name: 'update_parent_duty', scope: 'control', tag: 'Parent Duty', summary: 'Change a Parent Duty card.',
    params: { id: 'A card id from list_parent_duty' },
    body: [f('title', str('What to do', 120)), f('kidId', orNull(str('The kid it is for'))), f('notes', orNull(str('Details'))), f('dueDate', orNull(date('Due'))), f('status', oneOf(['todo', 'doing', 'done'], 'Column'))],
  },
  {
    method: 'POST', path: '/homes/:homeId/parent-duty/:id/close', from: '/homes/:homeId/parent-duty/:id/close', name: 'close_parent_duty', scope: 'control', tag: 'Parent Duty', summary: 'Close a card into history.',
    params: { id: 'A card id from list_parent_duty' }, body: [f('note', str('Shown in history')), f('done', bool('false closes it unfinished (default true)'))],
  },
  { method: 'POST', path: '/homes/:homeId/parent-duty/:id/reopen', from: '/homes/:homeId/parent-duty/:id/reopen', name: 'reopen_parent_duty', scope: 'control', tag: 'Parent Duty', summary: 'Put a closed card back on the board.', params: { id: 'A card id from list_parent_duty_history' } },

  // ----- practice and stats -----
  { method: 'GET', path: '/homes/:homeId/kids/:kidId/habits', from: '/homes/:homeId/kids/:memberId/habits', name: 'list_practices', scope: 'read', tag: 'Practice', summary: "A kid's practices and habits (\"Reading, 20 minutes, 5 days a week\"): points, whether a grown-up checks it, and this week's days with minutes." },
  { method: 'GET', path: '/homes/:homeId/archive', from: '/homes/:homeId/archive', name: 'get_weekly_archive', scope: 'read', tag: 'Stats', summary: 'The weekly archive: every finished week per kid (points, chores done vs due, perfect days, streak, bonus chores, penalties, rewards), newest first.', query: [KID_QUERY, q('limit', int('Weeks', 1, 104))] },
  {
    method: 'GET', path: '/homes/:homeId/events', name: 'list_events', scope: 'read', tag: 'Events',
    summary: 'The activity log (chore done, approved, points changed, goal reached…), newest first. To follow it, poll with after = the highest id you have seen; you get up to 100 events after it, oldest of them first in time. The X-More-Events: true header means there are more: poll again straight away.',
    query: [q('after', int('Only events after this id', 0))],
  },

  // ----- for the family's other apps -----
  {
    method: 'GET', path: '/homes/:homeId/gaming', name: 'get_gaming_status', scope: 'read', tag: 'LootDen', appOnly: true,
    summary: "For LootDen and Dendrop: each kid's chores today, time-outs that lock games (all, or just Roblox), time-outs that pause Dendrop chat (all of it, or until chores are done), game time bought in the shop and not yet handed out, and family goals reached in the last 30 days.",
  },
  { method: 'POST', path: '/homes/:homeId/gaming/orders/:orderId/claim', name: 'claim_game_order', scope: 'control', tag: 'LootDen', appOnly: true, summary: 'LootDen handed out the game time or unlocked the game: marks the shop order given.' },
  {
    method: 'POST', path: '/homes/:homeId/gaming/report', name: 'report_gaming', scope: 'control', tag: 'LootDen', appOnly: true,
    summary: "LootDen's report: each kid's play time today, what they're playing and minutes left, plus the games a shop reward can unlock.",
    body: [f('kids', { type: 'array', description: '[{ kidId, minutes, playing?, remaining? }]', items: { type: 'object' } }), f('games', { type: 'array', description: '[{ id, title }] games a reward can unlock', items: { type: 'object' } })],
  },
  {
    method: 'POST', path: '/homes/:homeId/reading/report', name: 'report_reading', scope: 'control', tag: 'BookBandit', appOnly: true,
    summary: "BookBandit's report: each kid's reading minutes for a day go into their Reading practice (waits for a grown-up unless trusted, pays the practice's points once a day), and books they finished pay the home's \"Finished a book\" bonus, once per book. minutes is the running total for that day: send it again as it grows, only the difference is added. Unknown kids or habits, a habit that isn't that kid's, and dates outside the last 7 days are skipped. Answers { ok, kids: [{ kidId, minutes, habitPaid, finishedPaid }] } with the points paid by this report.",
    body: [f('kids', { type: 'array', items: { type: 'object' }, description: '[{ kidId, habitId, date: "YYYY-MM-DD" (home-local), minutes: 0 to 1440, finished?: [{ id, title? }] }]' }, true)],
  },
];

const internal = (path: string) => `/api${path}`;
export const v1Path = (path: string) => `/api/v1${path}`;

/** The path parameters of a route, in order. */
export const pathParams = (path: string) => [...path.matchAll(/:(\w+)/g)].map((m) => m[1]);

/** What each path parameter is, for the docs and the MCP tools. */
export function paramDescription(r: V1Route, name: string): string {
  if (name === 'homeId') return 'Your home id (get_me, or Settings → Home Assistant and API tokens)';
  if (name === 'kidId') return KID;
  return r.params?.[name] ?? '';
}

// ---------- idempotency ----------

const IDEMPOTENT = new WeakMap<FastifyRequest, { homeId: string; key: string; request: string }>();
const KEY = /^[\w.:-]{1,200}$/;

/**
 * Idempotency-Key on /api/v1 writes made with a token: the first answer is kept for a day, and the same key sent
 * again (a retry after a dropped connection, or an assistant trying twice) gets that answer back instead of paying
 * points twice. The same key with a different request is refused.
 */
function installIdempotency(app: FastifyInstance, db: DatabaseSync): void {
  app.addHook('preHandler', async (req, reply) => {
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || req.method === 'GET' || !req.tokenHomeId) return;
    if (!(req.routeOptions.config as { v1?: ApiScope } | undefined)?.v1) return;
    if (!KEY.test(key)) throw new HttpError(400, 'Idempotency-Key is 1 to 200 letters, digits, dots, dashes, colons or underscores');
    const request = crypto.createHash('sha256').update(`${req.method} ${req.url}\n${JSON.stringify(req.body ?? null)}`).digest('hex');
    db.prepare("DELETE FROM api_idempotency WHERE created_at < datetime('now', '-1 day')").run();
    const seen = db.prepare('SELECT request, status, body FROM api_idempotency WHERE home_id = ? AND key = ?').get(req.tokenHomeId, key) as Row | undefined;
    if (seen) {
      if (seen.request !== request) throw new HttpError(422, 'That Idempotency-Key was already used for a different request');
      return reply.status(seen.status as number).header('content-type', 'application/json; charset=utf-8').header('idempotent-replayed', 'true').send(seen.body as string);
    }
    IDEMPOTENT.set(req, { homeId: req.tokenHomeId, key, request });
  });
  app.addHook('onSend', async (req, reply, payload) => {
    const idem = IDEMPOTENT.get(req);
    if (!idem || reply.statusCode >= 500 || typeof payload !== 'string') return payload;
    db.prepare('INSERT OR IGNORE INTO api_idempotency (home_id, key, request, status, body) VALUES (?, ?, ?, ?, ?)')
      .run(idem.homeId, idem.key, idem.request, reply.statusCode, payload);
    return payload;
  });
}

/**
 * Serves the listed app routes again under /api/v1. Must run before those routes are registered: it watches them
 * being added and adds the copy, marked with the scope a token needs.
 */
export function installV1(app: FastifyInstance, db: DatabaseSync): void {
  installIdempotency(app, db);
  const wanted = new Map(V1_ROUTES.filter((r) => r.from).map((r) => [`${r.method} ${internal(r.from!)}`, [] as V1Route[]]));
  for (const r of V1_ROUTES) if (r.from) wanted.get(`${r.method} ${internal(r.from)}`)!.push(r);
  app.addHook('onRoute', (opts: RouteOptions) => {
    const methods = Array.isArray(opts.method) ? opts.method : [opts.method];
    for (const m of methods) {
      const list = wanted.get(`${m} ${opts.url}`);
      if (!list) continue;
      wanted.delete(`${m} ${opts.url}`);
      for (const r of list) {
        app.route({ method: m, url: v1Path(r.path).replace(':kidId', ':memberId'), handler: opts.handler, ...(opts.bodyLimit ? { bodyLimit: opts.bodyLimit } : {}), config: { v1: r.scope } });
      }
    }
  });
  app.addHook('onReady', async () => {
    if (wanted.size) throw new Error(`/api/v1 is missing routes: ${[...wanted.keys()].join(', ')}`);
  });
}

/** The few v1 endpoints that aren't app routes. */
export function v1Routes(app: FastifyInstance, db: DatabaseSync): void {
  const config = { v1: 'read' as ApiScope };

  app.get(v1Path('/me'), { config }, async (req) => {
    if (!req.tokenHomeId) throw new HttpError(401, 'Send a home API token: Authorization: Bearer dnk_…');
    const h = homeInfo(db, req.tokenHomeId);
    return { homeId: h.id, homeName: h.name, timezone: h.timezone, today: homeToday(h), tokenName: req.tokenName, scope: req.tokenScope, canChange: req.tokenScope === 'control' };
  });

  app.get(v1Path('/homes/:homeId'), { config }, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const h = homeInfo(db, ctx.homeId);
    const today = homeToday(h);
    return { id: h.id, name: h.name, timezone: h.timezone, weekStart: h.weekStart, pointsName: h.pointsName, pointsIcon: h.pointsIcon, today, thisWeek: startOfWeek(today, h.weekStart) };
  });

  app.get(v1Path('/homes/:homeId/instances'), { config }, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const h = homeInfo(db, ctx.homeId);
    const today = homeToday(h);
    const q = req.query as { from?: string; to?: string; kid?: string; status?: string };
    const from = q.from ?? startOfWeek(today, h.weekStart);
    const to = q.to ?? addDays(from, 6);
    if (!isIsoDate(from) || !isIsoDate(to)) throw new HttpError(400, 'Dates look like 2026-10-17');
    const days = daysBetween(from, to) + 1;
    if (days < 1 || days > 92) throw new HttpError(400, 'from must be before to, at most 92 days apart');
    const off = kidsWithPageOff(db, ctx.homeId, 'chores');
    const kids = q.kid ? [getKid(db, ctx, q.kid).id as string] : listKids(db, ctx.homeId).map((k) => k.id);
    return agenda(db, ctx.homeId, kids.filter((k) => !off.has(k)), from, days, today).flatMap((d) => d.items)
      .filter((i) => !q.status || i.status === q.status);
  });

  // A kid's routines for a day: the chores that are routine steps, grouped by routine in step order.
  app.get(v1Path('/homes/:homeId/routines'), { config }, async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    const today = homeToday(homeInfo(db, ctx.homeId));
    const q = req.query as { date?: string; kid?: string };
    const day = q.date ?? today;
    if (!isIsoDate(day)) throw new HttpError(400, 'Dates look like 2026-10-17');
    const off = kidsWithPageOff(db, ctx.homeId, 'chores');
    const kids = (q.kid ? [getKid(db, ctx, q.kid)] : listKids(db, ctx.homeId) as unknown as Row[]).filter((k) => !off.has(k.id as string));
    const items = agenda(db, ctx.homeId, kids.map((k) => k.id as string), day, 1, today).flatMap((d) => d.items).filter((i) => i.routine);
    return {
      date: day,
      kids: kids.map((k) => ({
        kidId: k.id as string, kid: k.name as string,
        routines: ROUTINES.map((r) => {
          const steps = items.filter((i) => i.memberId === k.id && i.routine === r.id).sort((a, b) => a.routinePos - b.routinePos || a.title.localeCompare(b.title));
          return {
            routine: r.id, title: r.title, icon: r.icon, total: steps.length, done: steps.filter((s) => s.status === 'approved' || s.status === 'submitted').length,
            steps: steps.map((s) => ({ id: s.id, choreId: s.choreId, title: s.title, icon: s.icon, minutes: s.minutes, points: s.points, status: s.status })),
          };
        }).filter((r) => r.total > 0),
      })),
    };
  });

  app.get(v1Path('/homes/:homeId/events'), { config }, async (req, reply) => {
    const ctx = homeCtx(db, req, 'parent');
    const after = Number((req.query as { after?: string }).after) || 0;
    const page = eventPage(db, ctx.homeId, after, 100);
    if (page.more) reply.header('x-more-events', 'true');
    return page.events;
  });

  app.get(v1Path('/openapi.json'), async (req) => openApi(`${req.protocol}://${req.host}`));
}

/** OpenAPI 3.1 description of V1_ROUTES, for the docs page and for tools that read OpenAPI. */
export function openApi(server: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of V1_ROUTES) {
    const path = r.path.replace(/:(\w+)/g, '{$1}');
    const params = [
      ...pathParams(r.path).map((name) => ({ name, in: 'path', required: true, description: paramDescription(r, name), schema: { type: 'string' } })),
      ...(r.query ?? []).map((p) => {
        const { description, ...schema } = p.schema;
        return { name: p.name, in: 'query', required: !!p.required, description, schema };
      }),
    ];
    (paths[path] ??= {})[r.method.toLowerCase()] = {
      operationId: r.name, tags: [r.tag], summary: r.summary, 'x-scope': r.scope,
      description: `${r.scope === 'control' ? 'Needs a **control** token.' : 'Works with a **read** or control token.'}${r.method !== 'GET' ? ' Send an `Idempotency-Key` header to make a retry safe.' : ''}`,
      parameters: params,
      ...(r.body ? {
        requestBody: {
          required: r.body.some((x) => x.required),
          content: { 'application/json': { schema: bodySchema(r.body) } },
        },
      } : {}),
      responses: { 200: { description: 'OK (JSON)' }, 400: { description: '{ "error": "what was wrong" }' }, 401: { description: 'No or unknown token' }, 403: { description: 'Token scope too low, or a different home' }, 404: { description: 'Not found' } },
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Den Duty API', version: '1',
      description: 'Send a home API token as `Authorization: Bearer dnk_…`. Make one in Settings → Home Assistant and API tokens. Read tokens can call GET endpoints; control tokens can call all of them. Errors are `{ "error": "…" }`. GET /me tells a token its home id. The same endpoints are MCP tools at /api/v1/mcp.',
    },
    servers: [{ url: `${server}/api/v1` }],
    components: { securitySchemes: { token: { type: 'http', scheme: 'bearer' } } },
    security: [{ token: [] }],
    paths,
  };
}

/** The JSON Schema of a request body. */
export function bodySchema(fields: Field[]): Schema {
  return {
    type: 'object',
    properties: Object.fromEntries(fields.map((x) => [x.name, x.schema])),
    required: fields.filter((x) => x.required).map((x) => x.name),
  };
}
