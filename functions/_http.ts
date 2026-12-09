export interface Env {
  DB: D1Database;
  JWT_SECRET: string;
  INVITE_CODE?: string;
  TURNSTILE_SECRET_KEY?: string;
  IP_HASH_SALT?: string;
  MAX_DAILY_REGISTRATIONS?: string;
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function json(data: unknown, status = 200, extraHeaders?: HeadersInit) {
  const headers = new Headers(extraHeaders);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return Response.json(data, { status, headers });
}

export async function readJson(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') throw new HttpError(415, '请使用 JSON 请求。');
  if (Number(request.headers.get('Content-Length')) > maxBytes) throw new HttpError(413, '请求体过大。');
  if (!request.body) throw new HttpError(400, '请求体不能为空。');
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, '请求体过大。');
      }
      body += decoder.decode(value, { stream: true });
    }
    const parsed: unknown = JSON.parse(body + decoder.decode());
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, '请求体不是有效的 JSON 对象。');
  } finally {
    reader.releaseLock();
  }
}
