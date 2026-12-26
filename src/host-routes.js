/**
 * 引文捕手 · Host 路由
 *
 * 浏览器面板通过同源 POST /api/citationcatcher/check 调用；
 * 只有已登录的 DSH owner 和同源页面可以调用。不写磁盘，不保存输入。
 */
import { verifyReference } from './core.js';

const MAX_BODY = 32 * 1024;
const MAX_REFERENCE_CHARS = 8_000;

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(payload));
}

/** 与 DSH 的 web 页面 / desktop 外壳保持同源。 */
function sourceOf(req, protocol) {
  const origin = req.headers.origin;
  if (origin === undefined) return 'absent';
  if (typeof origin !== 'string') return null;
  let source;
  try {
    source = new URL(origin);
  } catch {
    return null;
  }
  if ((source.protocol === 'dsh-app:' || source.protocol === 'app:') && source.hostname === 'app') return 'shell';
  const host = String(req.headers.host ?? '');
  return source.host === host && source.protocol === protocol ? 'web' : null;
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('too_large'), { code: 'too_large' });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('invalid_json'), { code: 'invalid_json' });
  }
}

export function registerCitationRoutes(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/api/citationcatcher/check',
    auth: 'required',
    async handler(req, res, peer) {
      if (peer?.principal?.kind !== 'owner') return sendJson(res, 403, { error: 'owner_required' });
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });

      const source = sourceOf(req, ctx.webServer.protocol);
      if (!source || (source === 'web' && req.headers['sec-fetch-site'] === 'cross-site')) {
        return sendJson(res, 403, { error: 'origin_not_allowed' });
      }
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
        return sendJson(res, 415, { error: 'invalid_content_type' });
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        if (error?.code === 'too_large') return sendJson(res, 413, { error: 'too_large' });
        return sendJson(res, 400, { error: 'invalid_json' });
      }

      const reference = body?.reference;
      if (typeof reference !== 'string' || reference.trim().length === 0 || reference.length > MAX_REFERENCE_CHARS) {
        return sendJson(res, 400, { error: 'invalid_reference' });
      }

      try {
        const result = await verifyReference(reference);
        return sendJson(res, 200, result);
      } catch (error) {
        // verifyReference itself converts expected network errors to status:'error';
        // this is only a last-resort guard for bugs.
        return sendJson(res, 500, { error: 'internal_error', message: String(error?.message ?? error).slice(0, 200) });
      }
    },
  }));
}
