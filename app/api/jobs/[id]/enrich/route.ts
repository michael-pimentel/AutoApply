import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';
import * as cheerio from 'cheerio';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Keep only safe formatting tags; strip everything else
const ALLOWED = new Set(['p','ul','ol','li','h1','h2','h3','h4','h5','strong','b','em','i','br','div','span','section','article']);

function sanitizeHtml(html: string): string {
    const $ = cheerio.load(html);
    // Remove non-content tags entirely
    $('script,style,noscript,iframe,form,input,button,nav,header,footer,aside,[role="navigation"],[role="banner"],[role="complementary"]').remove();
    // Strip disallowed tags but keep their inner text/children
    $('*').each((_, el) => {
        if (el.type !== 'tag') return;
        const tag = (el as unknown as { name: string }).name?.toLowerCase();
        if (!ALLOWED.has(tag)) {
            // Replace the element with its inner content
            $(el).replaceWith($(el).html() ?? '');
        } else {
            // Strip all attributes
            Object.keys((el as unknown as { attribs: Record<string, string> }).attribs ?? {}).forEach(attr => $(el).removeAttr(attr));
        }
    });
    // Collapse excessive whitespace between block elements
    return $.html('body > *').replace(/(\s*\n\s*){3,}/g, '\n\n').trim();
}

async function fetchAndExtract(applyUrl: string): Promise<string | null> {
    try {
        const res = await fetch(applyUrl, {
            headers: { 'User-Agent': UA, 'Accept': 'text/html' },
            signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) return null;
        const html = await res.text();
        const $ = cheerio.load(html);

        let raw: string | null = null;

        // Greenhouse
        const gh = $('#content');
        if (gh.length && gh.text().trim().length > 100) {
            raw = gh.html();
        }

        // Lever
        if (!raw) {
            const lv = $('.posting-description, .section-wrapper');
            if (lv.length) raw = lv.map((_, el) => $(el).html()).get().join('\n');
        }

        // Ashby __NEXT_DATA__
        if (!raw) {
            const ndRaw = $('#__NEXT_DATA__').html();
            if (ndRaw) {
                try {
                    const nd = JSON.parse(ndRaw);
                    const descHtml = nd?.props?.pageProps?.jobPosting?.descriptionHtml;
                    if (descHtml) raw = descHtml;
                } catch { /* ignore */ }
            }
        }

        // Generic: longest meaningful block
        if (!raw) {
            let best = '';
            $('article, main, [class*="description"], [class*="job-detail"], [class*="content"]').each((_, el) => {
                const text = $(el).text().replace(/\s+/g, ' ').trim();
                if (text.length > best.length) best = $(el).html() ?? '';
            });
            if (best.length > 200) raw = best;
        }

        if (!raw || raw.replace(/<[^>]*>/g, '').trim().length < 100) return null;
        return sanitizeHtml(raw);
    } catch {
        return null;
    }
}

export async function POST(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        await requireAuth();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        const job = await db.job.findUnique({ where: { id } });
        if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 });

        const description = await fetchAndExtract(job.applyUrl);
        if (!description) {
            return NextResponse.json({ error: 'Could not fetch description' }, { status: 422 });
        }

        await db.job.update({ where: { id }, data: { description } });
        return NextResponse.json({ description });
    } catch (error) {
        console.error('Enrich error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
