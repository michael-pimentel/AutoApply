/**
 * AutoApply, all in one process.
 *
 *   npm run app              -- server mode: runs until you stop it (Ctrl+C)
 *   npm run app -- --desktop -- desktop mode (the AutoApply icon): opens the app in its
 *                               own window and shuts everything down when you close it
 *                               (after the applier finishes any jobs in flight)
 *
 *   1. Starts the bundled Postgres (and applies any pending migrations).
 *   2. Starts the web app on http://localhost:3000 (bound to 127.0.0.1 only).
 *   3. Pulls new jobs every morning (DAILY_HOUR, default 7am) -- and right away if the
 *      last pull was more than 20 hours ago -- then shows a Windows notification and
 *      opens the Today page so you can approve the day's batch.
 *
 * The applier (scripts/apply.ts) is started separately, when you approve jobs.
 *
 * Usage: npm run app
 */
import 'dotenv/config';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, statSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { serve } from './db';

const ROOT = path.resolve(__dirname, '..');
const STATE_DIR = path.join(ROOT, '.apply-artifacts');
const STATE_FILE = path.join(STATE_DIR, 'daily-state.json');
const LOG_FILE = path.join(STATE_DIR, 'autoapply.log');
const PORT = Number(process.env.APP_PORT ?? 3000);
const DAILY_HOUR = Number(process.env.DAILY_HOUR ?? 7);
/** Raise this when the job rules change, so the next start re-reads every posting. */
const RULES_VERSION = 3;
const APP_URL = `http://localhost:${PORT}`;
const SERVICE = process.argv.includes('--service');
let stopping = false;

mkdirSync(STATE_DIR, { recursive: true });

function log(msg: string) {
    const line = `[${new Date().toLocaleString()}] ${msg}`;
    console.log(line);
    appendFileSync(LOG_FILE, line + '\n');
}

interface DailyState { lastIngest?: string; lastTry?: string; rules?: number; newJobs?: number; pulling?: boolean; step?: string; failed?: boolean }
function writeState(change: DailyState) { writeFileSync(STATE_FILE, JSON.stringify({ ...readState(), ...change })); }
function readState(): DailyState {
    try { return JSON.parse(readFileSync(STATE_FILE, 'utf8')); } catch { return {}; }
}

function npx(args: string[], opts: { inherit?: boolean; env?: NodeJS.ProcessEnv } = {}) {
    const bin = path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? `${args[0]}.cmd` : args[0]);
    return spawnSync(bin, args.slice(1), { cwd: ROOT, stdio: opts.inherit ? 'inherit' : 'pipe', shell: process.platform === 'win32', encoding: 'utf8', env: { ...process.env, ...opts.env } });
}

/** Progress for the desktop window (electron/main.cjs), which starts this with --service. */
function tell(type: 'progress' | 'ready' | 'failed', extra: { text?: string; url?: string } = {}) {
    process.send?.({ type, ...extra });
}

/** What ingest prints -> what the status bar says. Later lines win. */
const STEPS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
    [/Fetching (SimplifyJobs|the second)/, () => 'Reading the new-grad and internship lists.'],
    [/Fetching Modesto/, () => 'Checking Modesto-area employers.'],
    [/Searching Workday/, () => 'Searching Workday employers, Amazon, startups and more, California first.'],
    [/Polling ATS boards/, () => 'Checking company job boards and reading each posting.'],
    [/read (\d+) of (\d+) postings/, m => `Read ${m[1]} of ${m[2]} postings.`],
];

let pull: ChildProcess | null = null;
function runDaily(reason: string): void {
    if (pull) return;
    log(`Daily job pull (${reason})...`);
    writeState({ pulling: true, step: '' });
    const bin = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const child = spawn(process.execPath, [bin, 'scripts/ingest.ts'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    pull = child;
    let output = '';
    const onOutput = (d: Buffer) => {
        output += d;
        appendFileSync(LOG_FILE, d);
        for (const [re, step] of STEPS) { const m = String(d).match(re); if (m) writeState({ step: step(m) }); }
    };
    child.stdout.on('data', onOutput);
    child.stderr.on('data', onOutput);
    child.on('exit', code => {
        pull = null;
        if (stopping) { writeState({ pulling: false }); return; }
        const newJobs = [...output.matchAll(/(\d+) new\b(?! to poll)/g)].reduce((n, m) => n + Number(m[1]), 0);
        if (code === 0) writeState({ pulling: false, step: undefined, failed: false, lastIngest: new Date().toISOString(), rules: RULES_VERSION, newJobs });
        else writeState({ pulling: false, step: undefined, failed: true, lastTry: new Date().toISOString() });
        log(code === 0 ? `Daily pull finished: ${newJobs} new job(s).` : `Daily pull failed (exit ${code}).`);
    });
}

function due(): boolean {
    const { lastIngest: last, rules, lastTry } = readState();
    if (lastTry && Date.now() - new Date(lastTry).getTime() < 30 * 60_000) return false;
    if (!last || rules !== RULES_VERSION) return true;
    const lastAt = new Date(last).getTime();
    if (Date.now() - lastAt > 20 * 3_600_000) return true;
    const todayRun = new Date(); todayRun.setHours(DAILY_HOUR, 0, 0, 0);
    return Date.now() >= todayRun.getTime() && lastAt < todayRun.getTime();
}

/** True when there's no build yet or any app source file is newer than it. */
function buildStale(): boolean {
    const buildId = path.join(ROOT, '.next', 'BUILD_ID');
    if (!existsSync(buildId)) return true;
    const built = statSync(buildId).mtimeMs;
    const newer = (dir: string): boolean => {
        if (!existsSync(dir)) return false;
        for (const e of readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, e.name);
            if (e.isDirectory() ? newer(p) : statSync(p).mtimeMs > built) return true;
        }
        return false;
    };
    return ['app', 'components', 'lib', 'prisma/schema.prisma', 'middleware.ts', 'package.json']
        .some(rel => { const p = path.join(ROOT, rel); return existsSync(p) && (statSync(p).isDirectory() ? newer(p) : statSync(p).mtimeMs > built); });
}

/** True when the database schema changed after its generated client was made. */
function clientStale(): boolean {
    const made = path.join(ROOT, 'node_modules', '.prisma', 'client', 'index.js');
    return !existsSync(made) || statSync(path.join(ROOT, 'prisma', 'schema.prisma')).mtimeMs > statSync(made).mtimeMs;
}

function portOpen(port: number): Promise<boolean> {
    return new Promise(resolve => {
        const sock = require('node:net').connect({ port, host: '127.0.0.1' });
        sock.once('connect', () => { sock.destroy(); resolve(true); });
        sock.once('error', () => resolve(false));
    });
}

async function waitForWeb(timeoutMs = 60_000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        if (await portOpen(PORT)) return true;
        await new Promise(r => setTimeout(r, 500));
    }
    return false;
}

