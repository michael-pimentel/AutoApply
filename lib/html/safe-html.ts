/**
 * Job descriptions are HTML written by strangers, shown inside the app. This rebuilds them
 * from scratch: plain text is re-escaped and only a few formatting tags are written back,
 * with no attributes at all. So no scripts, styles, links, images or event handlers survive.
 */
const KEEP = new Set(['p', 'br', 'ul', 'ol', 'li', 'strong', 'em', 'h3', 'h4']);
const RENAME: Record<string, string> = { b: 'strong', i: 'em', h1: 'h3', h2: 'h3', h5: 'h4', h6: 'h4', div: 'p', section: 'p', tr: 'p' };
const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', bull: '•', middot: '·', hellip: '…', trade: '™', reg: '®', copy: '©' };

function decode(s: string): string {
    return s.replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|([a-z]+));/gi, (all, dec, hex, name) => {
        if (name) return ENTITIES[name.toLowerCase()] ?? all;
        const n = dec ? Number(dec) : parseInt(hex, 16);
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    });
}
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function safeHtml(input: string): string {
    // Some systems escape the whole description once more.
    let html = /<[a-z]/i.test(input) ? input : decode(input);
    html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|svg|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, '');
    let out = '';
    let at = 0;
    for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi)) {
        out += escape(decode(html.slice(at, m.index)));
        at = m.index + m[0].length;
        const name = m[2].toLowerCase();
        const tag = RENAME[name] ?? name;
        if (KEEP.has(tag)) out += tag === 'br' ? '<br>' : `<${m[1]}${tag}>`;
        else out += ' ';
    }
    out += escape(decode(html.slice(at)));
    // Empty paragraphs and stacked line breaks leave big gaps.
    return out.replace(/(<p>\s*)+<p>/g, '<p>').replace(/<p>(\s|<br>)*<\/p>/g, '').replace(/(<br>\s*){3,}/g, '<br><br>').replace(/(<\/p>\s*){2,}/g, '</p>');
}
