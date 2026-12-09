import { snapshotError } from '../../src/snapshot';
import { requireUser } from '../_auth';
import { HttpError, json, readJson, type Env } from '../_http';

const MAX_SNAPSHOT_BYTES = 512 * 1024;
const WRITE_INTERVAL_SECONDS = 3;

type Saved = { version: number; updatedAt: number };
type SnapshotRow = Saved & { data_json: string };

function readSnapshot(db: D1Database, userId: string) {
  return db.prepare('SELECT version, updated_at AS updatedAt, data_json FROM user_snapshots WHERE user_id = ?')
    .bind(userId).first<SnapshotRow>();
}

function cloudSnapshot(row: SnapshotRow | null) {
  return row ? { version: row.version, updatedAt: row.updatedAt, data: JSON.parse(row.data_json) }
    : { version: 0, updatedAt: null, data: null };
}

function unchangedOrRateLimited(row: Saved, unchanged: boolean, cutoff: number) {
  if (unchanged) return json({ version: row.version, updatedAt: row.updatedAt });
  if (row.updatedAt > cutoff) {
    return json({ error: '同步过于频繁，请稍后重试。' }, 429, { 'Retry-After': String(WRITE_INTERVAL_SECONDS) });
  }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await requireUser(request, env);
  return json(cloudSnapshot(await readSnapshot(env.DB, user.id)));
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
  if (new TextEncoder().encode(stored).byteLength > MAX_SNAPSHOT_BYTES) {
    throw new HttpError(413, '备份超过云端 512 KiB 大小限制，仍已保存在本机。');
  }
  const previous = await env.DB.prepare(`
    SELECT version, updated_at AS updatedAt, data_json = ? AS unchanged
    FROM user_snapshots WHERE user_id = ?
  `).bind(stored, user.id).first<Saved & { unchanged: number }>();
  const updatedAt = Date.now();
  const cutoff = updatedAt - WRITE_INTERVAL_SECONDS * 1000;
  const noWrite = previous && unchangedOrRateLimited(previous, previous.unchanged === 1, cutoff);
  if (noWrite) return noWrite;

  // A concurrent request can only win if both the version and the write interval still permit it.
  const saved = baseVersion === 0 || force ? await env.DB.prepare(`
    INSERT INTO user_snapshots (user_id, data_json, version, updated_at) VALUES (?, ?, 1, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      data_json = excluded.data_json, version = user_snapshots.version + 1, updated_at = excluded.updated_at
    WHERE ? = 1 AND user_snapshots.updated_at <= ? AND user_snapshots.data_json <> excluded.data_json
    RETURNING version, updated_at AS updatedAt
  `).bind(user.id, stored, updatedAt, force ? 1 : 0, cutoff).first<Saved>() : await env.DB.prepare(`
    UPDATE user_snapshots SET data_json = ?, version = version + 1, updated_at = ?
    WHERE user_id = ? AND version = ? AND updated_at <= ? AND data_json <> ?1
    RETURNING version, updated_at AS updatedAt
  `).bind(stored, updatedAt, user.id, baseVersion, cutoff).first<Saved>();
  if (saved) return json(saved);

  const current = await readSnapshot(env.DB, user.id);
  return (current && unchangedOrRateLimited(current, current.data_json === stored, cutoff))
    ?? json(cloudSnapshot(current), 409);
};
