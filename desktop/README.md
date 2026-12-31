# AutoApply Desktop

A small browser for applying to jobs. Everything happens in one window:

- **Tabs and an address bar.** Type a URL or a Google search. Links that open new windows (Apply buttons, Gmail, OAuth) open as tabs instead.
- **Remembers sign-ins.** Gmail, LinkedIn and ATS accounts stay signed in between runs.
- **Assistant panel** (Ctrl+J). On an application page, click **Scan this application**:
  - Standard fields (name, email, phone, links, school, degree, location) are filled from your AutoApply profile.
  - Your PDF resume is attached to the resume upload field.
  - Open questions ("Why us?", "Your hardest project") get an answer from your saved answer bank, or an AI draft from your profile and the posting. AI drafts are marked yellow so you review them.
  - Consent boxes and anything that needs a fact your profile lacks are marked red for you to answer yourself.
  - Fields inside embedded iframes (e.g. a Greenhouse form on a company's own site) work too.
- Click **Fill the page**, check the page, then **click Submit yourself**. The app never submits.
- **Save my answers for next time** stores your edited answers so the next application reuses them.

## Run it

1. Start the AutoApply web app (from the repo root): `docker compose up -d`, then `npm run dev`.
2. In the web app, open **Settings → Extension API Tokens** and create a token.
3. Start the desktop app:
   ```bash
   cd desktop
   npm install
   npm start
   ```
4. Paste the token into the Assistant panel. The token is stored encrypted with your OS keychain where available.

Shortcuts: Ctrl+T new tab, Ctrl+W close, Ctrl+L address bar, Ctrl+R reload, Alt+←/→ back/forward, Ctrl+J assistant.

## Test

```bash
npm test
```

Launches the app against a fake AutoApply server and a local application form (text fields, file upload, select, radio, checkboxes, a searchable dropdown, a cross-origin iframe). Checks that new windows become tabs, every field is found and filled, consent is left alone, and nothing is submitted. On Linux without a display, run it under `xvfb-run`.
