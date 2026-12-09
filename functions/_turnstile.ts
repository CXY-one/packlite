import { HttpError } from './_http';

const siteverify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const unavailable = () => new HttpError(503, '人机验证暂时不可用，请稍后重试。');

export async function verifyTurnstile(token: unknown, secret: string, ip: string, hostname: string) {
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) {
    throw new HttpError(400, '请先完成人机验证。');
  }
  let result: { success?: unknown; hostname?: unknown } | null;
  try {
    const response = await fetch(siteverify, {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw unavailable();
    result = await response.json();
  } catch {
    throw unavailable();
  }
  if (result?.success !== true || result.hostname !== hostname) {
    throw new HttpError(403, '人机验证未通过，请重试。');
  }
}
