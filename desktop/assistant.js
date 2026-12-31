// The application assistant. It finds the form fields on the page in the active
// tab (iframes included, e.g. a Greenhouse form embedded on a company site),
// fills the standard ones from the AutoApply profile, asks /api/ext/answer for
// everything else, and fills the page only after the user has reviewed it.
// It never clicks Submit.

// ---------------------------------------------------------------------------
// Server API (the AutoApply web app's /api/ext endpoints, API-token auth)
// ---------------------------------------------------------------------------

async function api(cfg, path, init = {}) {
  if (!cfg.token) throw new Error('Add your AutoApply API token in the Assistant settings first.');
  let res;
  try {
    res = await fetch(cfg.serverUrl + path, {
      ...init,
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
  } catch {
    throw new Error(`Can't reach AutoApply at ${cfg.serverUrl}. Is it running (npm run dev)?`);
  }
  if (res.status === 401) throw new Error('AutoApply rejected the API token. Create a new one on the Settings page.');
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `AutoApply returned ${res.status}`);
  }
  return res;
}

async function connect(cfg) {
  const res = await api(cfg, '/api/ext/me');
  return res.json(); // { email }
}

async function loadProfile(cfg) {
  return (await api(cfg, '/api/ext/profile')).json();
}

async function loadResume(cfg) {
  const res = await api(cfg, '/api/ext/resume');
  const disp = res.headers.get('content-disposition') || '';
  const filename = (disp.match(/filename="([^"]+)"/) || [])[1] || 'resume.pdf';
  const base64 = Buffer.from(await res.arrayBuffer()).toString('base64');
  return { filename, base64 };
}

// ---------------------------------------------------------------------------
// In-page scripts (serialized and run inside each frame)
// ---------------------------------------------------------------------------

