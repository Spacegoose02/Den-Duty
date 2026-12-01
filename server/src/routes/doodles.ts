// The family drawing board: anyone at the family tablet can draw a picture or leave a note with a finger, and it shows
// on the family wall (and its screensaver) for everyone walking by. Pictures are files in the data folder
// (doodles/<home>/), the newest 40 per home are kept, and parents can take any of them down.
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { homeCtx } from '../auth.ts';
import type { Row } from '../db.ts';
import { config } from '../config.ts';
import { HttpError, newId } from '../util.ts';
import { decodePhoto } from '../photos.ts';

export const DOODLES_KEPT = 40;

const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const dirOf = (homeId: string) => path.join(config.dataDir, 'doodles', homeId.replace(/[^a-zA-Z0-9-]/g, ''));

export interface Doodle { id: string; url: string; by: { id: string; name: string; color: string } | null; createdAt: string }

/** The home's drawings, newest first. */
export function homeDoodles(db: DatabaseSync, homeId: string, limit = DOODLES_KEPT): Doodle[] {
  return (db.prepare(`SELECT d.id, d.created_at, m.id AS mid, m.name, m.color FROM doodles d LEFT JOIN members m ON m.id = d.member_id
    WHERE d.home_id = ? ORDER BY d.created_at DESC, d.rowid DESC LIMIT ?`).all(homeId, limit) as Row[])
    .map((r) => ({
      id: r.id as string, url: `/api/homes/${homeId}/doodles/${r.id as string}/image`, createdAt: `${(r.created_at as string).replace(' ', 'T')}Z`,
      by: r.mid ? { id: r.mid as string, name: r.name as string, color: r.color as string } : null,
    }));
}

function remove(db: DatabaseSync, homeId: string, id: string): boolean {
  const r = db.prepare('SELECT file FROM doodles WHERE id = ? AND home_id = ?').get(id, homeId) as Row | undefined;
  if (!r) return false;
  db.prepare('DELETE FROM doodles WHERE id = ?').run(id);
  fs.rmSync(path.join(dirOf(homeId), path.basename(r.file as string)), { force: true });
  return true;
}

export function doodleRoutes(app: FastifyInstance, db: DatabaseSync): void {
  // The tablet, a kid on it, or a parent. Tokens can't.
  app.get('/api/homes/:homeId/doodles', async (req) => {
    const ctx = homeCtx(db, req);
    if (ctx.actor.kind === 'token') throw new HttpError(403, 'Not for tokens');
    return homeDoodles(db, ctx.homeId);
  });

  // { image: a data: URL from the canvas, kidId?: who drew it }. A kid signed in on the tablet is always the artist.
  app.post('/api/homes/:homeId/doodles', { bodyLimit: 4 * 1024 * 1024 }, async (req) => {
    const ctx = homeCtx(db, req);
    if (ctx.actor.kind === 'token') throw new HttpError(403, 'Not for tokens');
    const b = (req.body ?? {}) as { image?: unknown; kidId?: unknown };
    const img = decodePhoto(b.image);
    let by: string | null = ctx.actor.kind === 'kid' ? ctx.actor.memberId : null;
    if (!by && typeof b.kidId === 'string' && b.kidId) {
      if (!db.prepare("SELECT 1 FROM members WHERE id = ? AND home_id = ? AND role = 'kid'").get(b.kidId, ctx.homeId)) throw new HttpError(400, 'Unknown kid');
      by = b.kidId;
    }
    const id = newId();
    const file = `${id}.${img.ext}`;
    fs.mkdirSync(dirOf(ctx.homeId), { recursive: true });
    fs.writeFileSync(path.join(dirOf(ctx.homeId), file), img.bytes);
    db.prepare('INSERT INTO doodles (id, home_id, member_id, file) VALUES (?, ?, ?, ?)').run(id, ctx.homeId, by, file);
    // Keep the newest ones only.
    const old = db.prepare('SELECT id FROM doodles WHERE home_id = ? ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?').all(ctx.homeId, DOODLES_KEPT) as Row[];
    for (const r of old) remove(db, ctx.homeId, r.id as string);
    return homeDoodles(db, ctx.homeId, 1)[0];
  });

  app.get('/api/homes/:homeId/doodles/:id/image', async (req, reply) => {
    const ctx = homeCtx(db, req);
    if (ctx.actor.kind === 'token') throw new HttpError(403, 'Not for tokens');
    const r = db.prepare('SELECT file FROM doodles WHERE id = ? AND home_id = ?').get((req.params as { id: string }).id, ctx.homeId) as Row | undefined;
    const file = r ? path.join(dirOf(ctx.homeId), path.basename(r.file as string)) : null;
    if (!file || !fs.existsSync(file)) throw new HttpError(404, 'No such drawing');
    return reply.header('content-type', MIME[path.extname(file).slice(1)] ?? 'application/octet-stream')
      .header('cache-control', 'private, max-age=86400').header('x-content-type-options', 'nosniff').send(fs.readFileSync(file));
  });

  // Taking one down is for parents (so a sibling can't wipe someone's picture).
  app.delete('/api/homes/:homeId/doodles/:id', async (req) => {
    const ctx = homeCtx(db, req, 'parent');
    if (!remove(db, ctx.homeId, (req.params as { id: string }).id)) throw new HttpError(404, 'No such drawing');
    return { ok: true };
  });
}
