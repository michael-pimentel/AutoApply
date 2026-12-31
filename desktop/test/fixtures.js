// Test servers: a fake AutoApply (/api/ext/*) and two "job sites" on different
// ports, so the embedded application form is a real cross-origin iframe.

const http = require('node:http');

const TOKEN = 'test-token';
const PROFILE = {
  accountEmail: 'test@example.com',
  profile: {
    firstName: 'Ada', lastName: 'Lovelace', fullName: 'Ada Lovelace', preferredName: null, pronouns: null,
    email: 'ada@example.com', phoneCountryCode: '+1', phone: '(555) 010-0000',
    linkedin: 'https://linkedin.com/in/ada', github: 'https://github.com/ada', portfolio: 'https://ada.dev',
    twitterUrl: null, otherUrl: null, location: 'Modesto, CA', city: 'Modesto', state: 'California', country: 'United States', postalCode: '95350',
    university: 'University of California, Santa Cruz', degree: "Bachelor's", major: 'Computer Science', gpa: '3.5',
    graduationMonth: '6', graduationYear: '2026', currentCompany: null, currentTitle: null,
    workAuthorization: 'US Citizen', requireSponsorship: 'No', earliestStartDate: '2027-01-15', referralSource: 'Company website',
    gender: 'Decline to self-identify', race: 'Decline to self-identify', hispanicLatino: 'Decline to self-identify',
    veteranStatus: 'Decline to self-identify', disabilityStatus: 'Decline to self-identify',
  },
  resume: { available: true, filename: 'Ada_Lovelace_Resume.pdf', isPdf: true },
};
const PDF = Buffer.from('%PDF-1.4\n% test resume\n%%EOF\n');

function json(res, code, body) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); }

function apiServer(log) {
  return http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return json(res, 401, { error: 'Unauthorized' });
    const data = body ? JSON.parse(body) : null;
    log.push({ path: req.url, body: data });
    if (req.url === '/api/ext/me') return json(res, 200, { email: PROFILE.accountEmail });
    if (req.url === '/api/ext/profile') return json(res, 200, PROFILE);
    if (req.url === '/api/ext/resume') {
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="Ada_Lovelace_Resume.pdf"' });
      return res.end(PDF);
    }
    if (req.url === '/api/ext/answer') {
      // Mirrors lib/ext/answer.ts source order with canned answers.
      const q = data.question.toLowerCase();
      if (/consent|i agree|acknowledge/.test(q)) return json(res, 200, { source: 'skip', answer: null, reason: 'consent' });
      if (/gender|veteran|disabilit|race/.test(q)) return json(res, 200, { source: 'profile', answer: 'Decline to self-identify', field: 'gender' });
      if (/sponsorship/.test(q)) return json(res, 200, { source: 'llm', answer: 'No' });
      if (/authorized/.test(q)) return json(res, 200, { source: 'llm', answer: 'Yes' });
      if (/why/.test(q)) return json(res, 200, { source: 'llm', answer: 'I want to build feature pipelines for real-time ML.' });
      if (/hardest/.test(q)) return json(res, 200, { source: 'bank', answer: 'I fixed a data-leakage bug in my internship model.', updatedAt: '2026-12-01' });
      if (/technologies/.test(q)) return json(res, 200, { source: 'llm', answer: 'Python, SQL' });
      if (/office/.test(q)) return json(res, 200, { source: 'llm', answer: 'Yes' });
      return json(res, 200, { source: 'llm', answer: null, reason: 'needs-input' });
    }
    if (req.url === '/api/ext/answer/save') return json(res, 200, { saved: data.answers.length, skipped: [] });
    return json(res, 404, { error: 'not found' });
  });
}

const FORM = `<!doctype html><html><head><title>Apply: ML Engineer</title>
<style>body{font-family:sans-serif;padding:20px} .field{margin:10px 0} .menu{border:1px solid #ccc}</style></head><body>
<h1>Machine Learning Engineer, New Grad</h1>
<form id="app" onsubmit="window.__submitted=true;return false">
  <div class="field"><label for="first_name">First Name *</label><input id="first_name" required></div>
  <div class="field"><label for="last_name">Last Name *</label><input id="last_name" required></div>
  <div class="field"><label for="email">Email *</label><input id="email" type="email" required></div>
  <div class="field"><label for="phone">Phone</label><input id="phone" type="tel"></div>
  <div class="field"><label>LinkedIn Profile <input id="li" type="url"></label></div>
  <div class="field"><label for="resume">Resume/CV *</label><input id="resume" type="file" accept=".pdf"></div>
  <div class="field"><label for="cover">Cover Letter</label><input id="cover" type="file"></div>
  <div class="field"><label for="school">School</label><input id="school"></div>
  <div class="field"><label for="why">Why do you want to work here?</label><textarea id="why" maxlength="1000"></textarea></div>
  <div class="field"><label for="hard">Tell us about the hardest technical problem you solved.</label><textarea id="hard"></textarea></div>
  <div class="field"><label for="spons">Do you require sponsorship to work in the United States? *</label>
    <select id="spons"><option value="">Select…</option><option value="1">Yes</option><option value="0">No</option></select></div>
  <fieldset><legend>Are you legally authorized to work in the United States? *</legend>
    <label><input type="radio" name="auth" value="y"> Yes</label><label><input type="radio" name="auth" value="n"> No</label></fieldset>
  <fieldset><legend>Which technologies have you used?</legend>
    <label><input type="checkbox" name="tech" value="py"> Python</label>
    <label><input type="checkbox" name="tech" value="sql"> SQL</label>
    <label><input type="checkbox" name="tech" value="go"> Go</label></fieldset>
  <div class="field"><label id="g-label">Gender</label>
    <div class="select__container"><input id="gender" role="combobox" aria-autocomplete="list" aria-labelledby="g-label" aria-controls="g-list">
    <div id="g-list" role="listbox" class="menu" style="display:none"></div></div></div>
  <div class="field"><label><input type="checkbox" id="consent"> I consent to the privacy notice</label></div>
  <button type="submit">Submit application</button>
</form>
<p><a id="newwin" href="/second" target="_blank">Open benefits (new window)</a></p>
<iframe id="embed" src="EMBED_URL" style="width:100%;height:200px"></iframe>
<script>
  // a tiny react-select-like combobox
  const opts = ['Male', 'Female', 'Decline To Self Identify'];
  const input = document.getElementById('gender'), list = document.getElementById('g-list');
  input.addEventListener('input', () => {
    const v = input.value.toLowerCase();
    list.innerHTML = '';
    opts.filter(o => o.toLowerCase().includes(v)).forEach(o => {
      const d = document.createElement('div'); d.setAttribute('role','option'); d.className='option'; d.textContent=o;
      d.onclick = () => { input.value = o; input.dataset.chosen = o; list.style.display='none'; };
      list.append(d);
    });
    list.style.display = list.children.length ? 'block' : 'none';
  });
</script></body></html>`;

const EMBED = `<!doctype html><html><body><label for="city">City</label><input id="city"></body></html>`;

function siteServer(embedUrl) {
  return http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    if (req.url === '/embed') return res.end(EMBED);
    if (req.url === '/second') return res.end('<title>Benefits</title><h1>Benefits</h1>');
    res.end(FORM.replace('EMBED_URL', embedUrl));
  });
}

module.exports = { apiServer, siteServer, TOKEN, PDF };
