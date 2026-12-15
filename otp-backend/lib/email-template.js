'use strict';

/**
 * Professional OTP email (HTML + plain text), PharmaCare green branding.
 * The code is the only interpolated value and is always 6 digits, so no
 * HTML escaping concerns arise here.
 */
function buildOtpEmail(code) {
  const subject = `${code} is your PharmaCare verification code`;

  const text = [
    'PharmaCare',
    '',
    'Your verification code is:',
    '',
    `    ${code}`,
    '',
    'This code expires in 5 minutes. Enter it in the PharmaCare app to',
    'verify your email address.',
    '',
    'Never share this code with anyone. PharmaCare will never ask you',
    'for it by phone, SMS, or WhatsApp.',
    '',
    "If you didn't request this code, you can safely ignore this email —",
    'no account changes will be made.',
    '',
    '— Team PharmaCare',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#f2f7f3;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2f7f3;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #dcebe0;">
        <tr>
          <td style="background-color:#15803d;padding:24px 32px;">
            <div style="color:#ffffff;font-size:22px;font-weight:bold;">PharmaCare</div>
            <div style="color:#bbf7d0;font-size:13px;margin-top:4px;">Your pharmacy, cared for</div>
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <h1 style="margin:0 0 12px 0;font-size:20px;color:#14532d;">Verify your email</h1>
            <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#374151;">
              Use the verification code below in the PharmaCare app.
              It expires in <strong>5 minutes</strong>.
            </p>
            <div style="background-color:#f0fdf4;border:1px dashed #16a34a;border-radius:12px;padding:20px;text-align:center;">
              <span style="font-size:40px;font-weight:bold;letter-spacing:12px;color:#15803d;">${code}</span>
            </div>
            <p style="margin:24px 0 0 0;font-size:13px;line-height:1.6;color:#6b7280;">
              Never share this code with anyone. PharmaCare will never ask
              you for it by phone, SMS, or WhatsApp.
            </p>
            <p style="margin:12px 0 0 0;font-size:13px;line-height:1.6;color:#6b7280;">
              If you didn&rsquo;t request this code, you can safely ignore this
              email &mdash; no account changes will be made.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px;background-color:#f9fafb;border-top:1px solid #e5e7eb;">
            <div style="font-size:12px;color:#9ca3af;">&mdash; Team PharmaCare</div>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

module.exports = { buildOtpEmail };