async function main() {
    if (await portOpen(PORT)) {
        tell('failed', { text: `Something else is already using port ${PORT}. If an older AutoApply window is open, close it, wait a few seconds and try again.` });
        log(`Port ${PORT} is already in use.`);
        process.exit(1);
    }
    log(`Starting AutoApply${SERVICE ? ' (desktop)' : ''}...`);
    writeState({ pulling: false, step: undefined });
    tell('progress', { text: 'Starting the database…' });
    let pg: Awaited<ReturnType<typeof serve>> | null = null;
    let web: ChildProcess | null = null;
    let build: ChildProcess | null = null;
    // Listen from the start, so closing the window during setup works too.
    const shutdown = async () => {
        if (stopping) return;
        stopping = true;
        log('Shutting down...');
        // A job pull cut short here simply runs again next time.
        const { applierRunning } = await import('../lib/apply/launcher');
        for (const pid of [build?.pid, pull?.pid, applierRunning().pid]) if (pid) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        if (web?.pid) spawnSync('taskkill', ['/PID', String(web.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        await pg?.stop().catch(() => {});
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

    if (SERVICE) {
        // Not "shutdown": embedded-postgres listens for that word and exits without stopping the database.
        process.on('message', m => { if (m === 'quit') void shutdown(); if (m === 'pull') runDaily('asked'); });
        process.on('disconnect', () => void shutdown()); // the window is gone
    }

    pg = await serve().catch(async err => {
        if (/already in use/.test(String(err))) { log('Postgres already running -- reusing it.'); return null; }
        throw err;
    });
    if (clientStale()) {
        tell('progress', { text: 'Updating…' });
        const gen = npx(['prisma', 'generate']);
        if (gen.status !== 0) log(`prisma generate failed:\n${gen.stdout}\n${gen.stderr}`);
    }
    const migrate = npx(['prisma', 'migrate', 'deploy']);
    if (migrate.status !== 0) log(`prisma migrate deploy failed:\n${migrate.stdout}\n${migrate.stderr}`);

    if (buildStale()) {
        log('Building the web app (after code changes, ~1-2 min)...');
        tell('progress', { text: 'Setting up the new version. This takes a minute or two, only after an update.' });
        // .env says NODE_ENV=development (for `npm run dev`); a build with that breaks.
        const env = { ...process.env, NODE_ENV: 'production' as const };
        const child = build = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next'), 'build'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
        let output = '';
        child.stdout.on('data', d => { output += d; });
        child.stderr.on('data', d => { output += d; });
        const code = await new Promise<number | null>(r => child.on('exit', r));
        build = null;
        if (stopping) return;
        if (code !== 0) {
            log(`next build failed:\n${output}`);
            tell('failed', { text: 'The app failed to build. Details are in .apply-artifacts\\autoapply.log' });
            await pg?.stop().catch(() => {});
            process.exit(1);
        }
    }

    // Forms that were mid-fill when the app last closed go back to Saved.
    const { db } = await import('../lib/db/db');
    await db.application.updateMany({ where: { status: { in: ['OPENING', 'FILLING'] } }, data: { status: 'QUEUED' } }).catch(err => log(`Could not reset open forms: ${err}`));
    await db.$disconnect();
    tell('progress', { text: 'Opening…' });

    const nextBin = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
    if (stopping) return;
    web = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)], {
        cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, NODE_ENV: 'production' },
    });
    web.stdout?.on('data', d => appendFileSync(LOG_FILE, d));
    web.stderr?.on('data', d => appendFileSync(LOG_FILE, d));
    web.on('exit', code => log(`Web app exited (${code}).`));
    log(`Web app: ${APP_URL}`);

    if (await waitForWeb()) tell('ready', { url: APP_URL });
    else tell('failed', { text: 'The app didn’t start in time. Details are in .apply-artifacts\\autoapply.log' });

    // Check whether today's pull is due now, then every 10 minutes while open.
    setTimeout(() => { if (due()) runDaily('startup'); }, 3000);
    setInterval(() => { if (due()) runDaily('scheduled'); }, 10 * 60_000);
}

main().catch(err => { log(`Fatal: ${err instanceof Error ? err.stack : err}`); process.exit(1); });
