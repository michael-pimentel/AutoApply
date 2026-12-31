// End-to-end test: launches the real app against fake servers and checks that
// links open as tabs, the assistant finds every field (iframe included), drafts
// answers, fills the page, and never submits it.
//   npm test             (needs Playwright: npm i -D playwright, or a global install)
//   SCREENSHOT=out.png npm test   also saves a screenshot of the window

const path = require('node:path');
const assert = require('node:assert/strict');
const { _electron: electron } = require('playwright');
const { apiServer, siteServer, TOKEN, PDF } = require('./fixtures');

const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const log = [];
  const apiPort = await listen(apiServer(log));
  const embedSrv = siteServer('');
  const embedPort = await listen(embedSrv);
  // Different host name -> different site -> out-of-process iframe.
  const sitePort = await listen(siteServer(`http://localhost:${embedPort}/embed`));
  const formUrl = `http://127.0.0.1:${sitePort}/apply`;

  const app = await electron.launch({
    executablePath: require('electron'),
    args: [path.join(__dirname, '..'), ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])],
    env: { ...process.env, AUTOAPPLY_TEST: '1', AUTOAPPLY_SERVER_URL: `http://127.0.0.1:${apiPort}`, AUTOAPPLY_TOKEN: TOKEN },
  });
  const win = await app.firstWindow();
  await win.waitForSelector('#assist:not([hidden])', { timeout: 15000 });
  assert.match(await win.textContent('#who'), /test@example.com/);
  console.log('ok  connects with the API token');

  // Open the posting in a tab and wait for it (and its iframe) to load.
  await app.evaluate(async (_e, url) => {
    const t = global.__aa.createTab(url);
    await new Promise((r) => (t.view.webContents.isLoading() ? t.view.webContents.once('did-stop-loading', r) : r()));
  }, formUrl);
  await sleep(800);

  // target=_blank link -> new tab in the same window, not a new window
  const before = await app.evaluate(() => global.__aa.tabs().length);
  await app.evaluate(() => global.__aa.active().view.webContents.executeJavaScript("document.getElementById('newwin').click()"));
  await sleep(1000);
  const after = await app.evaluate(() => global.__aa.tabs().length);
  assert.equal(after, before + 1, 'target=_blank should open a tab');
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1, 'no extra OS windows');
  console.log('ok  links that open new windows become tabs');
  await app.evaluate(() => { const t = global.__aa.tabs(); global.__aa.activate_(t[t.length - 2].id); });

  // Scan through the UI
  await win.click('#scan');
  await win.waitForFunction(() => /Review the yellow AI drafts/.test(document.getElementById('scanStatus').textContent), null, { timeout: 15000 });
  const fields = await win.evaluate(() => scanResult.fields.map((f) => ({ label: f.label, type: f.type, kind: f.kind, source: f.source, value: f.value, include: f.include })));
  const by = (re) => fields.find((f) => re.test(f.label));
  assert.equal(by(/First Name/).value, 'Ada');
  assert.equal(by(/Last Name/).value, 'Lovelace');
  assert.equal(by(/^Email/).value, 'ada@example.com');
  assert.equal(by(/LinkedIn/).value, 'https://linkedin.com/in/ada');
  assert.equal(by(/School/).value, 'University of California, Santa Cruz');
  assert.equal(by(/^City/).value, 'Modesto', 'field inside the cross-origin iframe');
  assert.equal(by(/Resume/).kind, 'resume');
  assert.equal(by(/Cover/).include, false);
  assert.equal(by(/Why do you want/).source, 'llm');
  assert.equal(by(/hardest/).source, 'bank');
  assert.equal(by(/sponsorship/).value, 'No');
  assert.equal(by(/legally authorized/).type, 'radio');
  assert.equal(by(/Gender/).type, 'combobox');
  assert.equal(by(/consent/).source, 'skip');
  assert.equal(by(/consent/).include, false);
  console.log(`ok  scan found ${fields.length} fields with the right sources (profile, resume, bank, AI, skip, iframe)`);

  // The user edits an AI draft before filling
  await win.evaluate(() => { const f = scanResult.fields.find((x) => /Why do you want/.test(x.label)); f.value = 'Edited by me.'; f.edited = true; });
  await win.click('#fill');
  await win.waitForFunction(() => /Filled \d+ fields/.test(document.getElementById('scanStatus').textContent), null, { timeout: 15000 });

  const page = await app.evaluate(async () => {
    const wc = global.__aa.active().view.webContents;
    const main = await wc.executeJavaScript(`({
      first: first_name.value, last: last_name.value, email: email.value, phone: phone.value, li: li.value,
      resume: resume.files[0] && resume.files[0].name, resumeSize: resume.files[0] && resume.files[0].size,
      cover: cover.files.length, school: school.value, why: why.value, hard: hard.value,
      spons: spons.options[spons.selectedIndex].text,
      auth: [...document.querySelectorAll('input[name=auth]')].filter(i => i.checked).map(i => i.value).join(),
      tech: [...document.querySelectorAll('input[name=tech]')].filter(i => i.checked).map(i => i.value).join(),
      gender: gender.dataset.chosen || '', consent: consent.checked, submitted: !!window.__submitted
    })`);
    const sub = wc.mainFrame.frames[0];
    main.city = await sub.executeJavaScript('document.getElementById("city").value');
    return main;
  });
  assert.deepEqual(page, {
    first: 'Ada', last: 'Lovelace', email: 'ada@example.com', phone: '(555) 010-0000', li: 'https://linkedin.com/in/ada',
    resume: 'Ada_Lovelace_Resume.pdf', resumeSize: PDF.length, cover: 0, school: 'University of California, Santa Cruz',
    why: 'Edited by me.', hard: 'I fixed a data-leakage bug in my internship model.', spons: 'No', auth: 'y', tech: 'py,sql',
    gender: 'Decline To Self Identify', consent: false, submitted: false, city: 'Modesto',
  });
  console.log('ok  filled text, file upload, select, radio, checkboxes, searchable dropdown and iframe; consent left alone; not submitted');

  await win.click('#save');
  await win.waitForFunction(() => /Saved \d+ answers/.test(document.getElementById('scanStatus').textContent));
  const saved = log.filter((l) => l.path === '/api/ext/answer/save').pop().body.answers;
  assert.ok(saved.some((a) => a.answer === 'Edited by me.'), 'edited answer is saved');
  assert.ok(!saved.some((a) => /consent/i.test(a.question)), 'consent is not saved');
  console.log(`ok  saved ${saved.length} answers to the answer bank, including the edit`);

  if (process.env.SCREENSHOT) {
    const shot = await app.evaluate(async ({ BrowserWindow }) => {
      const img = await BrowserWindow.getAllWindows()[0].webContents.capturePage();
      return img.toPNG().toString('base64');
    });
    // capturePage only grabs the window's own UI; compose the active tab into it too
    const tabShot = await app.evaluate(async () => (await global.__aa.active().view.webContents.capturePage()).toPNG().toString('base64'));
    require('node:fs').writeFileSync(process.env.SCREENSHOT, Buffer.from(shot, 'base64'));
    require('node:fs').writeFileSync(process.env.SCREENSHOT.replace(/\.png$/, '-tab.png'), Buffer.from(tabShot, 'base64'));
  }

  await app.close();
  console.log('\nAll desktop tests passed.');
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
