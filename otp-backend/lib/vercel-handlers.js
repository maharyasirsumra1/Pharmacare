'use strict';

const {
  RESEND_COOLDOWN_MS,
  isValidEmail,
  normaliseEmail,
  generateOtpCode,
} = require('./otp-store');
const { createBrevoSender } = require('./brevo');
const { createOtpToken, verifyOtpToken } = require('./otp-token');

const MAX_BODY_BYTES = 10 * 1024;
// Best-effort warm-instance abuse controls. Vercel may run multiple
// instances and can recycle them, so these counters are not a global
// guarantee; the signed token/expiry remain authoritative.
const SEND_WINDOW_MS = 60 * 60 * 1000;
const EMAIL_SEND_LIMIT = 5;
const IP_SEND_LIMIT = 20;

function readConfig(env = process.env) {
  const apiKey = (env.BREVO_API_KEY || '').trim();
  const senderEmail = normaliseEmail(env.BREVO_SENDER_EMAIL || '');
  const senderName = (env.BREVO_SENDER_NAME || '').trim() || 'PharmaCare';
  const signingSecret = (env.OTP_SIGNING_SECRET || '').trim();
  return {
    apiKey,
    senderEmail,
    senderName,
    signingSecret,
    configured:
      Boolean(apiKey) && isValidEmail(senderEmail) && signingSecret.length >= 32,
  };
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function sendJson(res, status, payload, extraHeaders = {}) {
  setCors(res);
  for (const [name, value] of Object.entries(extraHeaders)) {
    res.setHeader(name, value);
  }
  return res.status(status).json(payload);
}

function sendError(res, status, error, message, extra = {}) {
  const headers = {};
  if (extra.retryAfterSeconds) headers['Retry-After'] = String(extra.retryAfterSeconds);
  return sendJson(res, status, { ok: false, error, message, ...extra }, headers);
}

function clientIp(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return String(forwarded[0]).split(',')[0].trim();
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body) > MAX_BODY_BYTES) {
      const err = new Error('Request body too large');
      err.code = 'body_too_large';
      throw err;
    }
    if (!req.body.trim()) return {};
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      const err = new Error('Request body must be valid JSON');
      err.code = 'invalid_json';
      throw err;
    }
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const err = new Error('Request body too large');
      err.code = 'body_too_large';
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    const err = new Error('Request body must be valid JSON');
    err.code = 'invalid_json';
    throw err;
  }
}

function prune(map, key, now) {
  const kept = (map.get(key) || []).filter((time) => time > now - SEND_WINDOW_MS);
  if (kept.length) map.set(key, kept);
  else map.delete(key);
  return kept;
}

