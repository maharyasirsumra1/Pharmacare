# PharmaCare — Email OTP Backend

A small, **zero-dependency** Node.js service that emails a 6-digit
verification code (OTP) through [Brevo](https://www.brevo.com/)
transactional email and verifies it. Production hosting is **Vercel
serverless functions**; `local-server.js` remains only as a local/legacy
single-process alternative.

The Brevo API key and OTP signing secret live only in Vercel environment
variables. **Never put either secret in the Flutter app** — anyone could
extract it from the APK.

## Endpoints

All responses are JSON. Errors look like
`{ "ok": false, "error": "<code>", "message": "<human readable>" }`.
`vercel.json` rewrites the clean paths below to the functions in `api/`.

### `GET /health`

```json
{ "ok": true, "service": "pharmacare-otp-backend", "configured": true }
```

`configured: false` means a required environment variable is missing or
`OTP_SIGNING_SECRET` is shorter than 32 characters.

### `POST /send-email-otp`

```bash
curl -X POST https://<your-project>.vercel.app/send-email-otp \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com"}'
```

```json
{
  "ok": true,
  "message": "Verification code sent. Check your email inbox (and spam folder).",
  "token": "<signed challenge token>",
  "expiresInSeconds": 300,
  "resendAfterSeconds": 60
}
```

The code itself is **never** returned by the API and never logged. The app
keeps `token` in memory and sends it back with the code the user types.

### `POST /verify-email-otp`

```bash
curl -X POST https://<your-project>.vercel.app/verify-email-otp \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","code":"123456","token":"<token from send>"}'
```

```json
{ "ok": true, "verified": true, "email": "user@example.com" }
```

## Stateless token design

Vercel functions do not share reliable process memory, so the production
flow does not store pending codes on the server. On send, the function:

1. Generates a random 6-digit code and emails it through Brevo.
2. Builds a payload containing the normalised email, issue/expiry times, a
   random nonce, and a **keyed HMAC-SHA256 digest** of the code.
3. Signs the payload with `OTP_SIGNING_SECRET` and returns it as `token`.

On verify, the function checks the signature, email match and 5-minute
expiry, then compares the keyed digest in constant time. The token does
not contain the plaintext code, and its keyed digest cannot be brute-forced
offline without the signing secret.

### Honest serverless limitations

- **Attempt limit:** without shared storage, the server cannot globally
  count wrong attempts or guarantee one-time consumption across instances.
  A valid token/code pair could therefore be replayed until its 5-minute
  expiry if someone obtained both. The app discards the token after success
  or repeated failures. A shared database/Redis would be required for a
  strict global attempt limit and one-time use.
- **Send rate limits:** cooldown and hourly counters are best-effort in a
  warm function instance only; another instance may not see them. Brevo's
  account quota still applies. Use a shared store or Vercel firewall/rate
  limiting if abuse becomes a concern.
- Changing `OTP_SIGNING_SECRET` invalidates outstanding tokens; users then
  request a new code.

## Environment variables

| Variable             | Required | Notes                                             |
|----------------------|----------|---------------------------------------------------|
| `BREVO_API_KEY`      | yes      | Brevo transactional email API key (secret)        |
| `BREVO_SENDER_EMAIL` | yes      | A sender address verified in Brevo                |
| `BREVO_SENDER_NAME`  | no       | Display name, default `PharmaCare`             |
| `OTP_SIGNING_SECRET` | yes      | Random secret, at least 32 characters             |

See `.env.example`. Never commit real values.

## Deploy on Vercel

1. Push this repo, including `otp-backend/`, to GitHub.
2. Open <https://vercel.com>, log in with GitHub, and choose
   **Add New → Project**.
3. Import `maharyasirsumra1/Hunar-Near-Me`.
4. Set **Root Directory** to `otp-backend`. Framework preset: **Other**.
   No build command is required.
5. Add the four environment variables above for Production (and Preview if
   desired). Generate `OTP_SIGNING_SECRET` as a long random value and paste
   it only into Vercel.
6. Deploy, then open `https://<your-project>.vercel.app/health` and confirm
   `"configured": true`.
7. Build the app with that deployment URL as the base URL:

```bash
flutter build apk --flavor public \
  --dart-define=OTP_BACKEND_URL=https://<your-project>.vercel.app
```

Do not add `/api` to the base URL; rewrites expose `/health`,
`/send-email-otp`, and `/verify-email-otp` at the root.

## Run locally

```bash
cd otp-backend
npm test
npm start
```

`npm start` runs the legacy single-process server for local checks. The
Vercel handlers are covered by `test/vercel.test.js` with Brevo mocked.

## Layout

```text
otp-backend/
  api/health.js             Vercel health function
  api/send-email-otp.js     Vercel send function
  api/verify-email-otp.js   Vercel verify function
  lib/vercel-handlers.js    Shared serverless handlers
  lib/otp-token.js          HMAC-signed stateless OTP token
  lib/brevo.js              Brevo API sender
  lib/email-template.js     Branded OTP email
  lib/otp-store.js          Shared validation/constants + legacy store
  local-server.js                 Local/legacy single-process server
  test/otp.test.js          Legacy server tests
  test/vercel.test.js       Serverless handler tests (Brevo mocked)
  vercel.json               Clean-path rewrites
  .env.example              Environment variable names only
```
