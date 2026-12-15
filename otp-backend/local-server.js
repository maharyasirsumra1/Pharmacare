'use strict';

/**
 * PharmaCare — email OTP backend.
 *
 * Zero-dependency Node.js HTTP service (built-in `http` only) so it deploys
 * reliably on Render's free tier with no install step surprises.
 *
 *   GET  /health            -> { ok, configured, ... }
 *   POST /send-email-otp    { email }        -> emails a 6-digit code
 *   POST /verify-email-otp  { email, code }  -> verifies + consumes it
 *
 * Codes are stored only as SHA-256 hashes (salted with the email), expire in
 * 5 minutes, allow max 5 verify attempts, a 60s resend cooldown, and hourly
 * rate limits per email (5) and per IP (20). Storage is in-memory: a
 * restart clears pending codes (see README).
 *
 * Environment:
 *   BREVO_API_KEY       Brevo transactional email API key (secret)
 *   BREVO_SENDER_EMAIL  Verified sender address in Brevo
 *   BREVO_SENDER_NAME   Sender display name (default "PharmaCare")
 *   PORT                Port to listen on (Render sets this; default 3000)
 *
 * The OTP code and the Brevo API key are never logged and never returned
 * in any response.
 */

const http = require('node:http');
const crypto = require('node:crypto');

const {
  OTP_TTL_MS,
  RESEND_COOLDOWN_MS,
  MAX_ATTEMPTS,
  OtpStore,
  hashOtp,
  isValidEmail,
  normaliseEmail,
  generateOtpCode,
} = require('./lib/otp-store');
const { createBrevoSender } = require('./lib/brevo');
const { buildOtpEmail } = require('./lib/email-template');

const MAX_BODY_BYTES = 10 * 1024;

function readConfig(env = process.env) {
  const apiKey = (env.BREVO_API_KEY || '').trim();
  const senderEmail = normaliseEmail(env.BREVO_SENDER_EMAIL || '');
  const senderName = (env.BREVO_SENDER_NAME || '').trim() || 'PharmaCare';
  return {
    apiKey,
    senderEmail,
    senderName,
    configured: Boolean(apiKey) && isValidEmail(senderEmail),
  };
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    ...extraHeaders,
  });
  res.end(body);
}

function sendError(res, status, error, message, extra = {}) {
  const headers = {};
  if (extra.retryAfterSeconds) headers['Retry-After'] = String(extra.retryAfterSeconds);
  sendJson(res, status, { ok: false, error, message, ...extra }, headers);
}

