/**
 * Local Postgres that ships inside node_modules (embedded-postgres), so AutoApply runs
 * on this machine with no Docker and no system Postgres password.
 *
 *   npx tsx scripts/db.ts serve   -- run Postgres in the foreground (Ctrl+C to stop)
 *   npx tsx scripts/db.ts start   -- make sure it's running; spawns it in the background
 *                                    if not, then waits until it accepts connections
 *   npx tsx scripts/db.ts stop    -- stop a background instance
 *
 * Data lives in ./.pgdata (gitignored). Port/user/password match DATABASE_URL in .env.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync, openSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, '.pgdata');
const PID_FILE = path.join(ROOT, '.pgdata.pid');
const LOG_FILE = path.join(ROOT, '.pgdata.log');
const PORT = Number(process.env.DB_PORT ?? 5433);
const USER = 'autoapply';
const PASSWORD = 'autoapply';
const DB_NAME = 'autoapply';

function isPortOpen(port: number): Promise<boolean> {
    return new Promise(resolve => {
        const socket = net.connect({ port, host: '127.0.0.1' });
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => resolve(false));
        socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
    });
}

/**
 * If a previous run was killed hard (closed terminal, crash), its postgres.exe children
 * can outlive it and keep the data directory locked. Nothing else uses this data dir,
 * so any postgres process started from this project's node_modules is a leftover.
 */
function killOrphanedPostgres(): void {
    if (process.platform !== 'win32') return;
    const marker = path.join(ROOT, 'node_modules', '@embedded-postgres').replace(/'/g, "''");
    spawnSync('powershell.exe', [
        '-NoProfile', '-Command',
        `Get-CimInstance Win32_Process -Filter "Name='postgres.exe'" | ` +
        `Where-Object { $_.CommandLine -and $_.CommandLine.Replace('/', '\\').Contains('${marker}') } | ` +
        `ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
    ], { stdio: 'ignore', windowsHide: true });
    const lock = path.join(DATA_DIR, 'postmaster.pid');
    if (existsSync(lock)) unlinkSync(lock);
}

/** The library's own stop() is a hard kill on Windows. Ask Postgres to close its files first. */
function stopCleanly(pg: EmbeddedPostgres): void {
    const pgCtl = path.join(ROOT, 'node_modules', '@embedded-postgres', 'windows-x64', 'native', 'bin', 'pg_ctl.exe');
    if (process.platform !== 'win32' || !existsSync(pgCtl)) return;
    const hardStop = pg.stop.bind(pg);
    let stopped = false;
    pg.stop = async () => {
        if (stopped) return;
        stopped = true;
        const r = spawnSync(pgCtl, ['stop', '-D', DATA_DIR, '-m', 'fast', '-w', '-t', '8'], { stdio: 'ignore', windowsHide: true });
        if (r.status !== 0) await hardStop();
    };
}

export async function serve(): Promise<EmbeddedPostgres> {
    if (await isPortOpen(PORT)) throw new Error(`Port ${PORT} is already in use -- Postgres is probably already running.`);
    killOrphanedPostgres();
    const pg = new EmbeddedPostgres({
        databaseDir: DATA_DIR,
        user: USER,
        password: PASSWORD,
        port: PORT,
        persistent: true,
        // Windows would otherwise default the cluster to WIN1252, which can't store
        // job descriptions with non-Latin characters.
        initdbFlags: ['--encoding=UTF8', '--locale=C'],
        onLog: (m: unknown) => { if (process.env.PG_DEBUG) console.log('[pg]', m); },
        onError: (m: unknown) => console.error('[pg error]', m),
    });
    const fresh = !existsSync(path.join(DATA_DIR, 'PG_VERSION'));
    if (fresh) await pg.initialise();
    await pg.start();
    stopCleanly(pg);
    if (fresh) await pg.createDatabase(DB_NAME);
    writeFileSync(PID_FILE, String(process.pid));
    console.log(`Postgres ready on 127.0.0.1:${PORT} (data: ${DATA_DIR})`);

    const shutdown = async () => {
        try { await pg.stop(); } finally {
            if (existsSync(PID_FILE)) unlinkSync(PID_FILE);
            process.exit(0);
        }
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return pg;
}

export async function ensureDbRunning(): Promise<void> {
    if (await isPortOpen(PORT)) return;
    const out = openSync(LOG_FILE, 'a');
    const child = spawn(process.execPath, [require.resolve('tsx/cli'), __filename, 'serve'], {
        cwd: ROOT,
        detached: true,
        stdio: ['ignore', out, out],
        windowsHide: true,
    });
    child.unref();
    for (let i = 0; i < 120; i++) {
        await new Promise(r => setTimeout(r, 500));
        if (await isPortOpen(PORT)) {
            // The port opens slightly before the database exists on a first run.
            await new Promise(r => setTimeout(r, 1500));
            return;
        }
    }
    throw new Error(`Postgres did not start within 60s -- see ${LOG_FILE}`);
}

async function stop(): Promise<void> {
    if (!existsSync(PID_FILE)) { console.log('Not running (no pid file).'); return; }
    const pid = Number(readFileSync(PID_FILE, 'utf8'));
    try { process.kill(pid, 'SIGTERM'); console.log(`Stopped Postgres (pid ${pid}).`); }
    catch { console.log('Process already gone.'); unlinkSync(PID_FILE); }
}

if (require.main === module) {
    const cmd = process.argv[2] ?? 'start';
    const run = cmd === 'serve'
        ? async () => { await serve(); setInterval(() => {}, 1 << 30); } // keep alive
        : cmd === 'stop' ? stop : async () => {
        await ensureDbRunning();
        console.log(`Postgres is running on 127.0.0.1:${PORT}.`);
    };
    run().catch(err => { console.error(err); process.exit(1); });
}
