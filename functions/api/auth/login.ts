import { matchesPassword, readCredentials, signToken, type User } from '../../_auth';
import { HttpError, json, type Env } from '../../_http';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const { username, password } = await readCredentials(request);
  const row = await env.DB.prepare(`
    SELECT id, username, password_hash, password_salt FROM users WHERE username = ?
  `).bind(username).first<User & { password_hash: string; password_salt: string }>();
  const matched = await matchesPassword(password, row?.password_salt, row?.password_hash);
  if (!row || !matched) throw new HttpError(401, '用户名或密码错误。');
  const user = { id: row.id, username: row.username };
  return json({ token: await signToken(user, env), user });
};
