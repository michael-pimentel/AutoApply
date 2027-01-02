# AutoApply

A Windows desktop app that finds internships, new-grad and entry-level software jobs across the
US and around Modesto, and fills in the applications so you only review and submit.

## Using it

1. **Open AutoApply** from the Desktop or Start Menu. If today's jobs haven't been collected yet it
   does that in the background: the SimplifyJobs internship and new-grad lists, 1,500+ company job
   boards, and Modesto-area employers. It reads each posting it can for the experience it asks for.
2. **Jobs** starts with internships, new-grad and entry-level jobs, and hides ones you can't apply
   to (for example students only, once you've graduated). Filter by level, location, date, field,
   state or form type, or type in the filter box: `react austin -embedded`.
3. **Fill in application** opens the form in a tab inside the window with your resume, profile and
   saved answers filled in. The panel on the right lists what was filled and what's left for you.
   This works on Greenhouse, Lever and Ashby. Other sites open in a tab beside your details, ready
   to copy.
4. **You press Submit.** AutoApply never does. Anything it isn't sure of is left for you.
5. **Applications** lists what's ready, saved and applied, and exports to a spreadsheet.

Shortcuts: `Ctrl+K` search, `Ctrl+1`-`4` switch view, `Space` check a job, `Enter` open it, `H` hide
it, `Ctrl+W` close a tab.

Closing the window stops everything. Nothing runs at Windows startup.

## Install

```powershell
npm install
npx tsx scripts/setup-local.ts "C:\path\to\resume.pdf"   # first time only
powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
```

## Commands

- `npm run app`: open the desktop app
- `npm run service`: the same without the window, at http://localhost:3000/today
- `npm run ingest`: collect jobs now
- `npm test`

Data lives in `.pgdata/` (bundled Postgres), logs in `.apply-artifacts/`, the window's own data and
job-site cookies in `.app-window/`.
