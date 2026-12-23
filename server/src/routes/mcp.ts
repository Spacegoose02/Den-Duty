// MCP (Model Context Protocol) at /api/v1/mcp, so an AI assistant (Claude Code, Claude Desktop, any MCP client that can send a token) can
// use Den Duty with a home API token: "what's left for Ava today?", "approve everything", "add milk to the list".
//
// Streamable HTTP, stateless and without server-sent events: each POST is one JSON-RPC message, answered with JSON.
// The tools are made from V1_ROUTES (routes/v1.ts), and a tool call runs the matching /api/v1 request inside the
// server with the caller's own token, so scopes, checks and the ledger work exactly as they do on the API. A read
// token only sees the read tools. Apps' own endpoints (LootDen, BookBandit) aren't offered.
import fs from 'node:fs';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { HttpError } from '../util.ts';
import { homeInfo } from '../chores.ts';
import { type Schema, type V1Route, V1_ROUTES, paramDescription, pathParams, v1Path } from './v1.ts';

/** Protocol versions this server speaks, newest first. */
export const MCP_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

const VERSION = (() => {
  try { return String(JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version); } catch { return '0'; }
})();

const INSTRUCTIONS = [
  'Den Duty is a family chore tracker: kids do chores, a grown-up approves them and they earn points, which go toward goals, the rewards shop and family goals.',
  'Find kids with list_kids and use their ids; never guess an id. Today\'s chores are in list_chore_days (from and to = today).',
  'Chores a kid marked done wait in list_review_queue until approve_chore or send_chore_back. Everything kids see is worded kindly: keep reasons and notes short and positive.',
  'Money amounts are in cents. Dates are the home\'s own dates (get_me says today and the time zone).',
].join(' ');

export interface McpTool { name: string; title: string; description: string; inputSchema: Schema; annotations: Record<string, unknown>; route: V1Route }