/* eslint-disable no-undef */
function pageDetect() {
  const prefix = (window.__aaPrefix = window.__aaPrefix || Math.random().toString(36).slice(2, 8));
  let n = 0;
  const clean = (s) => (s || '').replace(/✱/g, '*').replace(/\s+/g, ' ').replace(/\s*\*\s*$/, ' *').trim();
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const textOf = (el) => {
    if (!el) return '';
    if (!el.querySelector('select, input, textarea')) return clean(el.innerText || el.textContent);
    const copy = el.cloneNode(true); // drop the controls (and their option text) from a wrapping label
    copy.querySelectorAll('select, input, textarea, [role="listbox"]').forEach((c) => c.remove());
    return clean(copy.textContent);
  };

  function labelFor(el) {
    if (el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l && textOf(l)) return textOf(l);
    }
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb.split(/\s+/).map((i) => document.getElementById(i)).filter(Boolean).map(textOf).join(' ');
      if (clean(t)) return clean(t);
    }
    const al = el.getAttribute('aria-label');
    if (al) return clean(al);
    const wrap = el.closest('label');
    if (wrap) {
      // Lever wraps the whole question in a <label>; its title sits in a "label" element inside
      const inner = [...wrap.querySelectorAll('[class*="label"], [class*="title"]')].find((c) => !c.contains(el) && textOf(c));
      if (inner) return textOf(inner);
      if (textOf(wrap)) return textOf(wrap);
    }
    let p = el.parentElement;
    for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
      const cand = [...p.querySelectorAll('label, legend, [class*="label"], [class*="question"]')]
        .find((c) => !c.contains(el) && !c.querySelector('input, textarea, select') && textOf(c));
      if (cand) return textOf(cand);
    }
    return clean(el.getAttribute('placeholder') || el.name || '');
  }

  function groupLabel(inputs) {
    const fs = inputs[0].closest('fieldset');
    if (fs) {
      const lg = fs.querySelector('legend');
      if (lg && textOf(lg)) return textOf(lg);
    }
    let start = inputs[0].parentElement;
    while (start && !inputs.every((i) => start.contains(i))) start = start.parentElement;
    const optionLabels = inputs.map((inp) => inp.closest('label')).filter(Boolean);
    const ok = (x) => !x.querySelector('input, select, textarea') && !inputs.some((inp) => x.contains(inp))
      && !optionLabels.some((l) => l.contains(x)) && textOf(x).length > 2;
    // Pass 1: real label-ish elements, walking up. Pass 2: any text.
    for (const sel of ['legend, label, [class*="label"], [class*="question"], h3, h4', 'p, span, div']) {
      let c = start;
      for (let i = 0; i < 4 && c; i++, c = c.parentElement) {
        const cand = [...c.querySelectorAll(sel)].find(ok);
        if (cand) return textOf(cand);
      }
    }
    return clean(inputs[0].name);
  }

  function optionLabel(input) {
    if (input.id) {
      const l = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (l && textOf(l)) return textOf(l);
    }
    const wrap = input.closest('label');
    if (wrap && textOf(wrap)) return textOf(wrap);
    return clean(input.value);
  }

  const required = (el, label) => el.required || el.getAttribute('aria-required') === 'true' || /\*$/.test(label);
  const out = [];
  const seenGroups = new Set();
  const els = document.querySelectorAll('input, textarea, select');

  for (const el of els) {
    if (out.length >= 150) break;
    const tag = el.tagName.toLowerCase();
    const t = (el.getAttribute('type') || '').toLowerCase();
    if (tag === 'input' && ['hidden', 'submit', 'button', 'reset', 'image', 'search', 'password'].includes(t)) continue;
    if (el.disabled || el.readOnly) continue;
    // hidden copies used only for form validation (e.g. next to Greenhouse's searchable dropdowns)
    if (el.getAttribute('aria-hidden') === 'true') continue;
    if (t !== 'file' && el.tabIndex === -1 && parseFloat(getComputedStyle(el).opacity) < 0.1) continue;
    if (t !== 'file' && !visible(el)) continue;

    if (t === 'radio' || (t === 'checkbox' && el.name)) {
      const name = el.name;
      if (name && seenGroups.has(name)) continue;
      const group = name ? [...document.querySelectorAll(`input[name="${CSS.escape(name)}"]`)] : [el];
      if (t === 'checkbox' && group.length === 1) {
        // single checkbox (usually consent or "I agree"): handled below as type checkbox
      } else {
        seenGroups.add(name);
        const id = `${prefix}-${n++}`;
        const options = group.map((g) => {
          g.setAttribute('data-aa-group', id);
          const text = optionLabel(g);
          g.setAttribute('data-aa-label', text);
          return text;
        });
        const label = groupLabel(group);
        const checked = group.filter((g) => g.checked).map((g) => g.getAttribute('data-aa-label'));
        out.push({ aaId: id, type: t === 'radio' ? 'radio' : 'checkbox-group', label, options,
          required: group.some((g) => required(g, label)), currentValue: checked.join(', ') });
        continue;
      }
    }

    const id = `${prefix}-${n++}`;
    el.setAttribute('data-aa-id', id);
    const label = labelFor(el);
    let type = tag === 'textarea' ? 'textarea' : tag === 'select' ? 'select' : t || 'text';
    if (tag === 'input' && (el.getAttribute('role') === 'combobox' || el.getAttribute('aria-autocomplete') === 'list')) type = 'combobox';
    const field = { aaId: id, type, label, required: required(el, label), currentValue: type === 'file' ? '' : el.value || '' };
    if (type === 'file') field.hint = clean(`${el.id} ${el.name} ${el.getAttribute('aria-describedby') || ''}`);
    if (tag === 'select') field.options = [...el.options].filter((o) => o.value !== '').map((o) => clean(o.text));
    if (el.maxLength > 0 && el.maxLength < 100000) field.maxLength = el.maxLength;
    if (type === 'checkbox') field.currentValue = el.checked ? 'Yes' : '';
    if (label) out.push(field);
  }
  const comboLabels = new Set(out.filter((f) => f.type === 'combobox').map((f) => f.label));
  return out.filter((f) => f.type === 'combobox' || !['text', 'number'].includes(f.type) || !comboLabels.has(f.label));
}

