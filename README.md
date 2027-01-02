# AutoApply

A Windows desktop app that finds internships, new-grad and entry-level software jobs, California
first, and fills in the applications so you only review and submit.

## Using it

1. **Open AutoApply** from the Desktop or Start Menu. If today's jobs haven't been collected yet it
   does that in the background: the SimplifyJobs and community lists, 1,800+ company job boards,
   230+ employers on Workday, Amazon, Workable, Himalayas, Y Combinator, Built In and Modesto-area
   employers. It reads each posting it can for the experience it asks for.
2. **Jobs** starts with early-career jobs in California you could get, best match first: Bay Area,
   then the rest of California, weighed by level, skills on your resume and age. The Match column
   is out of 100; hover for the reasons. Change the place, level, field, source or state in the
   filters, or type in the box: `react austin -embedded`.
3. **LinkedIn, Indeed, Handshake, Wellfound, ZipRecruiter, Glassdoor, Dice:** press `Ctrl+T`, pick
   one and sign in as yourself. **Add jobs on this page** puts the jobs on screen in your list.
   These sites don't allow robots, so AutoApply never visits them on its own.
4. **Fill in application** opens the job in a tab and fills in the form. Greenhouse, Lever and
   Ashby are one page. Elsewhere it presses Apply to reach the form, waits while you sign in, and
   fills each page as you get to it. **Fill in this page** does the same for any page you found
   yourself. SmartRecruiters blocks automatic filling, so there your details are ready to copy.
5. **You press Next and Submit.** AutoApply never does. Anything it isn't sure of is left for you.
6. **Applications** lists what's ready, saved and applied, and exports to a spreadsheet.

Right-click works on jobs, tabs, links, images and selected text. The mouse's side buttons go back
and forward.

| Keys | |
| --- | --- |
| `Ctrl+K` | Search jobs and commands |
| `Ctrl+T`, `Ctrl+W`, `Ctrl+Shift+T` | New tab, close tab, reopen tab |
| `Ctrl+L`, `Ctrl+F` | Address bar, find on page |
| `Alt+Left`, `Alt+Right`, `Ctrl+R` | Back, forward, reload |
| `Ctrl++`, `Ctrl+-`, `Ctrl+0` | Zoom |
| `Ctrl+1` to `Ctrl+5` | Switch view |
| `Space`, `Enter`, `S`, `H` | Check, open, save or hide a job |

Closing the window stops everything. Nothing runs at Windows startup.

## Claude for the written questions

`scripts/mcp.ts` lets Claude see the written questions left blank ("Why this company?"), the
posting and your resume, and put drafts into the empty boxes for you to edit. It can't submit, and
it isn't offered legal, personal, pay or work-authorization questions. Add it once to Claude Code:

```powershell
claude mcp add --scope user autoapply -- node "$PWD\node_modules\tsx\dist\cli.mjs" "$PWD\scripts\mcp.ts"
```

Then, with AutoApply open, ask Claude to "answer my open AutoApply questions". The posting and your
resume (without email and phone) go to Claude through your own account when you ask. Nothing is
sent otherwise.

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
