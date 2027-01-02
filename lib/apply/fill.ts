/**
 * Puts resolved answers into the page with Playwright. Handles plain inputs, native
 * selects, radio/checkbox groups, Ashby yes/no buttons, file uploads, and the React
 * comboboxes Greenhouse and Ashby use for dropdowns and location autocomplete.
 */
import type { Locator, Page, Frame } from 'playwright-core';
import type { FormField } from './extract';
import { matchOption, type Resolved } from './answers';

type Surface = Page | Frame;

const by = (s: Surface, aa: string): Locator => s.locator(`[data-aa="${aa}"]`).first();

async function humanPause(min = 120, max = 380) {
    await new Promise(r => setTimeout(r, min + Math.random() * (max - min)));
}

/**
 * The options of THIS combobox's open menu. Pages keep other listboxes in the DOM
 * (Greenhouse's phone-country list), so scope by aria-controls when present and only
 * count visible options.
 */
async function menuOptions(s: Surface, input: Locator): Promise<Locator> {
    const ctl = (await input.getAttribute('aria-controls').catch(() => null)) || (await input.getAttribute('aria-owns').catch(() => null));
    if (ctl) {
        const scoped = s.locator(`[id="${ctl}"] [role="option"]:visible, [id="${ctl}"] [class*="option"]:visible`);
        if (await scoped.count().catch(() => 0)) return scoped;
    }
    return s.locator('[role="option"]:visible, [class*="select__option"]:visible, [id^="react-select"][id*="-option"]:visible, .dropdown-location:visible, .dropdown-results > div:visible');
}

/** A click that still works when a pop-up or cookie bar lies over the form. */
async function tap(el: Locator, timeout = 1200): Promise<boolean> {
    if (await el.click({ timeout }).then(() => true).catch(() => false)) return true;
    return el.evaluate(e => { (e as HTMLElement).focus(); (e as HTMLElement).click(); }, undefined, { timeout: 1000 }).then(() => true).catch(() => false);
}

/** Opens a dropdown. When something lies over its box (the current value, say), the keyboard does it. */
async function openMenu(page: Page, input: Locator): Promise<void> {
    if (await input.click({ timeout: 1200 }).then(() => true).catch(() => false)) return;
    await input.focus({ timeout: 1000 }).catch(() => {});
    await page.keyboard.press('ArrowDown').catch(() => {});
}

/** Opens a combobox, reads its options, picks the best match for value. */
async function fillCombobox(s: Surface, page: Page, f: FormField, value: string): Promise<boolean> {
    const input = by(s, f.aa);
    await input.scrollIntoViewIfNeeded().catch(() => {});
    await openMenu(page, input);
    const isLocation = /location|city/i.test(f.label);
    const isSchool = /school|university|college|institution/i.test(f.label);
    // Location autocompletes search as you type; short queries match best.
    const query = isLocation ? value.split(',')[0] : value;
    await input.fill('').catch(() => {});
    await input.pressSequentially(query.slice(0, 60), { delay: 25 }).catch(() => {});
    try { await s.locator('[role="option"]:visible, [class*="select__option"]:visible, [id^="react-select"][id*="-option"]:visible, .dropdown-location:visible').first().waitFor({ state: 'visible', timeout: isLocation ? 6000 : 3000 }); } catch { /* none */ }
    let options = await menuOptions(s, input);
    const read = async () => {
        options = await menuOptions(s, input);
        return (await options.allInnerTexts().catch(() => [])).map(t => t.replace(/\s+/g, ' ').trim());
    };
    const choose = async (texts: string[], pick: string) => {
        const ok = await tap(options.nth(texts.indexOf(pick)), 2500);
        if (ok) f.picked = pick;
        await humanPause();
        return ok;
    };
    const texts = await read();
    if (texts.length && !(texts.length === 1 && /no options|no results/i.test(texts[0]))) {
        let pick = matchOption(value, texts);
        if (!pick && isLocation) pick = texts.find(t => /california|\bca\b/i.test(t)) ?? null;
        if (pick) return choose(texts, pick);
    }
    // School lists search literally and punctuate differently ("University of California - Santa
    // Cruz"), so search by campus, then require the whole name to match.
    if (isSchool && value.includes(',')) {
        await input.fill('').catch(() => {});
        await input.pressSequentially(value.split(',').pop()!.trim(), { delay: 25 }).catch(() => {});
        await page.waitForTimeout(1800);
        const found = await read();
        const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const school = found.find(t => plain(t) === plain(value));
        if (school) return choose(found, school);
    }
    // Typed text filtered everything out: open the full list and match against it.
    await input.fill('').catch(() => {});
    await page.keyboard.press('ArrowDown').catch(() => {});
    await page.waitForTimeout(500);
    const all = await read();
    if (all.length && !(all.length === 1 && /no options|no results/i.test(all[0]))) {
        const pick2 = matchOption(value, all);
        if (pick2) return choose(all, pick2);
        await page.keyboard.press('Escape').catch(() => {});
        return false; // a real dropdown, and none of its options fit
    }
    if (isSchool && all.length) return false;
    // No list at all: a free-text field with autocomplete. Keep what we typed.
    await input.fill(value).catch(() => {});
    await page.keyboard.press('Tab').catch(() => {});
    return true;
}

