import { snapshotError } from '../../src/snapshot';
import { requireUser } from '../_auth';
import { HttpError, json, readJson, type Env } from '../_http';

const MAX_SNAPSHOT_BYTES = 1_800_000;

type Saved = { version: number; updatedAt: number };

async function cloudSnapshot(db: D1Database, userId: string) {
  const row = await db.prepare('SELECT version, updated_at AS updatedAt, data_json FROM user_snapshots WHERE user_id = ?')
    .bind(userId).first<Saved & { data_json: string }>();
  return row ? { version: row.version, updatedAt: row.updatedAt, data: JSON.parse(row.data_json) }
    : { version: 0, updatedAt: null, data: null };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await requireUser(request, env);
  return json(await cloudSnapshot(env.DB, user.id));
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  const user = await requireUser(request, env);
  const { baseVersion, force, data } = await readJson(request, MAX_SNAPSHOT_BYTES + 4096);
  if (typeof baseVersion !== 'number' || !Number.isSafeInteger(baseVersion) || baseVersion < 0) {
    throw new HttpError(400, '基础版本号无效。');
  }
  if (force !== undefined && typeof force !== 'boolean') throw new HttpError(400, '覆盖标记无效。');
  const error = snapshotError(data);
  if (error) throw new HttpError(400, error);
  const stored = JSON.stringify(data);
  if (new TextEncoder().encode(stored).byteLength > MAX_SNAPSHOT_BYTES) throw new HttpError(413, '备份超过云端大小限制，仍已保存在本机。');
  const updatedAt = Date.now();

  // Both statements compare and write in one database operation.
  const saved = baseVersion === 0 || force ? await env.DB.prepare(`
    INSERT INTO user_snapshots (user_id, data_json, version, updated_at) VALUES (?, ?, 1, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      data_json = excluded.data_json, version = user_snapshots.version + 1, updated_at = excluded.updated_at
    WHERE ? = 1
    RETURNING version, updated_at AS updatedAt
  `).bind(user.id, stored, updatedAt, force ? 1 : 0).first<Saved>() : await env.DB.prepare(`
    UPDATE user_snapshots SET data_json = ?, version = version + 1, updated_at = ?
    WHERE user_id = ? AND version = ?
    RETURNING version, updated_at AS updatedAt
  `).bind(stored, updatedAt, user.id, baseVersion).first<Saved>();

  return saved ? json(saved) : json(await cloudSnapshot(env.DB, user.id), 409);
};