async function pageFill(args) {
  const { id, type, value, resume } = args;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
  const best = (opts, v) => {
    const nv = norm(v);
    let b = null; let bs = 0;
    for (const o of opts) {
      const no = norm(o.text);
      if (!no) continue;
      const s = no === nv ? 3 : (no.startsWith(nv) || nv.startsWith(no)) ? 2 : (no.includes(nv) || nv.includes(no)) ? 1 : 0;
      if (s > bs) { bs = s; b = o; }
    }
    return b;
  };
  const setVal = (el, v) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); // works with React-controlled inputs
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  if (type === 'radio' || type === 'checkbox-group') {
    const inputs = [...document.querySelectorAll(`[data-aa-group="${id}"]`)];
    if (!inputs.length) return { ok: false, error: 'Field not found. Scan the page again.' };
    const opts = inputs.map((el) => ({ el, text: el.getAttribute('data-aa-label') }));
    inputs[0].scrollIntoView({ block: 'center' });
    if (type === 'radio') {
      const o = best(opts, value);
      if (!o) return { ok: false, error: `No option matches "${value}"` };
      if (!o.el.checked) o.el.click();
      return { ok: true };
    }
    const wanted = value.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    let hits = 0;
    for (const o of opts) {
      const want = wanted.some((w) => best([o], w));
      if (want !== o.el.checked) o.el.click();
      if (want) hits++;
    }
    return hits ? { ok: true } : { ok: false, error: 'No options matched' };
  }

  const el = document.querySelector(`[data-aa-id="${id}"]`);
  if (!el) return { ok: false, error: 'Field not found. Scan the page again.' };
  el.scrollIntoView({ block: 'center' });

  if (type === 'file') {
    const bytes = Uint8Array.from(atob(resume.base64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], resume.filename, { type: 'application/pdf' }));
    el.files = dt.files;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return el.files.length === 1 ? { ok: true } : { ok: false, error: 'The page refused the file' };
  }
  if (type === 'select') {
    const o = best([...el.options].filter((x) => x.value !== '').map((x) => ({ el: x, text: x.text })), value);
    if (!o) return { ok: false, error: `No option matches "${value}"` };
    setVal(el, o.el.value);
    return { ok: true };
  }
  if (type === 'checkbox') {
    const want = /^(yes|true|checked|agree|i agree)$/i.test(value.trim());
    if (el.checked !== want) el.click();
    return { ok: true };
  }
  const pickOption = () => {
    const listId = el.getAttribute('aria-controls');
    const scope = (listId && document.getElementById(listId)) || document;
    const optEls = [...scope.querySelectorAll('[role="option"], [class*="option"]')].filter((o) => o.offsetParent);
    return best(optEls.map((e) => ({ el: e, text: e.innerText })), value);
  };
  if (type === 'combobox' && args.phase === 'focus') {
    // Step 1 of real typing: the main process types the text with insertText after this.
    el.focus();
    if (el.value) { el.select(); document.execCommand('delete'); }
    return { ok: document.activeElement === el };
  }
  if (type === 'combobox' && args.phase === 'pick') {
    const o = pickOption();
    if (!o) return { ok: false };
    o.el.click();
    await sleep(150);
    return { ok: true };
  }
  if (type === 'combobox') {
    // Fallback: set the value from script, then pick the best option.
    el.focus();
    const words = value.split(/\s+/);
    for (const attempt of [value, words.slice(0, 2).join(' '), words[0]]) {
      setVal(el, attempt);
      await sleep(400);
      const listId = el.getAttribute('aria-controls');
      const scope = (listId && document.getElementById(listId)) || el.closest('[class*="container"]') || document;
      const optEls = [...scope.querySelectorAll('[role="option"], [class*="option"]')].filter((o) => o.offsetParent);
      const o = best(optEls.map((e) => ({ el: e, text: e.innerText })), value);
      if (o) { o.el.click(); await sleep(150); return { ok: true }; }
    }
    setVal(el, '');
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return { ok: false, error: `No dropdown option matches "${value}". Pick it by hand.` };
  }
  setVal(el, value);
  el.dispatchEvent(new Event('blur', { bubbles: true }));
  return { ok: true };
}
/* eslint-enable no-undef */

