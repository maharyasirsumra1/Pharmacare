'use strict';

const { buildOtpEmail } = require('./email-template');

const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email';

/**
 * Create a sender that delivers the OTP email through Brevo's transactional
 * email API. `fetchImpl` is injectable so tests can mock Brevo.
 *
 * The API key is only ever placed in the `api-key` request header — it is
 * never logged and never included in thrown errors or API responses.
 */
function createBrevoSender({ apiKey, senderEmail, senderName, fetchImpl } = {}) {
  const doFetch = fetchImpl || globalThis.fetch;

  return async function sendOtpEmail({ to, code }) {
    const { subject, html, text } = buildOtpEmail(code);

    let response;
    try {
      response = await doFetch(BREVO_SEND_URL, {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to }],
          subject,
          htmlContent: html,
          textContent: text,
        }),
      });
    } catch (err) {
      // Network-level failure. Do not surface err details to the client.
      const wrapped = new Error('Email provider unreachable');
      wrapped.code = 'email_provider_unreachable';
      wrapped.cause = err;
      throw wrapped;
    }

    if (!response.ok) {
      // Status only — the provider body/key/code are never logged or returned.
      const wrapped = new Error(`Email provider rejected the send (HTTP ${response.status})`);
      wrapped.code = 'email_provider_rejected';
      wrapped.status = response.status;
      throw wrapped;
    }

    return { ok: true, status: response.status };
  };
}

module.exports = { createBrevoSender, BREVO_SEND_URL };
