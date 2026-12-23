// Things worth telling Home Assistant about: a chore was submitted or approved, a goal was reached or redeemed.
// Every event is stored (HA can poll /ha/events) and, if the home has a webhook URL, also POSTed to it.
import type { DatabaseSync } from 'node:sqlite';
import type { Row } from './db.ts';
import { pushForEvent } from './push.ts';

export type EventType = 'chore_submitted' | 'chore_approved' | 'goal_reached' | 'goal_redeemed' | 'points_changed'
  | 'timeout_started' | 'timeout_ended' | 'timeout_buy_requested' | 'timeout_time_bought'
  | 'helpdesk_requested' | 'helpdesk_answered'
  | 'reminder_due' | 'reminder_done'
  | 'reward_bought' | 'reward_given' | 'reward_refunded'
  | 'team_goal_reached'
  | 'practice_waiting' | 'med_refill_due'
  | 'habit_logged' | 'feeling_shared' | 'list_item_added' | 'trade_waiting'
  | 'screen_time_started' | 'screen_time_ended';

/** Swapped out in tests so nothing leaves the machine. */
export let deliver = async (url: string, payload: unknown): Promise<void> => {
  await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(5000) });
};
export function setDeliver(fn: typeof deliver): void { deliver = fn; }

export function emit(db: DatabaseSync, homeId: string, type: EventType, memberId: string | null, data: Record<string, unknown>): void {
  const r = db.prepare('INSERT INTO events (home_id, type, member_id, data) VALUES (?, ?, ?, ?)').run(homeId, type, memberId, JSON.stringify(data));
  const id = Number(r.lastInsertRowid);
  // Keep the table small: a few thousand events per home is plenty for polling.
  if (id % 200 === 0) db.prepare('DELETE FROM events WHERE home_id = ? AND id < ?').run(homeId, id - 5000);
  // Phones and the family tablet, for the events worth a buzz (sent after the transaction, see notify()).
  try { pushForEvent(db, homeId, type, memberId, data); } catch { /* never let a push break the action */ }
  const url = (db.prepare('SELECT ha_webhook_url FROM homes WHERE id = ?').get(homeId) as Row | undefined)?.ha_webhook_url as string | null;
  if (!url) return;
  // After the current transaction: only send events that were actually committed.
  setImmediate(() => {
    const row = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as Row | undefined;
    if (row) deliver(url, eventView(db, row)).catch(() => { /* HA being offline must never break chores */ });
  });
}

export function eventView(db: DatabaseSync, r: Row) {
  const kid = r.member_id ? (db.prepare('SELECT name FROM members WHERE id = ?').get(r.member_id as string) as Row | undefined) : undefined;
  return {
    id: r.id as number, event: r.type as string, kid: (kid?.name as string) ?? null, kid_id: r.member_id as string | null,
    ...JSON.parse(r.data as string), at: `${(r.created_at as string).replace(' ', 'T')}Z`,
  };
}

/**
 * One page of the event log for polling with ?after=<the last id you saw>. Without `after` it's the newest events.
 * With it, it's the oldest events after that id, so a poller that keeps the highest id it has seen walks forward
 * through a burst (an "Approve all", or a night offline) instead of jumping over it. Either way the page is newest
 * first, as it always was. `more` says there are newer events than this page holds: poll again straight away.
 */
export function eventPage(db: DatabaseSync, homeId: string, after: number, limit: number) {
  const rows = after > 0
    ? (db.prepare('SELECT * FROM events WHERE home_id = ? AND id > ? ORDER BY id ASC LIMIT ?').all(homeId, after, limit + 1) as Row[])
    : (db.prepare('SELECT * FROM events WHERE home_id = ? ORDER BY id DESC LIMIT ?').all(homeId, limit) as Row[]).reverse();
  const more = rows.length > limit;
  return { events: rows.slice(0, limit).reverse().map((r) => eventView(db, r)), more };
}
