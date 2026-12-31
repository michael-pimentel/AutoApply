/* global aa */
const $ = (id) => document.getElementById(id);
let state = { tabs: [], activeId: null };
let scanResult = null; // { fields, url }

// ---------------- Browser chrome ----------------

const viewport = $('viewport');
const report = () => { const r = viewport.getBoundingClientRect(); aa.layout({ x: r.x, y: r.y, width: r.width, height: r.height }); };
new ResizeObserver(report).observe(viewport);
window.addEventListener('resize', report);

aa.onTabs((s) => {
  state = s;
  renderTabs();
  const t = s.tabs.find((x) => x.id === s.activeId);
  if (t && document.activeElement !== $('address')) $('address').value = t.url.startsWith('file:') ? '' : t.url;
  $('back').disabled = !t?.canGoBack;
  $('forward').disabled = !t?.canGoForward;
});

function renderTabs() {
  const box = $('tabs');
  box.textContent = '';
  for (const t of state.tabs) {
    const el = document.createElement('div');
    el.className = 'tab' + (t.id === state.activeId ? ' active' : '');
    el.title = t.title;
    if (t.loading) { const s = document.createElement('span'); s.className = 'spin'; el.append(s); }
    else if (t.favicon) { const i = document.createElement('img'); i.src = t.favicon; i.onerror = () => i.remove(); el.append(i); }
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = t.title;
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '×';
    x.title = 'Close tab';
    x.onclick = (e) => { e.stopPropagation(); aa.closeTab(t.id); };
    el.append(title, x);
    el.onclick = () => aa.activateTab(t.id);
    el.onauxclick = (e) => { if (e.button === 1) aa.closeTab(t.id); };
    box.append(el);
  }
}

$('newtab').onclick = () => aa.newTab();
$('back').onclick = () => aa.back();
$('forward').onclick = () => aa.forward();
$('reload').onclick = () => aa.reload();
$('jobs').onclick = () => aa.openJobs();
$('addressform').onsubmit = (e) => { e.preventDefault(); aa.go($('address').value); $('address').blur(); };
$('address').onfocus = () => $('address').select();
aa.onFocusAddress(() => $('address').focus());

function togglePanel() {
  document.body.classList.toggle('panel-hidden');
  $('togglepanel').classList.toggle('off', document.body.classList.contains('panel-hidden'));
  report();
}
$('togglepanel').onclick = togglePanel;
aa.onTogglePanel(togglePanel);

// ---------------- Setup ----------------

function setStatus(el, text, kind) { el.textContent = text; el.className = 'status' + (kind ? ` ${kind}` : ''); }

async function showSetup(message) {
  const s = await aa.getSettings();
  $('serverUrl').value = s.serverUrl;
  $('token').value = '';
  $('token').placeholder = s.hasToken ? 'Saved (paste a new one to replace)' : 'Paste token';
  $('setup').hidden = false;
  $('assist').hidden = true;
  setStatus($('setupStatus'), message || '', message ? 'err' : '');
}

