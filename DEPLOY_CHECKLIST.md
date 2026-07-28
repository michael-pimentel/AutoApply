# Deploy checklist

Running notes on what needs to be set in Vercel before this goes live. Not implemented yet -- just tracked here so nothing gets forgotten.

- [ ] `JWT_SECRET` -- set to a real random secret in the Vercel project's env vars. `.env` currently has a dev placeholder (`dev-secret-key-please-change-in-production`); do not deploy with that value.
- [ ] `CRON_SECRET` -- set in Vercel so `/api/ingest` can authenticate the cron trigger. Vercel Cron automatically attaches `Authorization: Bearer $CRON_SECRET` to its GET request when this env var is present on the project -- without it, `/api/ingest` refuses to run rather than allow an open endpoint (see `app/api/ingest/route.ts`).
- [ ] `RESEND_API_KEY` -- needed for the forgot-password email flow (`lib/auth/email.ts`) to actually send.
- [ ] `DATABASE_URL` -- already required locally; confirm the production Neon connection string is set separately from the dev one.