// ---------------------------------------------------------------------------
// Standard fields filled straight from the profile (no AI)
// ---------------------------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// [label pattern, profile value getter]. First match wins, so specific patterns come first.
const STANDARD = [
  [/preferred (first )?name|nickname/, (p) => p.preferredName || p.firstName],
  [/first name|given name|forename/, (p) => p.firstName],
  [/last name|surname|family name/, (p) => p.lastName],
  [/pronoun/, (p) => p.pronouns],
  [/e-?mail/, (p) => p.email],
  [/country code/, (p) => p.phoneCountryCode],
  [/phone|mobile|cell/, (p) => p.phone],
  [/linkedin/, (p) => p.linkedin],
  [/github/, (p) => p.github],
  [/twitter|x\.com/, (p) => p.twitterUrl],
  [/portfolio|personal (web)?site|^website|website url|blog/, (p) => p.portfolio || p.otherUrl],
  [/zip|postal/, (p) => p.postalCode],
  [/^city\b|\bcity\b(?! of)/, (p) => p.city],
  [/^state\b|province|state\/province/, (p) => p.state],
  [/^country\b|country of residence/, (p) => p.country],
  [/^(current )?location\b|where are you (currently )?(located|based)|current (city|address)/, (p) => p.location || [p.city, p.state].filter(Boolean).join(', ')],
  [/school|university|college|institution/, (p) => p.university],
  [/\bdegree\b(?!.*(computer|related|field))/, (p) => p.degree],
  [/major|field of study|discipline|area of study/, (p) => p.major],
  [/\bgpa\b|grade point/, (p) => p.gpa],
  [/graduation (year|date)|grad(uation)? year|year of graduation|expected graduation/, (p) => (p.graduationMonth && p.graduationYear ? `${monthName(p.graduationMonth)} ${p.graduationYear}` : p.graduationYear)],
  [/current (company|employer)|most recent (company|employer)/, (p) => p.currentCompany],
  // generic "Name" last, so "School name" / "Company name" match above first
  [/^(your |full |legal )?name\b|full name|legal name/, (p) => p.fullName],
  [/current (job )?title|current role|most recent title/, (p) => p.currentTitle],
  // education dates (Greenhouse's education section): "Start date month", "End date year"...
  [/^start (date )?month/, (p) => monthName(p.educationStartMonth)],
  [/^start (date )?year/, (p) => p.educationStartYear],
  [/^end (date )?month|graduation month/, (p) => monthName(p.graduationMonth)],
  [/^end (date )?year/, (p) => p.graduationYear],
  [/(earliest )?start date|available to start|availability date/, (p) => p.earliestStartDate],
  [/how did you (hear|find|learn)|referral source|where did you (hear|see)/, (p) => p.referralSource],
];

function monthName(m) {
  const i = Number(m);
  return Number.isInteger(i) && i >= 1 && i <= 12 ? MONTHS[i - 1] : m;
}

const norm = (s) => (s || '').toLowerCase().replace(/\s*\*\s*$/, '').replace(/\s+/g, ' ').trim();

