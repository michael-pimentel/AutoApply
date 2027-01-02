/** Small, testable pieces of the built-in browser: what the address bar means, and zoom steps. */

const SEARCH = 'https://www.google.com/search?q=';

/** An address if it looks like one, otherwise a web search. Only http and https are ever opened. */
function addressFor(text) {
    const t = String(text ?? '').trim();
    if (!t) return null;
    if (/^https?:\/\/\S+$/i.test(t)) { try { return new URL(t).href; } catch { /* search for it */ } }
    const hostLike = /^(localhost|(\d{1,3}\.){3}\d{1,3}|([a-z0-9-]+\.)+[a-z]{2,24})(:\d+)?([/?#]\S*)?$/i;
    if (!/\s/.test(t) && hostLike.test(t)) {
        try { return new URL(`${/^(localhost|[\d.]+)(:|\/|$)/i.test(t) ? 'http' : 'https'}://${t}`).href; } catch { /* search for it */ }
    }
    return SEARCH + encodeURIComponent(t);
}

const searchFor = text => SEARCH + encodeURIComponent(String(text).trim().slice(0, 300));

const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
function zoomStep(now, dir) {
    if (!dir) return 1;
    return dir > 0 ? ZOOMS.find(z => z > now + 0.01) ?? 2 : [...ZOOMS].reverse().find(z => z < now - 0.01) ?? 0.5;
}

module.exports = { addressFor, searchFor, zoomStep };
