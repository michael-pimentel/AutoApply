// @vitest-environment node
/** The general form filler against a made-up multi-step site, in real Chrome. Skipped where Chrome isn't installed. */
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { UserProfile } from '@prisma/client';
import { continueFilling, fillApplication, looksSubmitted, newFormState, putDrafts, type FillContext, type FormState } from './run';
import { leadsToForm } from './generic';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const page = (body: string) => `<!doctype html><title>Careers</title><header><input placeholder="Search jobs" aria-label="Search jobs"></header><main>${body}</main><footer>Job alerts <input type="email" aria-label="Email for job alerts"></footer>`;
const listbox = (id: string, label: string, options: string[]) => `<label id="${id}-l">${label}</label><button type="button" id="${id}" aria-haspopup="listbox" aria-label="${label} Select One">Select One</button>
<ul id="${id}-o" role="listbox" hidden>${options.map(o => `<li role="option">${o}</li>`).join('')}</ul>
<script>{const b=document.getElementById('${id}'),l=document.getElementById('${id}-o');b.onclick=()=>l.hidden=!l.hidden;l.onclick=e=>{b.textContent=e.target.textContent;l.hidden=true;b.dispatchEvent(new Event('picked'))};document.addEventListener('keydown',e=>{if(e.key==='Escape')l.hidden=true})}</script>`;

const PAGES: Record<string, string> = {
    '/job': page(`<h1>Engineer</h1><p>${'Build things. '.repeat(60)}</p><a href="/signin" target="_blank">Apply now</a><a href="/share">Share</a>`),
    '/signin': page('<h1>Sign in</h1><input type="email" aria-label="Email"><input type="password" aria-label="Password"><button>Sign in</button>'),
    '/step1': page(`<h1>My information</h1><form>
        <p><label for="f">First Name*</label><input id="f" required></p><p><label for="l">Last Name*</label><input id="l" required></p>
        <p><label for="e">Email Address*</label><input id="e"></p>
        <p>${listbox('st', 'State', ['California', 'Nevada'])}</p>
        <p><label for="w">Website</label><input id="w" value="https://typed.by.me"></p>
        <x-phone></x-phone><button type="button" id="next" onclick="location.href='/step2'">Next</button><button>Submit</button></form>
        <script>customElements.define('x-phone',class extends HTMLElement{connectedCallback(){this.attachShadow({mode:'open'}).innerHTML='<label for="p">Phone Number</label><input id="p" type="tel">'}})</script>`),
    '/step2': page(`<h1>Questions</h1><form><p>${listbox('sp', 'Will you now or in the future require sponsorship for employment visa status?*', ['Yes', 'No'])}</p>
        <div id="more"></div><p><label for="why">Why do you want to work here?*</label><textarea id="why" required></textarea></p><button>Submit</button></form>
        <script>document.getElementById('sp').addEventListener('picked',()=>setTimeout(()=>{document.getElementById('more').innerHTML='<label for="li">LinkedIn Profile</label><input id="li">'},300))</script>`),
    '/done': page('<h1>Thank you for applying!</h1>'),
};

const profile = { firstName: 'Test', lastName: 'Applicant', email: 'test@example.com', phone: '2095550100', phoneCountryCode: '+1', state: 'CA', city: 'Modesto', country: 'United States', linkedin: 'https://linkedin.com/in/test', requireSponsorship: 'No', workAuthorization: 'US Citizen', portfolio: 'https://me.example' } as unknown as UserProfile;

let browser: Browser | null = null;
let server: Server;
let base = '';
let ctx: FillContext;
const posts: string[] = [];

beforeAll(async () => {
    browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => null);
    server = createServer((req, res) => { if (req.method === 'POST' || req.url!.includes('?')) posts.push(req.url!); res.setHeader('content-type', 'text/html'); res.end(PAGES[req.url!] ?? ''); });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const resumePath = path.join(mkdtempSync(path.join(tmpdir(), 'aa-')), 'r.pdf');
    writeFileSync(resumePath, '%PDF-1.4');
    ctx = { profile, bank: new Map(), resumeText: '', resumePath, autoAcknowledgePrivacy: false, log: () => {}, panel: false };
}, 30_000);
afterAll(async () => { await browser?.close(); server.close(); });

