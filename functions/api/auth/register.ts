import { makePassword, matchesInvite, readCredentials, signToken, type User } from '../../_auth';
import { HttpError, json, type Env } from '../../_http';
import { verifyTurnstile } from '../../_turnstile';

const dayMs = 24 * 60 * 60 * 1000;
const maxPerIp = 3;
const encoder = new TextEncoder();

// The indexed subqueries stop once the corresponding quota is reached.
const dailyFull = 'EXISTS (SELECT 1 FROM users WHERE created_at >= ? LIMIT 1 OFFSET ?)';
const ipFull = 'EXISTS (SELECT 1 FROM users WHERE created_ip_hash = ? AND created_at >= ? LIMIT 1 OFFSET ?)';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const { username, password, inviteCode, turnstileToken } = await readCredentials(request);
  if (env.INVITE_CODE && !await matchesInvite(inviteCode, env.INVITE_CODE)) throw new HttpError(403, '邀请码不正确。');
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  const saltForIp = env.IP_HASH_SALT?.trim();
  const dailyLimit = Number(env.MAX_DAILY_REGISTRATIONS?.trim() || '30');
  if (!secret || !saltForIp || !Number.isSafeInteger(dailyLimit) || dailyLimit < 1) {
    throw new HttpError(503, '注册服务尚未配置完成。');
  }
  const ip = request.headers.get('CF-Connecting-IP')?.trim();
  if (!ip) throw new HttpError(400, '无法确认注册来源，请重试。');
  await verifyTurnstile(turnstileToken, secret, ip, new URL(request.url).hostname);

  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${saltForIp}\0${ip}`));
  const ipHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const user: User = { id: crypto.randomUUID(), username };
  const token = await signToken(user, env);
  const { hash, salt } = await makePassword(password);
  const now = Date.now();
  const cutoff = now - dayMs;
  const quotas = [cutoff, dailyLimit - 1, ipHash, cutoff, maxPerIp - 1] as const;
  const created = await env.DB.prepare(`
    INSERT INTO users (id, username, password_hash, password_salt, created_at, created_ip_hash)
    SELECT ?, ?, ?, ?, ?, ? WHERE NOT ${dailyFull} AND NOT ${ipFull}
    ON CONFLICT(username) DO NOTHING RETURNING id
  `).bind(user.id, username, hash, salt, now, ipHash, ...quotas).first<string>('id');
  if (created) return json({ token, user }, 201);

  const reached = await env.DB.prepare(`SELECT ${dailyFull} AS dailyFull, ${ipFull} AS ipFull`)
    .bind(...quotas).first<{ dailyFull: number; ipFull: number }>();
  if (reached?.dailyFull) throw new HttpError(429, '今日注册名额已满');
  if (reached?.ipFull) throw new HttpError(429, '当前 IP 在 24 小时内最多可注册 3 个账号。');
  throw new HttpError(409, '该用户名已被使用。');
};