function createHandlers(options = {}) {
  const config = readConfig(options.env || process.env);
  const sender =
    options.sender ||
    (config.configured
      ? createBrevoSender({
          apiKey: config.apiKey,
          senderEmail: config.senderEmail,
          senderName: config.senderName,
          fetchImpl: options.fetchImpl,
        })
      : null);
  // Injected sender is for tests; production also requires a signing secret.
  const configured = Boolean(sender) && config.signingSecret.length >= 32;
  const now = options.now || Date.now;
  const generateCode = options.generateCode || generateOtpCode;
  const logger = options.logger || console;
  const sendAttempts = options.sendAttempts || {
    byEmail: new Map(),
    byIp: new Map(),
    lastSentAt: new Map(),
  };

  async function parseBody(req, res) {
    try {
      return await readJsonBody(req);
    } catch (err) {
      if (err.code === 'body_too_large') {
        sendError(res, 413, 'body_too_large', 'Request body is too large.');
      } else {
        sendError(res, 400, 'invalid_json', 'Request body must be valid JSON.');
      }
      return null;
    }
  }

  async function health(req, res) {
    if (req.method === 'OPTIONS') {
      setCors(res);
      return res.status(204).end();
    }
    if (req.method !== 'GET') {
      return sendError(res, 405, 'method_not_allowed', 'Use GET for this endpoint.');
    }
    return sendJson(res, 200, {
      ok: true,
      service: 'pharmacare-otp-backend',
      configured,
      ...(configured
        ? {}
        : {
            message:
              'BREVO_API_KEY, BREVO_SENDER_EMAIL and/or OTP_SIGNING_SECRET are not configured correctly.',
          }),
    });
  }

  async function sendEmailOtp(req, res) {
    if (req.method === 'OPTIONS') {
      setCors(res);
      return res.status(204).end();
    }
    if (req.method !== 'POST') {
      return sendError(res, 405, 'method_not_allowed', 'Use POST for this endpoint.');
    }
    const body = await parseBody(req, res);
    if (!body) return undefined;

    const email = normaliseEmail(body.email);
    if (!isValidEmail(email)) {
      return sendError(res, 400, 'invalid_email', 'Enter a valid email address.');
    }
    if (!configured) {
      return sendError(
        res,
        503,
        'not_configured',
        'Email verification is not configured on the server yet. Please try again later.'
      );
    }

    const timestamp = now();
    const ip = clientIp(req);
    const lastSent = sendAttempts.lastSentAt.get(email);
    if (lastSent !== undefined && timestamp - lastSent < RESEND_COOLDOWN_MS) {
      return sendError(res, 429, 'resend_cooldown', 'Please wait before requesting another code.', {
        retryAfterSeconds: Math.ceil((RESEND_COOLDOWN_MS - (timestamp - lastSent)) / 1000),
      });
    }
    const emailSends = prune(sendAttempts.byEmail, email, timestamp);
    if (emailSends.length >= EMAIL_SEND_LIMIT) {
      return sendError(
        res,
        429,
        'rate_limited_email',
        'Too many codes requested for this email. Please try again later.',
        { retryAfterSeconds: Math.ceil((emailSends[0] + SEND_WINDOW_MS - timestamp) / 1000) }
      );
    }
    const ipSends = prune(sendAttempts.byIp, ip, timestamp);
    if (ipSends.length >= IP_SEND_LIMIT) {
      return sendError(res, 429, 'rate_limited_ip', 'Too many codes requested. Please try again later.', {
        retryAfterSeconds: Math.ceil((ipSends[0] + SEND_WINDOW_MS - timestamp) / 1000),
      });
    }

    emailSends.push(timestamp);
    sendAttempts.byEmail.set(email, emailSends);
    ipSends.push(timestamp);
    sendAttempts.byIp.set(ip, ipSends);

    const code = generateCode();
    try {
      await sender({ to: email, code });
    } catch (err) {
      logger.error(`OTP email send failed (${err.code || 'send_failed'})`);
      return sendError(
        res,
        502,
        'email_send_failed',
        'We could not send the verification email. Please try again.'
      );
    }

    const issuedAt = now();
    sendAttempts.lastSentAt.set(email, issuedAt);
    const challenge = createOtpToken({
      secret: config.signingSecret,
      email,
      code,
      now: issuedAt,
    });
    return sendJson(res, 200, {
      ok: true,
      message: 'Verification code sent. Check your email inbox (and spam folder).',
      token: challenge.token,
      expiresInSeconds: challenge.expiresInSeconds,
      resendAfterSeconds: Math.round(RESEND_COOLDOWN_MS / 1000),
    });
  }

  async function verifyEmailOtp(req, res) {
    if (req.method === 'OPTIONS') {
      setCors(res);
      return res.status(204).end();
    }
    if (req.method !== 'POST') {
      return sendError(res, 405, 'method_not_allowed', 'Use POST for this endpoint.');
    }
    const body = await parseBody(req, res);
    if (!body) return undefined;

    const email = normaliseEmail(body.email);
    if (!isValidEmail(email)) {
      return sendError(res, 400, 'invalid_email', 'Enter a valid email address.');
    }
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      return sendError(res, 400, 'invalid_code_format', 'Enter the 6-digit code from your email.');
    }
    if (!configured) {
      return sendError(
        res,
        503,
        'not_configured',
        'Email verification is not configured on the server yet. Please try again later.'
      );
    }
    if (typeof body.token !== 'string' || !body.token) {
      return sendError(
        res,
        400,
        'no_active_code',
        'No active code for this email. Request a new code.'
      );
    }

    const result = verifyOtpToken({
      secret: config.signingSecret,
      token: body.token,
      email,
      code,
      now: now(),
    });
    if (!result.ok) {
      if (result.error === 'code_expired') {
        return sendError(res, 410, 'code_expired', 'This code has expired. Request a new code.');
      }
      if (result.error === 'invalid_code') {
        return sendError(res, 401, 'invalid_code', 'Incorrect code. Please try again.');
      }
      return sendError(
        res,
        400,
        'invalid_token',
        'This verification request is no longer valid. Request a new code.'
      );
    }
    return sendJson(res, 200, { ok: true, verified: true, email });
  }

  return { health, sendEmailOtp, verifyEmailOtp, configured };
}

const defaultHandlers = createHandlers();

module.exports = {
  createHandlers,
  readConfig,
  health: defaultHandlers.health,
  sendEmailOtp: defaultHandlers.sendEmailOtp,
  verifyEmailOtp: defaultHandlers.verifyEmailOtp,
};
