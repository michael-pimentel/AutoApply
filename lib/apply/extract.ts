/**
 * In-page form reader. Runs inside the application page (page.evaluate) and returns
 * every visible question on the form with its label, kind, options and required flag.
 * Each control is tagged with a data-aa attribute so the filler can find it again.
 *
 * Works on Greenhouse, Lever and Ashby markup without per-site selectors: the label
 * comes from aria-labelledby, <label for>, a wrapping <label>, aria-label, or the
 * nearest label-like element in an ancestor.
 */

export type FieldKind =
    | 'text' | 'textarea' | 'select' | 'combobox' | 'radio' | 'checkbox' | 'checkboxGroup' | 'file' | 'yesno';

export interface FormField {
    aa: string;
    kind: FieldKind;
    label: string;
    required: boolean;
    inputType?: string;
    name?: string;
    id?: string;
    options?: string[];
    /** For radio/checkboxGroup/yesno: the data-aa id of each option, same order as options. */
    optionIds?: string[];
    maxLength?: number;
    value?: string;
    /** Set by the filler: the exact option text it chose in a dropdown. */
    picked?: string;
}

/** Must be self-contained: Playwright serializes it into the page. */
export function extractFormFields(): FormField[] {
    // Re-reads start fresh: tags from an earlier pass would otherwise hide every field.
    document.querySelectorAll('[data-aa]').forEach(e => e.removeAttribute('data-aa'));
    let counter = 0;
    const nextId = () => `f${++counter}-${Math.random().toString(36).slice(2, 6)}`;
    const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
    const visible = (el: Element) => {
        const h = el as HTMLElement;
        const st = getComputedStyle(h);
        if (st.display === 'none' || st.visibility === 'hidden') return false;
        const r = h.getBoundingClientRect();
        return r.width > 0 || r.height > 0;
    };
    // File inputs and custom radios are often visually hidden behind a styled button.
    const nearlyVisible = (el: Element) => visible(el) || (el.parentElement ? visible(el.parentElement) : false);
    /** Visible text only -- labels often carry hidden helper/error text. */
    const textOf = (el: Element | null) => {
        if (!el) return '';
        const parts: string[] = [];
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const parent = n.parentElement;
            if (!parent || parent.closest('input, select, textarea, button, [role="listbox"], [aria-hidden="true"], script, style')) continue;
            if (!visible(parent)) continue;
            parts.push(n.textContent ?? '');
        }
        return clean(parts.join(' '));
    };

    function labelOf(el: HTMLElement): string {
        const by = el.getAttribute('aria-labelledby');
        if (by) {
            const t = clean(by.split(/\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' '));
            if (t) return t;
        }
        if (el.id) {
            const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
            const t = textOf(l);
            if (t) return t;
        }
        const wrap = el.closest('label');
        if (wrap) { const t = textOf(wrap); if (t) return t; }
        const aria = el.getAttribute('aria-label');
        if (aria) return clean(aria);
        let c: HTMLElement | null = el.parentElement;
        for (let i = 0; i < 6 && c; i++, c = c.parentElement) {
            const lab = c.querySelector('label, legend, .application-label, [class*="question-title"], [class*="Label"], [class*="label"]');
            if (lab && !lab.contains(el)) { const t = textOf(lab); if (t) return t; }
        }
        return clean(el.getAttribute('placeholder') || el.getAttribute('name') || '');
    }

    function requiredOf(el: HTMLElement, label: string): boolean {
        if ((el as HTMLInputElement).required || el.getAttribute('aria-required') === 'true') return true;
        if (/[*✱]\s*\)?\s*$|\(required\)/i.test(label)) return true;
        // Lever/Ashby mark required on the question's own label element, not the input.
        const box = el.closest('.application-question, [class*="field-entry"], [class*="FieldEntry"], fieldset');
        return !!box?.querySelector('label .required, legend .required, .application-label .required, label[class*="required" i], label [class*="required" i], legend [class*="required" i]');
    }

    /** Container that holds a whole question: the group's legend/label lives here. */
    function questionBox(el: HTMLElement): HTMLElement | null {
        return el.closest('fieldset, .application-question, [class*="field-entry"], [class*="FieldEntry"], .field, [class*="question"], [role="group"], [role="radiogroup"]');
    }

    function groupLabel(first: HTMLElement): string {
        const box = questionBox(first);
        if (box) {
            const legend = box.querySelector('legend, .application-label, [class*="question-title"], [class*="Label"]:not(label[for]), label:not([for])');
            const t = textOf(legend);
            if (t) return t;
            const label = box.querySelector('label');
            if (label && !label.contains(first)) { const t2 = textOf(label); if (t2) return t2; }
        }
        const by = (first.closest('[role="radiogroup"], [role="group"]') as HTMLElement | null)?.getAttribute('aria-labelledby');
        if (by) return clean(document.getElementById(by)?.textContent);
        return labelOf(first);
    }

    function optionLabel(input: HTMLInputElement): string {
        if (input.id) {
            const l = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
            if (l) return textOf(l);
        }
        const wrap = input.closest('label');
        if (wrap) return textOf(wrap);
        const aria = input.getAttribute('aria-label');
        if (aria) return clean(aria);
        return clean(input.nextElementSibling?.textContent) || (input.value === 'on' ? '' : clean(input.value));
    }

    const fields: FormField[] = [];
    const seenGroups = new Set<string>();
    const root = document.querySelector('form#application-form, form#application_form, form.application-form, #application-form, form[action*="apply"], form') ?? document.body;
    const scope: ParentNode = root.querySelectorAll('input, textarea, select').length >= 3 ? root : document;

    for (const el of Array.from(scope.querySelectorAll<HTMLElement>('input, textarea, select, [role="combobox"]'))) {
        if (el.dataset.aa) continue;
        const tag = el.tagName.toLowerCase();
        const type = (el.getAttribute('type') ?? '').toLowerCase();
        if (tag === 'input' && ['hidden', 'submit', 'button', 'image', 'reset', 'search'].includes(type)) continue;
        if (el.closest('[aria-hidden="true"]') && type !== 'file') continue;
        if (type === 'file' ? !nearlyVisible(el) && !el.closest('form') : !nearlyVisible(el)) continue;
        if ((el as HTMLInputElement).disabled) continue;

        if (type === 'radio' || type === 'checkbox') {
            const input = el as HTMLInputElement;
            let groupKey = input.name ? `${type}:${input.name}` : '';
            let siblings = groupKey
                ? Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="${type}"][name="${CSS.escape(input.name)}"]`))
                : [input];
            if (siblings.length === 1) {
                // Ashby gives each checkbox/radio its own name; the question box ties them together.
                const box = questionBox(input);
                const inBox = box ? Array.from(box.querySelectorAll<HTMLInputElement>(`input[type="${type}"]`)) : [];
                if (inBox.length > 1) {
                    siblings = inBox;
                    groupKey = `${type}:box:${inBox.map(i => i.name || i.id).join(',')}`;
                }
            }
            if (type === 'checkbox' && siblings.length === 1) {
                const aa = nextId();
                input.dataset.aa = aa;
                const label = optionLabel(input) || labelOf(input);
                fields.push({ aa, kind: 'checkbox', label, required: requiredOf(input, label), name: input.name, id: input.id });
                continue;
            }
            if (groupKey && seenGroups.has(groupKey)) continue;
            seenGroups.add(groupKey);
            const groupAa = nextId();
            const optionIds: string[] = [];
            const options: string[] = [];
            for (const s of siblings) {
                const id = nextId();
                s.dataset.aa = id;
                optionIds.push(id);
                options.push(optionLabel(s));
            }
            const label = groupLabel(input);
            fields.push({
                aa: groupAa, kind: type === 'radio' ? 'radio' : 'checkboxGroup', label,
                required: siblings.some(s => s.required) || requiredOf(input, label),
                name: input.name, options, optionIds,
            });
            continue;
        }

        const aa = nextId();
        el.dataset.aa = aa;
        const label = labelOf(el);
        const isCombo = el.getAttribute('role') === 'combobox' || el.getAttribute('aria-autocomplete') === 'list' || !!el.closest('[class*="select__control"]');
        let kind: FieldKind;
        if (type === 'file') kind = 'file';
        else if (tag === 'select') kind = 'select';
        else if (tag === 'textarea') kind = 'textarea';
        else if (isCombo) kind = 'combobox';
        else kind = 'text';
        const field: FormField = {
            aa, kind, label, required: requiredOf(el, label), inputType: type || tag,
            name: el.getAttribute('name') ?? undefined, id: el.id || undefined,
        };
        if (tag === 'select') {
            field.options = Array.from((el as HTMLSelectElement).options).map(o => clean(o.textContent)).filter(o => o && !/^(select|choose|--|please select)/i.test(o));
        }
        const ml = (el as HTMLInputElement).maxLength;
        if (ml && ml > 0 && ml < 100000) field.maxLength = ml;
        const v = (el as HTMLInputElement).value;
        if (v && kind !== 'file') field.value = v;
        fields.push(field);
    }

    // Ashby-style Yes/No button pairs (no underlying radio inputs).
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('button'))) {
        if (btn.dataset.aa || clean(btn.textContent) !== 'Yes' || !visible(btn)) continue;
        const parent = btn.parentElement;
        if (!parent) continue;
        const buttons = Array.from(parent.querySelectorAll<HTMLButtonElement>(':scope > button'));
        const texts = buttons.map(b => clean(b.textContent));
        if (buttons.length !== 2 || !texts.includes('No')) continue;
        const groupAa = nextId();
        const optionIds = buttons.map(b => { const id = nextId(); b.dataset.aa = id; return id; });
        const label = groupLabel(btn);
        fields.push({ aa: groupAa, kind: 'yesno', label, required: requiredOf(btn, label), options: texts, optionIds });
    }

    return fields;
}