const words = (name: string) => name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** One MCP tool per v1 route (homeId comes from the token, so it isn't asked for). */
export function mcpTools(): McpTool[] {
  return V1_ROUTES.filter((r) => !r.appOnly).map((r) => {
    const properties: Record<string, Schema> = {};
    const required: string[] = [];
    const add = (name: string, schema: Schema, req: boolean) => {
      if (properties[name]) throw new Error(`MCP tool ${r.name} has two inputs called ${name}`);
      properties[name] = schema;
      if (req) required.push(name);
    };
    for (const p of pathParams(r.path)) if (p !== 'homeId') add(p, { type: 'string', description: paramDescription(r, p) }, true);
    for (const p of r.query ?? []) add(p.name, p.schema, !!p.required);
    for (const b of r.body ?? []) add(b.name, b.schema, !!b.required);
    return {
      name: r.name,
      title: words(r.name),
      description: `${r.summary}${r.scope === 'control' ? ' (Changes things.)' : ''}`,
      inputSchema: { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false },
      annotations: { title: words(r.name), readOnlyHint: r.method === 'GET', destructiveHint: r.method !== 'GET' && !!r.destructive, idempotentHint: r.method === 'GET' || r.method === 'PATCH', openWorldHint: false },
      route: r,
    };
  });
}

type RpcId = string | number | null;
const ok = (id: RpcId, result: unknown) => ({ jsonrpc: '2.0', id, result });
const fail = (id: RpcId, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

export function mcpRoutes(app: FastifyInstance, db: DatabaseSync): void {
  const tools = mcpTools();
  const byName = new Map(tools.map((t) => [t.name, t]));
  const usable = (req: FastifyRequest) => tools.filter((t) => req.tokenScope === 'control' || t.route.scope === 'read');

  /** Runs a tool as the matching /api/v1 request, with the caller's token. */
  async function call(req: FastifyRequest, homeId: string, tool: McpTool, args: Record<string, unknown>) {
    const r = tool.route;
    const known = new Set(Object.keys(tool.inputSchema.properties as object));
    const unknown = Object.keys(args).filter((k) => !known.has(k));
    if (unknown.length) return { isError: true, content: [{ type: 'text', text: `Unknown input: ${unknown.join(', ')}` }] };
    for (const name of (tool.inputSchema.required as string[] | undefined) ?? []) {
      if (args[name] == null || args[name] === '') return { isError: true, content: [{ type: 'text', text: `${name} is needed` }] };
    }
    const path = r.path.replace(/:(\w+)/g, (_, p: string) => encodeURIComponent(p === 'homeId' ? homeId : String(args[p])));
    const query = new URLSearchParams();
    for (const p of r.query ?? []) if (args[p.name] != null && args[p.name] !== '') query.set(p.name, String(args[p.name]));
    const body = Object.fromEntries((r.body ?? []).filter((b) => b.name in args).map((b) => [b.name, args[b.name]]));
    const res = await app.inject({
      method: r.method,
      url: `${v1Path(path)}${query.size ? `?${query}` : ''}`,
      headers: { authorization: req.headers.authorization ?? '' },
      ...(r.method === 'POST' || r.method === 'PATCH' ? { payload: body } : {}),
    });
    let json: unknown = res.body;
    try { json = JSON.parse(res.body); } catch { /* not JSON */ }
    if (res.statusCode >= 400) {
      const message = (json as { error?: string } | null)?.error ?? res.body;
      return { isError: true, content: [{ type: 'text', text: `${message} (HTTP ${res.statusCode})` }] };
    }
    const more = res.headers['x-more-events'] === 'true' ? '\nThere are more events: call list_events again with after = the highest id above.' : '';
    return { content: [{ type: 'text', text: JSON.stringify(json) + more }] };
  }

  async function handle(req: FastifyRequest, homeId: string, msg: Record<string, unknown>) {
    const id = (msg.id ?? null) as RpcId;
    const params = (msg.params ?? {}) as Record<string, unknown>;
    switch (msg.method) {
      case 'initialize': {
        const asked = String(params.protocolVersion ?? '');
        const h = homeInfo(db, homeId);
        return ok(id, {
          protocolVersion: MCP_VERSIONS.includes(asked) ? asked : MCP_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'den-duty', title: `Den Duty: ${h.name}`, version: VERSION },
          instructions: `${INSTRUCTIONS} This token is ${req.tokenScope === 'control' ? 'a control token: it can look and change things' : 'a read token: it can only look'}.`,
        });
      }
      case 'ping':
        return ok(id, {});
      case 'tools/list':
        return ok(id, { tools: usable(req).map(({ route: _route, ...t }) => t) });
      case 'tools/call': {
        const tool = byName.get(String(params.name));
        if (!tool || !usable(req).includes(tool)) {
          return fail(id, -32602, tool ? `${tool.name} needs a control token. This one can only look.` : `Unknown tool: ${String(params.name)}`);
        }
        const args = params.arguments == null ? {} : params.arguments;
        if (typeof args !== 'object' || Array.isArray(args)) return fail(id, -32602, 'arguments must be an object');
        return ok(id, await call(req, homeId, tool, args as Record<string, unknown>));
      }
      default:
        return fail(id, -32601, `Method not found: ${String(msg.method)}`);
    }
  }

  app.post(v1Path('/mcp'), async (req, reply) => {
    if (!req.tokenHomeId) {
      reply.header('www-authenticate', 'Bearer realm="Den Duty"');
      throw new HttpError(401, 'Send a home API token: Authorization: Bearer dnk_… (Settings → Home Assistant and API tokens)');
    }
    const msg = req.body;
    if (Array.isArray(msg)) return reply.status(400).send(fail(null, -32600, 'Send one message at a time'));
    if (!msg || typeof msg !== 'object' || (msg as Record<string, unknown>).jsonrpc !== '2.0') {
      return reply.status(400).send(fail(null, -32600, 'Not a JSON-RPC 2.0 message'));
    }
    const m = msg as Record<string, unknown>;
    // Notifications and answers to us need no reply.
    if (!('method' in m) || !('id' in m)) return reply.status(202).send();
    return handle(req, req.tokenHomeId, m);
  });

  // No server-to-client stream and no sessions to end.
  for (const method of ['GET', 'DELETE'] as const) {
    app.route({ method, url: v1Path('/mcp'), handler: async (_req, reply) => reply.status(405).header('allow', 'POST').send({ error: 'Use POST: this MCP server answers each message with JSON' }) });
  }
}
