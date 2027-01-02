/**
 * Starts the form filler (scripts/apply.ts) as its own process, unless one is already
 * running. Only called when you open a job.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const ARTIFACT_DIR = path.join(process.cwd(), '.apply-artifacts');
export const LOCK_FILE = path.join(ARTIFACT_DIR, 'applier.lock');
export const APPLIER_LOG = path.join(ARTIFACT_DIR, 'applier.log');

function pidAlive(pid: number): boolean {
    try { process.kill(pid, 0); return true; } catch { return false; }
}

export function applierRunning(): { running: boolean; pid?: number } {
    if (!existsSync(LOCK_FILE)) return { running: false };
    const pid = Number(readFileSync(LOCK_FILE, 'utf8').split('\n')[0]);
    return pid && pidAlive(pid) ? { running: true, pid } : { running: false };
}

/** The child takes a moment to write its lock; don't start a second one meanwhile. */
let startedAt = 0;

export function startApplier(): { started: boolean; pid?: number } {
    const state = applierRunning();
    if (state.running || Date.now() - startedAt < 10_000) return { started: false, pid: state.pid };
    startedAt = Date.now();
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    const out = openSync(APPLIER_LOG, 'a');
    const tsxCli = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const child = spawn(process.execPath, [tsxCli, path.join(process.cwd(), 'scripts', 'apply.ts')], {
        cwd: process.cwd(),
        detached: true,
        stdio: ['ignore', out, out],
        windowsHide: true,
    });
    child.unref();
    return { started: true, pid: child.pid };
}