async function tryConnect() {
  try {
    const me = await aa.connect();
    $('who').textContent = `Signed in to AutoApply as ${me.email}`;
    $('setup').hidden = true;
    $('assist').hidden = false;
    return true;
  } catch (e) {
    await showSetup(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    return false;
  }
}

$('saveSettings').onclick = async () => {
  setStatus($('setupStatus'), 'Connecting…');
  await aa.saveSettings({ serverUrl: $('serverUrl').value, token: $('token').value });
  await tryConnect();
};
$('settingsBtn').onclick = () => showSetup();

// ---------------- Assistant ----------------

const errText = (e) => String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

const BADGE = {
  profile: 'From profile', resume: 'Resume', filled: 'Already filled', bank: 'Your saved answer',
  llm: 'AI draft: review', manual: 'Answer yourself', skip: 'Answer yourself', drafting: 'Drafting…', error: 'Error',
};

function badgeFor(f) {
  if (f.kind === 'question') return f.source || (f.drafting ? 'drafting' : 'manual');
  return f.kind;
}

function groupOf(f) {
  const b = badgeFor(f);
  if (['profile', 'resume', 'filled'].includes(b)) return 'auto';
  if ((b === 'llm' || b === 'bank') && f.value) return 'review';
  if (b === 'drafting') return 'review';
  return 'manual';
}

function render() {
  const groups = $('groups');
  groups.textContent = '';
  const sections = [
    ['review', 'Needs your review'],
    ['manual', 'Answer these yourself'],
    ['auto', 'Filled from your profile'],
  ];
  for (const [key, title] of sections) {
    const list = scanResult.fields.filter((f) => groupOf(f) === key);
    if (!list.length) continue;
    const h = document.createElement('h3');
    h.textContent = `${title} (${list.length})`;
    groups.append(h);
    for (const f of list) groups.append(fieldCard(f));
  }
}

function fieldCard(f) {
  const card = document.createElement('div');
  card.className = 'field' + (f.include ? '' : ' off');
  const top = document.createElement('div');
  top.className = 'top';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = f.include;
  cb.title = 'Fill this field';
  cb.onchange = () => { f.include = cb.checked; card.classList.toggle('off', !f.include); };
  const q = document.createElement('div');
  q.className = 'q';
  q.textContent = f.label;
  const badge = document.createElement('span');
  const b = badgeFor(f);
  badge.className = `badge ${b}`;
  badge.textContent = BADGE[b] || b;
  top.append(cb, q, badge);
  card.append(top);

  if (f.type !== 'file') {
    let input;
    if (f.options?.length && f.type !== 'checkbox-group') {
      input = document.createElement('select');
      const blank = new Option('—', '');
      input.append(blank, ...f.options.map((o) => new Option(o, o)));
      input.value = f.options.includes(f.value) ? f.value : '';
    } else if (f.type === 'textarea' || (f.value || '').length > 80) {
      input = document.createElement('textarea');
      input.value = f.value || '';
    } else {
      input = document.createElement('input');
      input.value = f.value || '';
      if (f.type === 'checkbox-group') input.placeholder = `Comma-separated: ${f.options.join(', ')}`;
    }
    input.oninput = input.onchange = () => {
      f.value = input.value;
      f.edited = true;
      if (f.value && !f.include) { f.include = true; cb.checked = true; card.classList.remove('off'); }
    };
    card.append(input);
  } else {
    const n = document.createElement('div');
    n.className = 'note';
    n.textContent = f.value ? `Attaches ${f.value}` : '';
    card.append(n);
  }

  if (f.note) {
    const n = document.createElement('div');
    n.className = 'note';
    n.textContent = f.note;
    card.append(n);
  }
  if (f.kind === 'question' && !f.drafting) {
    const actions = document.createElement('div');
    actions.className = 'actions';
    const redo = document.createElement('button');
    redo.textContent = f.value ? 'Redraft with AI' : 'Draft with AI';
    redo.onclick = () => draftOne(f, true);
    actions.append(redo);
    card.append(actions);
  }
  if (f.result) {
    const r = document.createElement('div');
    r.className = 'result ' + (f.result.ok ? 'ok' : 'err');
    r.textContent = f.result.ok ? 'Filled' : f.result.error;
    card.append(r);
  }
  return card;
}

async function draftOne(f, force) {
  if (f.edited && !force) return;
  f.drafting = true; f.source = null; render();
  try {
    const d = await aa.draft({ label: f.label, type: f.type, options: f.options, maxLength: f.maxLength });
    Object.assign(f, { source: d.source, value: d.value || '', note: d.note || '', include: !!d.value, edited: false });
  } catch (e) {
    Object.assign(f, { source: 'error', note: errText(e), include: false });
  }
  f.drafting = false;
  render();
}

$('scan').onclick = async () => {
  $('scan').disabled = true;
  setStatus($('scanStatus'), 'Scanning the page…');
  try {
    scanResult = await aa.scan();
    const n = scanResult.fields.length;
    if (!n) {
      setStatus($('scanStatus'), 'No form fields found. Open the application form (click "Apply" on the posting), then scan again.', 'err');
      $('results').hidden = true;
      return;
    }
    $('results').hidden = false;
    render();
    const questions = scanResult.fields.filter((f) => f.kind === 'question');
    setStatus($('scanStatus'), `Found ${n} fields. Drafting ${questions.length} answers…`);
    // Three at a time so a long form doesn't flood the server.
    const queue = [...questions];
    await Promise.all([0, 1, 2].map(async () => { while (queue.length) await draftOne(queue.shift()); }));
    setStatus($('scanStatus'), `Found ${n} fields. Review the yellow AI drafts, then fill the page.`, 'ok');
  } catch (e) {
    setStatus($('scanStatus'), errText(e), 'err');
  } finally {
    $('scan').disabled = false;
  }
};

$('fill').onclick = async () => {
  $('fill').disabled = true;
  try {
    const plain = scanResult.fields.map(({ key, frameKey, aaId, type, value, include }) => ({ key, frameKey, aaId, type, value, include }));
    const results = await aa.fill(plain);
    const byKey = new Map(results.map((r) => [r.key, r]));
    for (const f of scanResult.fields) f.result = byKey.get(f.key) || null;
    const bad = results.filter((r) => !r.ok).length;
    setStatus($('scanStatus'), bad ? `Filled ${results.length - bad} fields; ${bad} need you (marked in red).` : `Filled ${results.length} fields. Check the page, then submit it yourself.`, bad ? 'err' : 'ok');
    render();
  } catch (e) {
    setStatus($('scanStatus'), errText(e), 'err');
  } finally {
    $('fill').disabled = false;
  }
};

$('save').onclick = async () => {
  const pairs = scanResult.fields
    .filter((f) => f.kind === 'question' && f.include && f.value && f.type !== 'file')
    .map((f) => ({ question: f.label.replace(/\s*\*$/, ''), answer: String(f.value) }));
  try {
    const r = await aa.saveAnswers(pairs);
    setStatus($('scanStatus'), `Saved ${r.saved} answers. They'll be reused on the next application.`, 'ok');
  } catch (e) {
    setStatus($('scanStatus'), errText(e), 'err');
  }
};

tryConnect();
report();