const job = () => ({ id: 'j', title: 'Engineer', company: 'Acme', applyUrl: `${base}/job`, applyAts: 'OTHER', descriptionText: '' });
async function settle(p: Page, state: FormState) { let last = null; for (let i = 0; i < 4; i++) { last = (await continueFilling(p, job(), async () => ctx, state)) ?? last; await p.waitForTimeout(450); } return last; }

describe('a site with no rules', () => {
    it('goes from the posting to the form, fills each step, and never sends it', async t => {
        if (!browser) return t.skip();
        const p = await browser.newPage();
        const state = newFormState();
        const first = await fillApplication(p, job(), ctx, state);
        expect(first).toMatchObject({ status: 'WAITING', message: expect.stringContaining('Sign in') });
        expect(p.url()).toBe(`${base}/signin`);
        expect(await p.getByLabel('Email', { exact: true }).inputValue()).toBe('');

        await p.goto(`${base}/step1`); // you signed in
        const one = await settle(p, state);
        expect(one?.status).toBe('READY');
        expect(await p.locator('#f').inputValue()).toBe('Test');
        expect(await p.locator('#e').inputValue()).toBe('test@example.com');
        expect(await p.locator('#st').innerText()).toBe('California');
        expect(await p.locator('#p').inputValue()).toContain('2095550100');
        expect(await p.locator('#w').inputValue()).toBe('https://typed.by.me');
        expect(await p.getByLabel('Search jobs').inputValue()).toBe('');
        expect(await p.getByLabel('Email for job alerts').inputValue()).toBe('');

        await p.click('#next');
        await p.waitForURL('**/step2');
        const two = await settle(p, state);
        expect(await p.locator('#sp').innerText()).toBe('No');
        await settle(p, state);
        expect(await p.locator('#li').inputValue()).toBe('https://linkedin.com/in/test');
        expect(two?.status === 'READY' && two.needs.map(n => n.question)).toEqual(['Why do you want to work here?*']);

        // A draft from Claude goes into the empty box, and never over your own words.
        expect(await putDrafts(p, [{ question: 'Why do you want to work here?', answer: 'Because of the work.' }], state, '')).toBe(true);
        expect(await p.locator('#why').inputValue()).toBe('Because of the work.');
        expect(state.needs).toEqual([]);
        expect(await looksSubmitted(p, 'OTHER', state)).toBe(false);

        expect(p.url()).toBe(`${base}/step2`);
        expect(posts).toEqual([]);
        await p.goto(`${base}/done`); // you pressed Submit
        expect(await looksSubmitted(p, 'OTHER', state)).toBe(true);
        await p.close();
    }, 60_000);

    it('fills the page that is showing when asked', async t => {
        if (!browser) return t.skip();
        const p = await browser.newPage();
        await p.goto(`${base}/step1`);
        await p.locator('#f').fill('Mine');
        const r = await fillApplication(p, job(), ctx, newFormState(), { inPlace: true });
        expect(r.status).toBe('READY');
        expect(await p.locator('#f').inputValue()).toBe('Mine');
        expect(await p.locator('#l').inputValue()).toBe('Applicant');
        await p.close();
    }, 30_000);
});

it('presses only buttons that lead to a form', () => {
    for (const t of ['Apply', 'Apply now', 'Apply Now →', 'Apply for this job', 'Apply Manually', "I'm interested", 'Apply on company website', 'Start your application']) expect(leadsToForm(t), t).toBe(true);
    for (const t of ['Submit', 'Submit application', 'Next', 'Save and continue', 'Easy Apply', '1-Click Apply', 'Apply with LinkedIn', 'Apply filters', 'How to apply', 'Create account']) expect(leadsToForm(t), t).toBe(false);
});
