# AutoApply Skill — OpenClaw Agent Reference

## Overview

The `autoapply-agent` is an OpenClaw standing-order agent that runs every 4 hours to find new internship/job postings and automatically submit applications using Puppeteer.

**Supported job boards:** Greenhouse, Lever, Ashby

---

## How It Works

```
Every 4 hours
    └─ get-pending-jobs.ts        Query DB for active jobs with no application
         └─ [up to 5 sub-agents]
              └─ create-application.ts   Create DRAFT → call AutoApplyService → SUBMITTED/FAILED
                   └─ AutopilotLog       Record every outcome in the DB
```

---

## Scripts

### `scripts/get-pending-jobs.ts`
Queries jobs where:
- `Job.isActive = true`
- No `Application` row exists for `(userId, jobId)`
- Company not in `CompanyBlacklist` for that user

**Usage:**
```bash
npx tsx scripts/get-pending-jobs.ts --userId <userId> [--limit 20]
```

**Output:** JSON array of `{ id, title, company, applyUrl, source }`

---

### `scripts/create-application.ts`
Creates an `Application` record (status `DRAFT`), calls `AutoApplyService.apply()`, and logs to `AutopilotLog`.

**Usage:**
```bash
npx tsx scripts/create-application.ts --jobId <jobId> --userId <userId>
```

**Output:** JSON result `{ success, applicationId, jobId }` or `{ skipped, reason }`

---

## OpenClaw Config (`openclaw.json`)

| Setting | Value |
|---|---|
| Agent name | `autoapply-agent` |
| Schedule | `0 */4 * * *` (every 4 hours) |
| Max concurrent sub-agents | 5 |
| Sub-agent timeout | 300 seconds |
| Sub-agent model | `ollama/qwen2.5:7b` (local GPU, free) |
| Spawn depth | 1 (sub-agents cannot spawn further children) |

---

## Start / Stop

```bash
# Start OpenClaw gateway (runs forever, respects cron schedule)
openclaw start

# Check status
openclaw gateway status

# View agent logs
openclaw logs autoapply-agent

# Stop
openclaw stop
```

---

## Required `.env` Variables

| Variable | Description |
|---|---|
| `AUTOAPPLY_USER_ID` | Your user ID from the AutoApply dashboard |
| `DATABASE_URL` | Neon PostgreSQL connection string |
| `PUPPETEER_ENABLED` | Set to `true` |
| `PUPPETEER_HEADLESS` | Set to `true` for background operation |

---

## Monitoring Results

Applications are logged in the `AutopilotLog` table. Query them:

```sql
SELECT action, status, "errorMessage", timestamp
FROM "AutopilotLog"
WHERE "userId" = '<your-user-id>'
ORDER BY timestamp DESC
LIMIT 50;
```

Or check the AutoApply dashboard → Applications tab.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `openclaw: Node.js v22.19+ required` | Update Node.js to 22.19+ (see below) |
| `AUTOAPPLY_USER_ID not set` | Add it to `.env`, copy your user ID from the dashboard URL |
| Application status stuck at DRAFT | Check AutopilotLog for error message; likely a Puppeteer form-fill issue |
| CAPTCHA detected | Manual step required; OpenClaw logs and skips, does not retry |
| `No resume found` error | Upload a base resume in your profile settings |

### Updating Node.js on Windows
```powershell
# Option 1: winget
winget install OpenJS.NodeJS.LTS

# Option 2: download from nodejs.org and reinstall
```
