import crypto from 'node:crypto';

export interface JwtPayload {
  sub?: string;
  exp?: number;
  nbf?: number;
  iat?: number;
  [key: string]: unknown;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export function signJwtHs256(
  payload: JwtPayload,
  secret: string,
  expiresInSeconds = 3600
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = {
    iat: nowSec,
    exp: nowSec + expiresInSeconds,
    ...payload,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto.createHmac('sha256', secret).update(signingInput).digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export function verifyJwtHs256(
  token: string,
  secret: string
): { valid: true; payload: JwtPayload } | { valid: false; reason: string } {
  if (!token || !secret) {
    return { valid: false, reason: 'Missing token or secret' };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'Malformed JWT' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) {
    return { valid: false, reason: 'Malformed JWT segments' };
  }

  let header: any;
  let payload: JwtPayload;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
  } catch {
    return { valid: false, reason: 'Invalid JWT encoding' };
  }

  if (header?.alg !== 'HS256') {
    return { valid: false, reason: 'Unsupported JWT algorithm' };
  }

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  const actualSig = base64UrlDecode(sigB64);

  if (
    actualSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(actualSig, expectedSig)
  ) {
    return { valid: false, reason: 'Invalid JWT signature' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec) {
    return { valid: false, reason: 'Token not yet valid' };
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    return { valid: false, reason: 'Token expired or missing exp' };
  }
  if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0) {
    return { valid: false, reason: 'Missing subject claim' };
  }

  return { valid: true, payload };
}
