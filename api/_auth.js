// LoamLab authentication helpers (no external packages).
// Passwords: scrypt hashes. Sessions: HMAC-signed token in an httpOnly cookie.
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

const COOKIE = 'loam_session';
const SESSION_DAYS = 7;
const SCRYPT = { N: 16384, r: 8, p: 1 };

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 32, SCRYPT);
  return ['scrypt', SCRYPT.N, salt.toString('base64'), key.toString('base64')].join('$');
}

// Always does the same amount of work, even when the account does not exist,
// so response time does not reveal which emails are registered.
async function verifyPassword(password, stored) {
  if (!stored) { await scrypt(password, Buffer.alloc(16, 1), 32, SCRYPT); return false; }
  const [kind, n, salt, hash] = String(stored).split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const key = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, { ...SCRYPT, N: Number(n) || SCRYPT.N });
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const b64u = s => Buffer.from(s).toString('base64url');
const hmac = (data, secret) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

function signSession(userId, secret) {
  const payload = b64u(JSON.stringify({ u: userId, e: Date.now() + SESSION_DAYS * 864e5 }));
  return payload + '.' + hmac(payload, secret);
}

function verifySession(token, secret) {
  if (!token || !secret) return null;
  const [payload, sig] = String(token).split('.');
  if (!payload || !sig || !safeEqual(sig, hmac(payload, secret))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data && data.u && data.e > Date.now() ? data : null;
  } catch { return null; }
}

function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}

function sessionCookie(token, https) {
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${https ? '; Secure' : ''}`;
}
function clearCookie(https) {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${https ? '; Secure' : ''}`;
}

const normEmail = v => String(v || '').trim().toLowerCase();
const validEmail = v => v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const validPassword = v => typeof v === 'string' && v.length >= 8 && v.length <= 128;
const newId = () => crypto.randomUUID();

module.exports = { COOKIE, hashPassword, verifyPassword, safeEqual, signSession, verifySession, readCookie, sessionCookie, clearCookie, normEmail, validEmail, validPassword, newId };
