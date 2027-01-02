import { describe, expect, it } from 'vitest';
import { safeHtml } from './safe-html';

describe('safeHtml', () => {
    it('keeps formatting and drops attributes', () => {
        expect(safeHtml('<h2 class="x">Hi</h2><ul style="a"><li>One</li></ul>')).toBe('<h3>Hi</h3><ul><li>One</li></ul>');
    });
    it.each([
        '<img src=x onerror=alert(1)>',
        '<script>alert(1)</script>',
        '<p onclick="alert(1)">a</p>',
        '<a href="javascript:alert(1)">a</a>',
        '<svg><script>alert(1)</script></svg>',
        '&lt;img src=x onerror=alert(1)&gt;',
        '<scr<script>ipt>alert(1)</script>',
        '<p>&lt;img src=x onerror=alert(1)&gt;</p>',
        '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    ])('never lets a live tag or attribute through: %s', html => {
        const tags = safeHtml(html).match(/<[^>]*>/g) ?? [];
        for (const t of tags) expect(t).toMatch(/^<\/?(p|br|ul|ol|li|strong|em|h3|h4)>$/);
    });
    it('decodes a description that was escaped twice', () => {
        expect(safeHtml('&lt;p&gt;Hello &amp;amp; bye&lt;/p&gt;')).toContain('<p>Hello &amp;');
    });
});
