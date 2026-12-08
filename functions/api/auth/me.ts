import { requireUser } from '../../_auth';
import { json, type Env } from '../../_http';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await requireUser(request, env);
  const version = await env.DB.prepare('SELECT version FROM user_snapshots WHERE user_id = ?').bind(user.id).first<number>('version');
  return json({ user, version: version ?? 0 });
};
