import { parseSnapshot } from '../snapshot';
import type { AppSnapshot } from '../types';

export interface Session {
  token: string;
  user: { id: string; username: string };
}

export interface CloudSnapshot {
  version: number;
  updatedAt: number | null;
  data: AppSnapshot | null;
}

const sessionKey = 'packlite:session';

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfterMs?: number) { super(message); }
}

export function loadSession(): Session | null {
  try {
    const value = JSON.parse(localStorage.getItem(sessionKey) ?? 'null');
    if (typeof value?.token === 'string' && typeof value.user?.id === 'string' && typeof value.user?.username === 'string') return value;
  } catch {
    // Local-first use remains available when browser storage access is restricted.
  }
  return null;
}

export function saveSession(value: Session | null) {
  if (value) localStorage.setItem(sessionKey, JSON.stringify(value));
  else localStorage.removeItem(sessionKey);
}

export const isSessionEvent = (event: StorageEvent) => event.key === sessionKey || event.key === null;

async function request(path: string, options: RequestInit, token?: string) {
  const headers = new Headers(options.headers);
  if (options.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`/api/${path}`, { ...options, headers, cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok && !(path === 'sync' && options.method === 'PUT' && response.status === 409)) {
    const retryAfter = Number(response.headers.get('Retry-After'));
    const retryAfterMs = Number.isSafeInteger(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined;
    throw new ApiError(response.status, body?.error ?? '云同步服务暂不可用。', retryAfterMs);
  }
  if (!body) throw new ApiError(response.status, '云同步服务响应无效。');
  return { status: response.status, body };
}

export async function authenticate(mode: 'login' | 'register', credentials: {
  username: string; password: string; inviteCode?: string; turnstileToken?: string;
}): Promise<Session> {
  const { body } = await request(`auth/${mode}`, { method: 'POST', body: JSON.stringify(credentials) });
  if (typeof body.token !== 'string' || typeof body.user?.id !== 'string' || typeof body.user?.username !== 'string') {
    throw new Error('账号服务响应无效。');
  }
  return body;
}

function readCloud(body: Record<string, unknown>): CloudSnapshot {
  if (body.version === 0 && body.data === null && body.updatedAt === null) return { version: 0, updatedAt: null, data: null };
  const { version, updatedAt } = body;
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1 || typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) {
    throw new Error('云端版本信息无效。');
  }
  return { version, updatedAt, data: parseSnapshot(body.data) };
}

export async function fetchCloud(token: string, signal: AbortSignal) {
  const { body } = await request('sync', { method: 'GET', signal }, token);
  return readCloud(body);
}

export async function sendCloud(token: string, data: AppSnapshot, baseVersion: number, force: boolean, signal: AbortSignal) {
  const { status, body } = await request('sync', { method: 'PUT', signal, body: JSON.stringify({ data, baseVersion, force }) }, token);
  if (status === 409) return { conflict: readCloud(body) } as const;
  const { version, updatedAt } = body;
  if (!Number.isSafeInteger(version) || version < 1 || !Number.isFinite(updatedAt)) {
    throw new Error('云端写入回执无效。');
  }
  return { saved: { version: Number(version), updatedAt: Number(updatedAt) } } as const;
}
