import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import type { DatabaseSync } from 'node:sqlite';
import { config } from './config.ts';
import { installAuth, registerAuthRoutes } from './auth.ts';
import { HttpError } from './util.ts';
import { installHardening } from './security.ts';
import { accountRoutes } from './accounts.ts';
import { homeRoutes } from './routes/homes.ts';
import { kioskRoutes } from './routes/kiosk.ts';
import { choreRoutes } from './routes/chores.ts';
import { goalRoutes } from './routes/goals.ts';
import { rewardRoutes } from './routes/rewards.ts';
import { shopRoutes } from './routes/shop.ts';
import { teamGoalRoutes } from './routes/teamgoals.ts';
import { therapyRoutes } from './routes/therapy.ts';
import { healthRoutes } from './routes/health.ts';
import { wordRoutes } from './routes/words.ts';
import { parentDutyRoutes } from './routes/parentduty.ts';
import { timeoutRoutes } from './routes/timeouts.ts';
import { wallRoutes } from './routes/wall.ts';
import { helpdeskRoutes } from './routes/helpdesk.ts';
import { reminderRoutes } from './routes/reminders.ts';
import { haRoutes } from './routes/ha.ts';
import { calendarRoutes } from './routes/calendars.ts';
import { aiRoutes } from './routes/ai.ts';
import { adviceRoutes } from './routes/advice.ts';
import { archiveRoutes } from './routes/archive.ts';
import { installV1, v1Routes } from './routes/v1.ts';
import { mcpRoutes } from './routes/mcp.ts';
import { gamingRoutes } from './routes/gaming.ts';
import { lootdenRoutes } from './routes/lootden.ts';
import { sportsRoutes } from './routes/sports.ts';
import { weatherRoutes } from './routes/weather.ts';
import { houseMapRoutes } from './routes/housemap.ts';
import { ttsRoutes } from './routes/tts.ts';
import { downloadRoutes } from './routes/downloads.ts';
import { moneyRoutes } from './routes/money.ts';
import { pushRoutes } from './routes/push.ts';
import { backupRoutes } from './backup.ts';
import { habitRoutes } from './routes/habits.ts';
import { bookbanditRoutes } from './routes/bookbandit.ts';
import { feelingRoutes } from './routes/feelings.ts';
import { photoFrameRoutes } from './routes/photoframe.ts';
import { doodleRoutes } from './routes/doodles.ts';
import { meetingRoutes } from './routes/meetings.ts';
import { tradeRoutes } from './routes/trades.ts';
import { voiceRoutes } from './routes/voice.ts';
import { denRoutes } from './routes/den.ts';
import { listRoutes } from './routes/lists.ts';
import { ninjaRoutes } from './routes/ninja.ts';
import { wishesRoutes } from './routes/wishes.ts';
import { awayRoutes } from './routes/away.ts';
import { screenTimeRoutes } from './routes/screentime.ts';
import { eventRoutes } from './routes/events.ts';
import { calSyncRoutes } from './routes/calsync.ts';
import { schoolRoutes } from './routes/school.ts';
import { mathRoutes } from './routes/mathfacts.ts';
import { learningRoutes } from './routes/learning.ts';
import { holidayRoutes } from './routes/holiday.ts';
import { santaTvRoutes } from './routes/santatv.ts';

export async function buildApp(db: DatabaseSync, opts: { logger?: boolean; serveWeb?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 1024 * 1024, trustProxy: config.trustProxy });
  await app.register(cookie, { secret: config.sessionSecret });
  installHardening(app);
  installAuth(app, db);

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message });
    if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.message });
    req.log.error(err);
    return reply.status(500).send({ error: 'Something went wrong. The raccoon is looking into it.' });
  });

  app.get('/api/health', async () => ({ ok: true }));

  // Before the routes, so it can serve the public ones again under /api/v1.
  installV1(app, db);
  registerAuthRoutes(app, db);
  accountRoutes(app, db);
  homeRoutes(app, db);
  kioskRoutes(app, db);
  choreRoutes(app, db);
  moneyRoutes(app, db);
  pushRoutes(app, db);
  goalRoutes(app, db);
  rewardRoutes(app, db);
  shopRoutes(app, db);
  teamGoalRoutes(app, db);
  therapyRoutes(app, db);
  healthRoutes(app, db);
  wordRoutes(app, db);
  parentDutyRoutes(app, db);
  timeoutRoutes(app, db);
  wallRoutes(app, db);
  helpdeskRoutes(app, db);
  reminderRoutes(app, db);
  haRoutes(app, db);
  calendarRoutes(app, db);
  aiRoutes(app, db);
  adviceRoutes(app, db);
  archiveRoutes(app, db);
  v1Routes(app, db);
  mcpRoutes(app, db);
  gamingRoutes(app, db);
  lootdenRoutes(app, db);
  sportsRoutes(app, db);
  weatherRoutes(app, db);
  houseMapRoutes(app, db);
  ttsRoutes(app, db);
  downloadRoutes(app);
  backupRoutes(app, db, config.dataDir);
  habitRoutes(app, db);
  bookbanditRoutes(app, db);
  feelingRoutes(app, db);
  photoFrameRoutes(app, db);
  doodleRoutes(app, db);
  meetingRoutes(app, db);
  tradeRoutes(app, db);
  voiceRoutes(app, db);
  denRoutes(app, db);
  listRoutes(app, db);
  ninjaRoutes(app, db);
  wishesRoutes(app, db);
  awayRoutes(app, db);
  screenTimeRoutes(app, db);
  eventRoutes(app, db);
  calSyncRoutes(app, db);
  schoolRoutes(app, db);
  mathRoutes(app, db);
  learningRoutes(app, db);
  holidayRoutes(app, db);
  santaTvRoutes(app, db);

  // Holiday mode's North Pole cams, when a family keeps its own copies of the scenes: <data>/holiday-cams/cam1_morning.mp4 …
  // Served with range requests so videos can seek and loop. Only the twelve cam file names are served.
  const camDir = path.join(config.dataDir, 'holiday-cams');
  if (fs.existsSync(camDir)) {
    await app.register(fastifyStatic, {
      root: camDir, prefix: '/holiday-cams/', decorateReply: false, index: false, dotfiles: 'deny',
      allowedPath: (p) => /^\/cam[1-4]_(morning|day|evening)\.mp4$/.test(p),
    });
  }

  const hasWeb = opts.serveWeb !== false && fs.existsSync(path.join(config.webDist, 'index.html'));
  if (hasWeb) {
    await app.register(fastifyStatic, {
      root: config.webDist, prefix: '/', wildcard: false,
      // The build saves .br and .gz copies (web/scripts/compress.mjs): send those to browsers that take them.
      preCompressed: true,
      cacheControl: false,
      setHeaders: (reply, file) => reply.header('cache-control', webCacheControl(file)),
    });
  }
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/') || req.method !== 'GET' || !hasWeb) {
      return reply.status(404).send({ error: 'Not found' });
    }
    // Single-page app: let the browser router handle it.
    return reply.sendFile('index.html', config.webDist);
  });

  return app;
}

/**
 * Built files under /assets have a hash in their name, so a browser can keep them for a year. The app shell and the
 * service worker must always be checked, or a tablet could stay on an old version.
 */
export function webCacheControl(file: string): string {
  const f = file.replace(/\\/g, '/');
  if (/\/assets\//.test(f)) return 'public, max-age=31536000, immutable';
  if (/(^|\/)(index\.html|sw\.js|manifest\.webmanifest)(\.br|\.gz)?$/.test(f)) return 'no-cache';
  return 'public, max-age=86400';
}