function standardValue(label, profile) {
  const l = norm(label);
  // Long labels are real questions ("Why do you want to work at ... in our city?"), not fields.
  if (l.length > 70 || /\bwhy\b|\bdescribe\b|\btell us\b|\?$/.test(l) && !/\b(email|phone|name)\b/.test(l)) return null;
  for (const [re, get] of STANDARD) {
    if (re.test(l)) {
      const v = get(profile);
      return v ? String(v) : null;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Scan / draft / fill
// ---------------------------------------------------------------------------

const frameKey = (f) => `${f.processId}:${f.routingId}`;

function frames(wc) {
  try { return wc.mainFrame.framesInSubtree.filter((f) => !f.detached); } catch { return [wc.mainFrame]; }
}

async function scan(wc, cfg) {
  const profileRes = await loadProfile(cfg);
  const profile = profileRes.profile;
  const fields = [];
  for (const frame of frames(wc)) {
    let found = [];
    try {
      found = await frame.executeJavaScript(`(${pageDetect.toString()})()`);
    } catch { continue; } // frames that are still loading or blocked
    for (const f of found) fields.push({ ...f, frameKey: frameKey(frame), frameUrl: frame.url });
  }

  const fileInputs = fields.filter((f) => f.type === 'file');
  for (const f of fields) {
    f.key = `${f.frameKey}|${f.aaId}`;
    f.include = true;
    const l = norm(f.label);
    if (f.type === 'file') {
      const h = norm(`${f.label} ${f.hint || ''}`);
      if (/^(attach|upload|choose file|browse)\b/.test(l) && f.hint) f.label = /cover/.test(h) ? 'Cover letter' : /resume|cv/.test(h) ? 'Resume/CV' : f.label;
      if (/cover/.test(h)) {
        Object.assign(f, { kind: 'manual', value: '', note: 'Cover letter: attach one yourself if you want to.', include: false });
      } else if (/resume|\bcv\b|curriculum/.test(h) || fileInputs.length === 1) {
        Object.assign(f, profileRes.resume.available && profileRes.resume.isPdf
          ? { kind: 'resume', value: profileRes.resume.filename }
          : { kind: 'manual', value: '', note: 'Upload a PDF resume on the Resumes page and set it as base.', include: false });
      } else {
        Object.assign(f, { kind: 'manual', value: '', note: 'Attach this file yourself.', include: false });
      }
      continue;
    }
    if (f.currentValue && f.type !== 'checkbox') {
      Object.assign(f, { kind: 'filled', value: f.currentValue, include: false, note: 'Already filled on the page.' });
      continue;
    }
    const std = standardValue(f.label, profile);
    if (std) {
      Object.assign(f, { kind: 'profile', value: std });
      continue;
    }
    // Everything else goes to /api/ext/answer (stored EEO value, skip, answer bank, or an AI draft).
    Object.assign(f, { kind: 'question', value: '' });
  }
  return { fields, profileName: profile.fullName, url: wc.getURL() };
}

function fieldTypeFor(f) {
  if (f.type === 'textarea') return 'textarea';
  if (f.type === 'select' || (f.type === 'combobox' && f.options?.length)) return 'select';
  if (f.type === 'radio') return 'radio';
  if (f.type === 'checkbox' || f.type === 'checkbox-group') return 'checkbox';
  return 'text';
}

async function draft(field, jobUrl, cfg) {
  const body = {
    question: field.label.replace(/\s*\*$/, ''),
    fieldType: fieldTypeFor(field),
  };
  if (field.options?.length) body.options = field.options.slice(0, 100);
  if (field.maxLength) body.maxLength = field.maxLength;
  if (jobUrl && /^https?:\/\//.test(jobUrl)) body.jobUrl = jobUrl;
  const res = await (await api(cfg, '/api/ext/answer', { method: 'POST', body: JSON.stringify(body) })).json();
  // res.source: profile | skip | bank | llm
  if (res.source === 'skip') return { source: 'skip', value: '', note: res.reason === 'consent' ? 'Consent box: read it and answer yourself.' : 'Accommodation request: answer yourself.' };
  if (res.source === 'llm' && !res.answer) return { source: 'llm', value: '', note: res.reason === 'no-valid-option' ? 'None of the options fit your profile. Pick one yourself.' : 'Needs a fact that isn\'t in your profile. Answer yourself.' };
  return { source: res.source, value: res.answer };
}

// Searchable dropdowns (react-select on Greenhouse and similar) often ignore values
// set from script, so type real keystrokes into them, then click the best option.
async function typeIntoCombobox(wc, run, args) {
  const words = args.value.split(/\s+/);
  const attempts = [...new Set([args.value, words.slice(0, 2).join(' '), words[0]])];
  for (const text of attempts) {
    wc.focus();
    const focused = await run({ ...args, phase: 'focus' });
    if (!focused.ok) return false;
    wc.insertText(text);
    for (let i = 0; i < 6; i++) { // options may load from the network
      await new Promise((r) => setTimeout(r, 250));
      if ((await run({ ...args, phase: 'pick' })).ok) return true;
    }
  }
  await run({ ...args, phase: 'focus' }); // leave it empty rather than half-typed
  return false;
}

async function fill(wc, fields, cfg) {
  const byKey = new Map(frames(wc).map((f) => [frameKey(f), f]));
  let resume = null;
  const results = [];
  for (const f of fields) {
    if (!f.include || f.value == null || f.value === '') continue;
    const frame = byKey.get(f.frameKey);
    if (!frame) { results.push({ key: f.key, ok: false, error: 'The page reloaded. Scan again.' }); continue; }
    try {
      const args = { id: f.aaId, type: f.type, value: String(f.value) };
      if (f.type === 'file') {
        resume = resume || await loadResume(cfg);
        args.resume = resume;
      }
      const run = (a) => frame.executeJavaScript(`(${pageFill.toString()})(${JSON.stringify(a)})`, true);
      if (f.type === 'combobox' && await typeIntoCombobox(wc, run, args)) {
        results.push({ key: f.key, ok: true });
        continue;
      }
      const r = await run(args);
      results.push({ key: f.key, ...r });
    } catch (e) {
      results.push({ key: f.key, ok: false, error: e.message });
    }
  }
  return results;
}

async function saveAnswers(pairs, cfg) {
  if (!pairs.length) return { saved: 0, skipped: [] };
  return (await api(cfg, '/api/ext/answer/save', { method: 'POST', body: JSON.stringify({ answers: pairs }) })).json();
}

module.exports = { connect, scan, draft, fill, saveAnswers, standardValue, pageDetect, pageFill };
