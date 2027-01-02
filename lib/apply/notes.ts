/**
 * Marks up the application page for you: an outline on each field to check and a small
 * panel listing them. It lives only in your browser tab and isn't part of the form.
 */
import type { Frame, Page } from 'playwright-core';

export interface PageNote { aa: string; optionIds?: string[]; label: string; kind: 'check' | 'ai'; text: string }

export async function showNotes(s: Page | Frame, state: { filled: number; notes: PageNote[]; drafting: number; panel?: boolean }): Promise<void> {
    await s.evaluate(renderNotes, state).catch(() => {});
}

/** Must be self-contained: Playwright serializes it into the page. */
function renderNotes(state: { filled: number; notes: PageNote[]; drafting: number; panel?: boolean }) {
    const COLORS = { check: '#f59e0b', ai: '#38bdf8' };
    document.getElementById('autoapply-notes')?.remove();
    const host = document.createElement('div');
    host.id = 'autoapply-notes';
    host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647';
    const root = host.attachShadow({ mode: 'open' });
    const panel = document.createElement('div');
    panel.style.cssText = 'width:300px;max-height:60vh;overflow:auto;background:#18181b;color:#f4f4f5;font:13px/1.45 system-ui,sans-serif;border-radius:12px;padding:12px 14px;box-shadow:0 12px 40px rgba(0,0,0,.45)';
    const line = (text: string, css: string, parent: HTMLElement = panel) => {
        const d = document.createElement('div');
        d.textContent = text; d.style.cssText = css; parent.appendChild(d);
        return d;
    };
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Close');
    close.style.cssText = 'float:right;background:none;border:0;color:#a1a1aa;font-size:18px;line-height:1;cursor:pointer';
    close.onclick = () => host.remove();
    panel.appendChild(close);
    line(`AutoApply filled ${state.filled} answer${state.filled === 1 ? '' : 's'}`, 'font-weight:600');
    line(state.drafting ? 'Still drafting the longer answers…' : 'Look it over, then press Submit yourself.', 'color:#a1a1aa;margin-bottom:6px');

    for (const n of state.notes) {
        const el = [n.aa, ...(n.optionIds ?? [])].map(id => document.querySelector<HTMLElement>(`[data-aa="${id}"]`)).find(Boolean);
        const box = el?.closest<HTMLElement>('[class*="select__control"], fieldset') ?? el;
        if (box) { box.style.outline = `2px solid ${COLORS[n.kind]}`; box.style.outlineOffset = '3px'; }
        const item = document.createElement('button');
        item.type = 'button';
        item.style.cssText = `display:block;width:100%;text-align:left;background:none;color:inherit;font:inherit;border:0;border-left:3px solid ${COLORS[n.kind]};padding:3px 8px;margin-top:8px;cursor:pointer`;
        line(n.label.slice(0, 90), 'font-weight:500', item);
        line(n.text, 'color:#a1a1aa;font-size:12px', item);
        item.onclick = () => { (box ?? el)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.focus({ preventScroll: true }); };
        panel.appendChild(item);
    }
    if (state.panel === false) return;
    root.appendChild(panel);
    document.body.appendChild(host);
}
