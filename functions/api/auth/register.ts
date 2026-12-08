import { makePassword, matchesInvite, readCredentials, signToken, type User } from '../../_auth';
import { HttpError, json, type Env } from '../../_http';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const { username, password, inviteCode } = await readCredentials(request);
  if (env.INVITE_CODE && !await matchesInvite(inviteCode, env.INVITE_CODE)) throw new HttpError(403, '邀请码不正确。');
  const user: User = { id: crypto.randomUUID(), username };
  const token = await signToken(user, env);
  const { hash, salt } = await makePassword(password);
  const created = await env.DB.prepare(`
    INSERT INTO users (id, username, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(username) DO NOTHING RETURNING id
  `).bind(user.id, username, hash, salt, Date.now()).first<string>('id');
  if (!created) throw new HttpError(409, '该用户名已被使用。');
  return json({ token, user }, 201);
};
