// Settings live in the app's user-data folder. The API token is encrypted with the
// OS keychain (safeStorage) when one is available, and never sent to the UI.

const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');

const file = () => path.join(app.getPath('userData'), 'settings.json');
let cache = null;

function read() {
  if (cache) return cache;
  try { cache = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { cache = {}; }
  if (process.env.AUTOAPPLY_SERVER_URL) cache.serverUrl = process.env.AUTOAPPLY_SERVER_URL;
  return cache;
}

function decodeToken(s) {
  if (!s.token) return null;
  if (s.tokenEncrypted) {
    try { return safeStorage.decryptString(Buffer.from(s.token, 'base64')); } catch { return null; }
  }
  return s.token;
}

function get() {
  const s = read();
  return {
    serverUrl: (s.serverUrl || 'http://localhost:3000').replace(/\/+$/, ''),
    token: process.env.AUTOAPPLY_TOKEN || decodeToken(s),
  };
}

function save({ serverUrl, token }) {
  const s = { ...read() };
  if (typeof serverUrl === 'string') s.serverUrl = serverUrl.trim().replace(/\/+$/, '');
  if (typeof token === 'string' && token.trim()) {
    if (safeStorage.isEncryptionAvailable()) {
      s.token = safeStorage.encryptString(token.trim()).toString('base64');
      s.tokenEncrypted = true;
    } else {
      s.token = token.trim();
      s.tokenEncrypted = false;
    }
  }
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(s, null, 2), { mode: 0o600 });
  cache = s;
}

function publicView() {
  const s = get();
  return { serverUrl: s.serverUrl, hasToken: !!s.token };
}

module.exports = { get, save, publicView };
