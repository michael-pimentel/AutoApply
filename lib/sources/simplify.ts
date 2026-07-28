import { detectAllAtsInText } from '../ats/detect';
import { USER_AGENT } from '../ats/http';
import type { CompanySource, SeedToken } from './types';

const README_URLS = [
    'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/README.md',
    'https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/README.md',
];

async function fetchReadme(url: string): Promise<string> {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
    return res.text();
}

async function fetchTokens(): Promise<SeedToken[]> {
    const tokens: SeedToken[] = [];

    for (const url of README_URLS) {
        const text = await fetchReadme(url);
        // detectAllAtsInText already excludes the boards.greenhouse.io/embed/job_app
        // shape (its "token" is a numeric job id, not a board slug) -- that lives in
        // lib/ats/detect.ts so every source gets it for free, not just this one.
        for (const detected of detectAllAtsInText(text)) {
            tokens.push({
                provider: detected.ats,
                token: detected.token,
                // The READMEs give us a company's job listing, not a clean display
                // name -- the seeder falls back to humanizing the token instead.
                companyName: null,
                sourceUrl: url,
            });
        }
    }

    return tokens;
}

export const simplifySource: CompanySource = {
    name: 'SimplifyJobs',
    fetch: fetchTokens,
};
