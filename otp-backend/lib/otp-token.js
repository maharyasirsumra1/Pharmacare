'use strict';

const crypto = require('node:crypto');
const { OTP_TTL_MS, normaliseEmail } = require('./otp-store');

function base64Url(buffer) {
  return Buffer.from(buffer).toString('base64url');
}

function hmac(secret, value) {
  return crypto.createHmac('sha256', secret).update(value, 'utf8').digest();
}

function codeDigest(secret, email, nonce, code) {
  return base64Url(hmac(secret, `otp-code:v1:${email}:${nonce}:${code}`));
}

/**
 * Create a stateless, signed OTP challenge token.
 *
 * The token contains the email, expiry, a random nonce and a keyed HMAC
 * digest of the code. It never contains the plaintext code. Because the
 * digest is keyed with OTP_SIGNING_SECRET, possession of the token alone
 * does not let an attacker brute-force the six digits offline.
 */
function createOtpToken({ secret, email, code, now = Date.now(), nonce }) {
  const normalised = normaliseEmail(email);
  const challengeNonce = nonce || crypto.randomBytes(18).toString('base64url');
  const payload = {
    v: 1,
    email: normalised,
    iat: now,
    exp: now + OTP_TTL_MS,
    nonce: challengeNonce,
    digest: codeDigest(secret, normalised, challengeNonce, code),
  };
  const encodedPayload = base64Url(JSON.stringify(payload));
  const signature = base64Url(hmac(secret, `otp-token:v1:${encodedPayload}`));
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt: payload.exp,
    expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
  };
}

function safeEqualText(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Verify a token/code pair without server-side storage.
 * Returns { ok: true, email } or { ok: false, error }.
 */
function verifyOtpToken({ secret, token, email, code, now = Date.now() }) {
  if (!secret || typeof token !== 'string' || token.length > 2048) {
    return { ok: false, error: 'invalid_token' };
  }
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, error: 'invalid_token' };
  }

  const expectedSignature = base64Url(hmac(secret, `otp-token:v1:${parts[0]}`));
  if (!safeEqualText(parts[1], expectedSignature)) {
    return { ok: false, error: 'invalid_token' };
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'invalid_token' };
  }

  const normalised = normaliseEmail(email);
  if (
    !payload ||
    payload.v !== 1 ||
    payload.email !== normalised ||
    typeof payload.exp !== 'number' ||
    typeof payload.nonce !== 'string' ||
    typeof payload.digest !== 'string'
  ) {
    return { ok: false, error: 'invalid_token' };
  }
  if (now > payload.exp) {
    return { ok: false, error: 'code_expired' };
  }

  const candidate = codeDigest(secret, normalised, payload.nonce, code);
  if (!safeEqualText(candidate, payload.digest)) {
    return { ok: false, error: 'invalid_code' };
  }
  return { ok: true, email: normalised, expiresAt: payload.exp };
}

module.exports = { createOtpToken, verifyOtpToken };