function clientIp(req) {
  // Render sits behind a proxy, so the real client IP is the first entry in
  // X-Forwarded-For. Fall back to the socket address (local dev / tests).
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        const err = new Error('Request body too large');
        err.code = 'body_too_large';
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        const err = new Error('Request body must be valid JSON');
        err.code = 'invalid_json';
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Create the HTTP server without listening, so tests can bind an ephemeral
 * port. Dependencies are injectable:
 *   options.env          environment map (default process.env)
 *   options.sender       async ({ to, code }) => void  (default: Brevo)
 *   options.now          () => ms since epoch           (default Date.now)
 *   options.generateCode () => 6-digit string           (default crypto)
 *   options.store        OtpStore instance              (default new)
 *   options.logger       { info, error }                (default console)
 */
function createServer(options = {}) {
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
  // An injected sender (tests) counts as configured even without env vars.
  const configured = Boolean(sender);
  const now = options.now || Date.now;
  const generateCode = options.generateCode || generateOtpCode;
  const store = options.store || new OtpStore();
  const logger = options.logger || console;

  async function handleSend(req, res) {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      if (err.code === 'body_too_large') {
        return sendError(res, 413, 'body_too_large', 'Request body is too large.');
      }
      return sendError(res, 400, 'invalid_json', 'Request body must be valid JSON.');
    }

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

    const ip = clientIp(req);
    const timestamp = now();

    const blocked = store.checkSendAllowed(email, ip, timestamp);
    if (blocked) {
      const messages = {
        resend_cooldown: 'Please wait before requesting another code.',
        rate_limited_email: 'Too many codes requested for this email. Please try again later.',
        rate_limited_ip: 'Too many codes requested. Please try again later.',
      };
      return sendError(res, 429, blocked.error, messages[blocked.error], {
        retryAfterSeconds: blocked.retryAfterSeconds,
      });
    }

    const code = generateCode();
    store.recordSendAttempt(email, ip, timestamp);
    store.saveCode(email, code, timestamp);

    try {
      await sender({ to: email, code });
    } catch (err) {
      // The user never received this code, so it must not be verifiable.
      store.deleteCode(email);
      logger.error(`OTP email send failed (${err.code || 'send_failed'})`);
      return sendError(
        res,
        502,
        'email_send_failed',
        'We could not send the verification email. Please try again.'
      );
    }

    store.markSent(email, now());
    return sendJson(res, 200, {
      ok: true,
      message: 'Verification code sent. Check your email inbox (and spam folder).',
      expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
      resendAfterSeconds: Math.round(RESEND_COOLDOWN_MS / 1000),
    });
  }

  async function handleVerify(req, res) {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      if (err.code === 'body_too_large') {
        return sendError(res, 413, 'body_too_large', 'Request body is too large.');
      }
      return sendError(res, 400, 'invalid_json', 'Request body must be valid JSON.');
    }

    const email = normaliseEmail(body.email);
    if (!isValidEmail(email)) {
      return sendError(res, 400, 'invalid_email', 'Enter a valid email address.');
    }

    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      return sendError(res, 400, 'invalid_code_format', 'Enter the 6-digit code from your email.');
    }

    const entry = store.getEntry(email);
    if (!entry) {
      return sendError(
        res,
        400,
        'no_active_code',
        'No active code for this email. Request a new code.'
      );
    }

    if (now() > entry.expiresAt) {
      store.deleteCode(email);
      return sendError(res, 410, 'code_expired', 'This code has expired. Request a new code.');
    }

    if (entry.attempts >= MAX_ATTEMPTS) {
      return sendError(
        res,
        429,
        'too_many_attempts',
        'Too many incorrect attempts. Request a new code.'
      );
    }

    const candidate = Buffer.from(hashOtp(email, code), 'hex');
    const stored = Buffer.from(entry.hash, 'hex');
    const matches =
      candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);

    if (!matches) {
      entry.attempts += 1;
      const attemptsRemaining = Math.max(0, MAX_ATTEMPTS - entry.attempts);
      if (attemptsRemaining === 0) {
        return sendError(
          res,
          429,
          'too_many_attempts',
          'Too many incorrect attempts. Request a new code.',
          { attemptsRemaining }
        );
      }
      return sendError(res, 401, 'invalid_code', 'Incorrect code. Please try again.', {
        attemptsRemaining,
      });
    }

    // Success consumes the code — it can never be replayed.
    store.deleteCode(email);
    return sendJson(res, 200, { ok: true, verified: true, email });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const path = url.pathname.replace(/\/+$/, '') || '/';

      // CORS: the Flutter app (and any web client) may call this API.
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          'Content-Length': '0',
        });
        return res.end();
      }

      if (path === '/health' || path === '/') {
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
                  'BREVO_API_KEY and/or BREVO_SENDER_EMAIL are not set; OTP emails cannot be sent yet.',
              }),
        });
      }

      if (path === '/send-email-otp') {
        if (req.method !== 'POST') {
          return sendError(res, 405, 'method_not_allowed', 'Use POST for this endpoint.');
        }
        return await handleSend(req, res);
      }

      if (path === '/verify-email-otp') {
        if (req.method !== 'POST') {
          return sendError(res, 405, 'method_not_allowed', 'Use POST for this endpoint.');
        }
        return await handleVerify(req, res);
      }

      return sendError(res, 404, 'not_found', 'Endpoint not found.');
    } catch (err) {
      logger.error(`Unhandled error (${err.code || err.name || 'error'})`);
      if (!res.headersSent) {
        return sendError(res, 500, 'internal_error', 'Something went wrong. Please try again.');
      }
      return res.end();
    }
  });

  // Exposed for tests / introspection.
  server.otpStore = store;
  server.otpConfig = { configured, senderName: config.senderName };
  return server;
}

// Vercel's Node preset uses this file as the entrypoint, while the api/
// files cover the serverless-functions layout. Export a real request
// handler (delegating to the signed-token handlers) so both layouts work.
const vercelHandlers = require('./lib/vercel-handlers');

function withResponseHelpers(res) {
  if (typeof res.status !== 'function') {
    res.status = function status(code) {
      res.statusCode = code;
      return res;
    };
  }
  if (typeof res.json !== 'function') {
    res.json = function json(payload) {
      if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(payload));
      return res;
    };
  }
  return res;
}

async function handler(req, res) {
  withResponseHelpers(res);
  const path = String(req.url || '/').split('?')[0].replace(/\/$/, '') || '/';
  try {
    if (path === '/' || path === '/health' || path === '/api/health') {
      return await vercelHandlers.health(req, res);
    }
    if (path === '/send-email-otp' || path === '/api/send-email-otp') {
      return await vercelHandlers.sendEmailOtp(req, res);
    }
    if (path === '/verify-email-otp' || path === '/api/verify-email-otp') {
      return await vercelHandlers.verifyEmailOtp(req, res);
    }
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ok: false, error: 'not_found', message: 'Not found.' }));
  } catch (err) {
    console.error(`handler failed (${err.code || err.name || 'error'})`);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    return res.end(
      JSON.stringify({ ok: false, error: 'server_error', message: 'Server error. Please try again.' })
    );
  }
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  http.createServer(handler).listen(port, '0.0.0.0', () => {
    console.log(`pharmacare-otp-backend listening on port ${port}`);
  });
}

module.exports = handler;
module.exports.default = handler;
module.exports.createServer = createServer;
module.exports.readConfig = readConfig;
module.exports.OtpStore = OtpStore;
module.exports.hashOtp = hashOtp;
module.exports.isValidEmail = isValidEmail;
module.exports.normaliseEmail = normaliseEmail;
module.exports.createBrevoSender = createBrevoSender;
module.exports.buildOtpEmail = buildOtpEmail;