/** What a button-style dropdown offers. Only opened long enough to read it. */
export async function readButtonOptions(s: Surface, page: Page, f: FormField): Promise<string[]> {
    const button = by(s, f.aa);
    if (!await tap(button)) return [];
    await s.locator('[role="option"]:visible').first().waitFor({ state: 'visible', timeout: 1800 }).catch(() => {});
    const texts = await (await menuOptions(s, button)).allInnerTexts().catch(() => []);
    await page.keyboard.press('Escape').catch(() => {});
    return texts.map(t => t.replace(/\s+/g, ' ').trim()).filter(t => t && !/^(select one|please select|choose)/i.test(t));
}

/** A dropdown that is really a button (Workday). Opens it and picks, or closes it again. */
async function fillButtonList(s: Surface, page: Page, f: FormField, value: string): Promise<boolean> {
    const button = by(s, f.aa);
    await button.scrollIntoViewIfNeeded().catch(() => {});
    if (!await tap(button)) return false;
    await s.locator('[role="option"]:visible').first().waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
    const options = await menuOptions(s, button);
    const texts = (await options.allInnerTexts().catch(() => [])).map(t => t.replace(/\s+/g, ' ').trim());
    const pick = matchOption(value, texts);
    const ok = !!pick && await tap(options.nth(texts.indexOf(pick)), 2500);
    if (ok) f.picked = pick!; else await page.keyboard.press('Escape').catch(() => {});
    await humanPause();
    return ok;
}

async function clickOption(s: Surface, f: FormField, value: string): Promise<boolean> {
    if (!f.options || !f.optionIds) return false;
    const picks = f.kind === 'checkboxGroup' ? value.split(' | ') : [value];
    let ok = false;
    for (const pick of picks) {
        const i = f.options.indexOf(pick);
        if (i < 0) continue;
        const el = by(s, f.optionIds[i]);
        if (f.kind === 'yesno') {
            await el.click({ timeout: 4000 }).catch(() => {});
        } else {
            // Custom-styled radios hide the input; check() with force, then fall back to its label.
            const done = await el.check({ force: true, timeout: 4000 }).then(() => true).catch(() => false);
            if (!done) {
                const id = await el.getAttribute('id');
                if (id) await s.locator(`label[for="${id}"]`).first().click({ timeout: 3000 }).catch(() => {});
            }
        }
        ok = true;
        await humanPause(60, 160);
    }
    return ok;
}

export async function fillField(s: Surface, page: Page, f: FormField, r: Resolved, resumePath: string): Promise<boolean> {
    try {
        if (r.file === 'resume') {
            await by(s, f.aa).setInputFiles(resumePath, { timeout: 8000 });
            // Greenhouse/Ashby parse the resume and may overwrite fields; give it a moment.
            await page.waitForTimeout(2500);
            return true;
        }
        if (r.check) {
            await by(s, f.aa).check({ force: true, timeout: 4000 });
            return true;
        }
        if (r.value == null) return false;
        switch (f.kind) {
            case 'text':
                // Location boxes are autocompletes even when they don't say so (Lever).
                if (/location|^city/i.test(f.label) && !/zip|postal/i.test(f.label)) return fillCombobox(s, page, f, r.value);
            // falls through
            case 'textarea': {
                const el = by(s, f.aa);
                await el.scrollIntoViewIfNeeded().catch(() => {});
                await el.fill(r.value, { timeout: 5000 });
                return true;
            }
            case 'select': {
                await by(s, f.aa).selectOption({ label: r.value }, { timeout: 5000 });
                return true;
            }
            case 'combobox':
                if (f.inputType === 'button') return await fillButtonList(s, page, f, r.value);
                return fillCombobox(s, page, f, r.value);
            case 'radio':
            case 'checkboxGroup':
            case 'yesno':
                return clickOption(s, f, r.value);
            default:
                return false;
        }
    } catch {
        return false;
    }
}

/** Reads a combobox's options without choosing one (needed before answering it). */
export async function readComboboxOptions(s: Surface, page: Page, f: FormField): Promise<string[]> {
    const input = by(s, f.aa);
    await input.scrollIntoViewIfNeeded().catch(() => {});
    await openMenu(page, input);
    try { await s.locator('[role="option"]:visible, [class*="select__option"]:visible, [id^="react-select"][id*="-option"]:visible').first().waitFor({ state: 'visible', timeout: 1500 }); } catch { /* none */ }
    const options = await menuOptions(s, input);
    const texts = (await options.allInnerTexts().catch(() => [])).map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
    await page.keyboard.press('Escape').catch(() => {});
    return texts.slice(0, 200);
}
