/** Runs inside a page you have open and returns the jobs it shows. Reads only; never scrolls, clicks or asks for more. */
function collectJobs() {
    const clean = t => (t || '').replace(/\s+/g, ' ').trim();
    const LINKS = 'a[href*="/jobs/view/"], a[href*="jk="], a[data-jk], a[href*="/job-listing/"], a[href*="/job-detail/"], a[href*="/Job/"], a[href*="/jobs/"], a[href*="/job-search/"], a[href*="/job/"]';
    const COMPANY = '[data-testid="company-name"], .base-search-card__subtitle, .artdeco-entity-lockup__subtitle, .job-card-container__primary-description, .job-card-container__company-name, [data-testid="job-card-company"], [class*="EmployerProfile_compactEmployerName"], [class*="companyName"], [data-cy="companyNameLink"], a[href*="/company/"], a[href*="/co/"]';
    const PLACE = '[data-testid="text-location"], .job-search-card__location, .artdeco-entity-lockup__caption, .job-card-container__metadata-item, [data-testid="job-card-location"], [data-test="emp-location"], [class*="companyLocation"], [data-cy="location"]';
    const cards = [];
    const seen = new Set();
    for (const a of document.querySelectorAll(LINKS)) {
        if (cards.length >= 300) break;
        const title = clean(a.querySelector('[title]')?.getAttribute('title') || a.querySelector('span[aria-hidden="true"], h1, h2, h3')?.textContent || a.innerText || a.getAttribute('aria-label'));
        if (title.length < 4 || title.length > 160 || seen.has(a.href)) continue;
        seen.add(a.href);
        // The card is the biggest box around this link that doesn't reach into another job's.
        let card = a;
        for (let up = a.parentElement, i = 0; up && i < 10 && up !== document.body; up = up.parentElement, i++) {
            const others = new Set([...up.querySelectorAll(LINKS)].map(x => x.href.split(/[?#]/)[0]).filter(h => h !== a.href.split(/[?#]/)[0]));
            if (others.size && !/jk=/.test(a.href)) break;
            if (/jk=/.test(a.href) && up.querySelectorAll('a[data-jk], a[href*="jk="]').length > 1 && new Set([...up.querySelectorAll('a[data-jk]')].map(x => x.dataset.jk)).size > 1) break;
            card = up;
        }
        cards.push({
            href: a.href, jk: a.dataset.jk || undefined, title,
            company: clean(card.querySelector(COMPANY)?.textContent) || undefined, location: clean(card.querySelector(PLACE)?.textContent) || undefined,
            posted: card.querySelector('time')?.getAttribute('datetime') || undefined,
            lines: (card.innerText || '').split('\n').map(clean).filter(Boolean).slice(0, 14),
        });
    }
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent || '').filter(t => t.includes('JobPosting')).slice(0, 5).map(t => t.slice(0, 60_000));
    return { url: location.href, title: document.title, heading: clean(document.querySelector('h1')?.innerText), site: clean(document.querySelector('meta[property="og:site_name"]')?.content), cards, ld };
}
module.exports = { collectJobs };
