/**
 * Modesto-area jobs.
 *
 *  - City/county governments and districts that publish a NEOGOV (governmentjobs.com)
 *    RSS feed -- filtered to tech roles (IT, programmer, analyst, GIS, data...).
 *  - Local employers on an ATS the pollers already speak (LLNL is on SmartRecruiters),
 *    seeded as ordinary companies so the normal poll picks them up and isLocal tags them.
 *  - LOCAL_BOARDS: employers with no machine-readable feed. Shown as links on the
 *    Today page so you can check them yourself.
 */
import type { AtsProvider } from '@prisma/client';
import { db as defaultDb } from '../db/db';
import { USER_AGENT } from '../ats/http';
import { ingestListings, type FeedIngestSummary, type FeedListing } from './listing-feed';

// governmentjobs.com agency slugs, verified to return a feed (2026-12-03).
const NEOGOV_AGENCIES: Array<{ slug: string; name: string; city: string }> = [
    { slug: 'stanislaus', name: 'Stanislaus County', city: 'Modesto, CA' },
    { slug: 'modesto', name: 'City of Modesto', city: 'Modesto, CA' },
    { slug: 'mid', name: 'Modesto Irrigation District', city: 'Modesto, CA' },
    { slug: 'turlock', name: 'City of Turlock', city: 'Turlock, CA' },
    { slug: 'manteca', name: 'City of Manteca', city: 'Manteca, CA' },
    { slug: 'stockton', name: 'City of Stockton', city: 'Stockton, CA' },
    { slug: 'lodi', name: 'City of Lodi', city: 'Lodi, CA' },
    { slug: 'merced', name: 'Merced County', city: 'Merced, CA' },
    { slug: 'sacramento', name: 'City of Sacramento', city: 'Sacramento, CA' },
];

// Government tech titles rarely say "software engineer".
export const LOCAL_TECH_TITLE = /\b(software|developer|programmer|programming|information technology|\bIT\b|technology specialist|systems? (analyst|administrator|engineer)|network|database|data (analyst|engineer|scientist)|GIS|cyber|security analyst|web|application(s)? (analyst|developer|specialist)|computer|help ?desk|technical support|digital|intern(ship)?|student)\b/i;
const LOCAL_TITLE_EXCLUDE = /\b(manager|director|chief|supervisor|senior|sr\.?|principal|deputy sheriff|nurse|physician|therapist|probation)\b/i;

// Seeded as regular companies; the board poller fetches them and isLocal comes from location.
export const LOCAL_ATS_COMPANIES: Array<{ name: string; ats: AtsProvider; token: string }> = [
    { name: 'Lawrence Livermore National Laboratory', ats: 'SMARTRECRUITERS', token: 'LLNL' },
];

export const LOCAL_BOARDS: Array<{ name: string; url: string; note: string }> = [
    { name: 'Lawrence Livermore National Lab -- internships', url: 'https://www.llnl.gov/join-our-team/careers/find-your-job/intern', note: 'Livermore, ~1 hr. Student/new-grad programs.' },
    { name: 'Sandia National Labs (Livermore)', url: 'https://www.sandia.gov/careers/career-possibilities-clone-2/career-opportunities/', note: 'Filter to Livermore, CA. Needs a Sandia careers account.' },
    { name: 'E. & J. Gallo (Modesto HQ)', url: 'https://careers.gallo.com/search/?q=software&locationsearch=Modesto', note: 'IT and data roles at the Modesto headquarters.' },
    { name: 'CalCareers -- state IT jobs', url: 'https://calcareers.ca.gov/CalHRPublic/Search/JobSearchResults.aspx#jobtitle=Information%20Technology%20Associate', note: 'Sacramento/Stockton state IT Associate & IT Specialist I roles. Needs an exam/list eligibility.' },
    { name: 'EdJoin -- Stanislaus/San Joaquin school districts', url: 'https://www.edjoin.org/Home/Jobs?keywords=technology&location=Modesto,%20CA&searchType=all&radius=40', note: 'District IT, programmer and data roles.' },
    { name: 'Stanislaus State / CSU jobs', url: 'https://careers.csustan.edu/', note: 'Campus IT and student-assistant tech jobs in Turlock.' },
    { name: 'UC Merced jobs', url: 'https://careers.ucmerced.edu/', note: 'IT, research software and data roles.' },
    { name: 'USAJOBS near Modesto', url: 'https://www.usajobs.gov/search/results/?l=Modesto%2C%20CA&k=IT&d=&p=1&rad=50', note: 'Federal IT jobs within 50 miles (Defense Distribution Depot in Tracy, etc.).' },
];

function decode(s: string): string {
    return s
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&');
}

function tag(item: string, name: string): string | null {
    const m = item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
    return m ? decode(m[1]).trim() : null;
}

function htmlToText(html: string): string {
    return html.replace(/<br\s*\/?>|<\/p>|<\/li>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n').trim();
}

export async function fetchNeogovListings(): Promise<FeedListing[]> {
    const out: FeedListing[] = [];
    for (const agency of NEOGOV_AGENCIES) {
        let xml: string;
        try {
            const res = await fetch(`https://www.governmentjobs.com/SearchEngine/JobsFeed?agency=${agency.slug}`, { headers: { 'User-Agent': USER_AGENT } });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            xml = await res.text();
        } catch (err) {
            console.warn(`NEOGOV ${agency.slug}: ${err instanceof Error ? err.message : err}`);
            continue;
        }
        for (const item of xml.split(/<item[\s>]/).slice(1)) {
            const title = tag(item, 'title');
            const link = tag(item, 'link');
            if (!title || !link) continue;
            if (!LOCAL_TECH_TITLE.test(title) || LOCAL_TITLE_EXCLUDE.test(title)) continue;
            const jobId = tag(item, 'joblisting:jobId') ?? link;
            const from = tag(item, 'joblisting:advertiseFromDateUTC') ?? tag(item, 'pubDate');
            const postedAt = from ? new Date(from.replace(/:0$/, '')) : null;
            const description = [tag(item, 'description'), tag(item, 'joblisting:examplesofduties'), tag(item, 'joblisting:qualifications')]
                .filter(Boolean).map(h => htmlToText(h!)).join('\n\n');
            out.push({
                id: `${agency.slug}-${jobId}`,
                company: agency.name,
                title,
                url: link,
                locations: [agency.city],
                postedAt: postedAt && !isNaN(postedAt.getTime()) ? postedAt : null,
                active: true,
                category: /\bintern(ship)?\b|\bstudent\b/i.test(title) ? 'internship' : null,
                descriptionText: description || null,
            });
        }
    }
    return out;
}

/** Seeds the local ATS companies and ingests the NEOGOV feeds. */
export async function ingestLocal(opts: { resumeKeywords: string[] }, db = defaultDb): Promise<FeedIngestSummary> {
    for (const c of LOCAL_ATS_COMPANIES) {
        await db.company.upsert({
            where: { ats_token: { ats: c.ats, token: c.token } },
            create: { name: c.name, ats: c.ats, token: c.token, active: true },
            update: { name: c.name, active: true },
        });
    }
    const listings = await fetchNeogovListings();
    // Government postings stay open for weeks ("Continuous"), so don't age them out quickly.
    return ingestListings({ source: 'local', listings, maxAgeDays: 90, resumeKeywords: opts.resumeKeywords, usOnly: false }, db);
}
