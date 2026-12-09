import { HttpError, readJson, type Env } from './_http';

export interface User {
  id: string;
  username: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const tokenLifetime = 30 * 24 * 60 * 60;
const issuer = 'packlite';
const audience = 'packlite-web';

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid base64url');
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
}

const header = base64url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
const encodePayload = (payload: Record<string, unknown>) => base64url(encoder.encode(JSON.stringify(payload)));

async function signingKey(env: Env) {
  const secret = encoder.encode(env.JWT_SECRET ?? '');
  if (secret.byteLength < 32) throw new HttpError(503, '云同步服务尚未配置签名密钥。');
  return crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signToken(user: User, env: Env) {
  const iat = Math.floor(Date.now() / 1000);
  const payload = encodePayload({ iss: issuer, aud: audience, sub: user.id, iat, exp: iat + tokenLifetime });
  const input = `${header}.${payload}`;
  const signature = await crypto.subtle.sign('HMAC', await signingKey(env), encoder.encode(input));
  return `${input}.${base64url(new Uint8Array(signature))}`;
}

export async function requireUser(request: Request, env: Env): Promise<User> {
  const unauthorized = new HttpError(401, '请重新登录账号。');
  const token = /^Bearer ([\S]+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token || token.length > 4096) throw unauthorized;
  const [encodedHeader, payload, signature, extra] = token.split('.');
  if (encodedHeader !== header || !payload || !signature || extra !== undefined) throw unauthorized;
  const key = await signingKey(env);
  let userId: string;
  try {
    const decodedSignature = fromBase64url(signature);
    if (decodedSignature.length !== 32 || base64url(decodedSignature) !== signature) throw unauthorized;
    if (!await crypto.subtle.verify('HMAC', key, decodedSignature, encoder.encode(`${encodedHeader}.${payload}`))) throw unauthorized;
    const claims = JSON.parse(decoder.decode(fromBase64url(payload)));
    const now = Math.floor(Date.now() / 1000);
    if (claims?.iss !== issuer || claims.aud !== audience || typeof claims.sub !== 'string' || !claims.sub
      || !Number.isSafeInteger(claims.iat) || claims.iat > now + 30
      || !Number.isSafeInteger(claims.exp) || claims.exp <= now) throw unauthorized;
    userId = claims.sub;
  } catch {
    throw unauthorized;
  }
  const user = await env.DB.prepare('SELECT id, username FROM users WHERE id = ?').bind(userId).first<User>();
  if (!user) throw unauthorized;
  return user;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const input = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, input, 256));
}

export async function makePassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: base64url(salt), hash: base64url(await derive(password, salt)) };
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) mismatch |= a[i] ^ b[i];
  return mismatch === 0;
}

export async function matchesPassword(password: string, salt?: string, hash?: string) {
  const actual = await derive(password, salt ? fromBase64url(salt) : new Uint8Array(16));
  return sameBytes(actual, hash ? fromBase64url(hash) : new Uint8Array(32));
}

export async function matchesInvite(code: unknown, expected: string) {
  if (typeof code !== 'string') return false;
  const [given, wanted] = await Promise.all([crypto.subtle.digest('SHA-256', encoder.encode(code)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected))]);
  return sameBytes(new Uint8Array(given), new Uint8Array(wanted));
}

export async function readCredentials(request: Request) {
  const input = await readJson(request, 8 * 1024);
  const username = typeof input.username === 'string' ? input.username.trim().normalize('NFKC') : '';
  if (!/^[A-Za-z0-9_\p{Script=Han}]{3,32}$/u.test(username)) {
    throw new HttpError(400, '用户名需为 3–32 个汉字、字母、数字或下划线。');
  }
  if (typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 128) {
    throw new HttpError(400, '密码需为 8–128 个字符。');
  }
  return { username, password: input.password, inviteCode: input.inviteCode, turnstileToken: input.turnstileToken };
}
