import { ScrapedJob } from './scraper-base';

interface WorkdayBoard {
    tenant: string;      // subdomain, e.g. "nvidia"
    version: number;     // wd version, e.g. 5
    careerSite: string;  // path segment, e.g. "NVIDIAExternalCareerSite"
    displayName: string; // human-readable company name
}

interface WorkdayJobPosting {
    title: string;
    externalPath: string;      // e.g. "/job/CA/Intern_R123"
    locationsText?: string;
    postedOn?: string;
    bulletFields?: string[];
    jobReqId?: string;
}

interface WorkdayResponse {
    total: number;
    jobPostings: WorkdayJobPosting[];
}

const BOARDS: WorkdayBoard[] = [
    { tenant: 'nvidia',     version: 5,  careerSite: 'NVIDIAExternalCareerSite',  displayName: 'NVIDIA'      },
    { tenant: 'intel',      version: 1,  careerSite: 'External',                  displayName: 'Intel'       },
    { tenant: 'amd',        version: 1,  careerSite: 'External',                  displayName: 'AMD'         },
    { tenant: 'qualcomm',   version: 5,  careerSite: 'External',                  displayName: 'Qualcomm'    },
    { tenant: 'bloomberg',  version: 1,  careerSite: 'careers',                   displayName: 'Bloomberg'   },
    { tenant: 'salesforce', version: 12, careerSite: 'External_Career_Site',      displayName: 'Salesforce'  },
    { tenant: 'oracle',     version: 1,  careerSite: 'OracleCareers',             displayName: 'Oracle'      },
    { tenant: 'tesla',      version: 1,  careerSite: 'CorporateCareers',          displayName: 'Tesla'       },
    { tenant: 'uber',       version: 5,  careerSite: 'ATG_UberCareers',           displayName: 'Uber'        },
    { tenant: 'twilio',     version: 5,  careerSite: 'Twilio',                    displayName: 'Twilio'      },
    { tenant: 'workiva',    version: 5,  careerSite: 'Workiva',                   displayName: 'Workiva'     },
    { tenant: 'pagerduty',  version: 5,  careerSite: 'Careers',                   displayName: 'PagerDuty'   },
    { tenant: 'box',        version: 5,  careerSite: 'BoxExternalCareers',        displayName: 'Box'         },
];

const INTERN_KEYWORDS = ['intern', 'internship', 'co-op', 'coop', 'student'];
const ROLE_KEYWORDS   = ['software', 'swe', 'engineer', 'developer', 'full stack', 'backend', 'frontend', 'web'];
const NON_US = [
    // Europe
    'uk', 'united kingdom', 'london', 'germany', 'berlin', 'munich',
    'france', 'paris', 'netherlands', 'amsterdam', 'ireland', 'dublin',
    'sweden', 'stockholm', 'finland', 'helsinki', 'norway', 'denmark',
    'switzerland', 'zurich', 'poland', 'warsaw', 'spain', 'barcelona',
    'madrid', 'italy', 'rome', 'milan', 'portugal', 'lisbon', 'belgium',
    // Asia-Pacific
    'india', 'bangalore', 'hyderabad', 'pune', 'chennai', 'mumbai',
    'china', 'beijing', 'shanghai', 'shenzhen', 'taiwan', 'taipei',
    'japan', 'tokyo', 'singapore', 'malaysia', 'penang', 'kuala lumpur',
    'south korea', 'seoul', 'australia', 'sydney', 'melbourne', 'thailand',
    'bangkok', 'vietnam', 'philippines', 'manila', 'indonesia',
    // Canada
    'canada', 'toronto', 'vancouver', 'montreal', 'calgary', 'ottawa',
    // LATAM / Other
    'brazil', 'argentina', 'colombia', 'mexico', 'israel', 'tel aviv',
    // Remote qualifiers
    'remote - emea', 'remote - apac', 'remote - latam',
];

export class WorkdayScraper {
    private userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

    async scrapeAll(): Promise<ScrapedJob[]> {
        const all: ScrapedJob[] = [];
        for (const board of BOARDS) {
            try {
                const jobs = await this.scrapeBoard(board);
                all.push(...jobs);
                if (jobs.length > 0) {
                    console.log(`  Workday ${board.displayName}: ${jobs.length} jobs`);
                }
            } catch (e) {
                console.error(`  Workday ${board.displayName} failed:`, e);
            }
        }
        return all;
    }

    async scrapeBoard(board: WorkdayBoard): Promise<ScrapedJob[]> {
        const baseUrl = `https://${board.tenant}.wd${board.version}.myworkdayjobs.com`;
        const apiUrl  = `${baseUrl}/wday/cxs/${board.tenant}/${board.careerSite}/jobs`;

        const jobs: ScrapedJob[] = [];
        let offset = 0;
        const limit = 20;

        while (true) {
            const body = JSON.stringify({
                appliedFacets: {},
                limit,
                offset,
                searchText: 'intern',
            });

            let data: WorkdayResponse;
            try {
                const res = await fetch(apiUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'User-Agent': this.userAgent,
                    },
                    body,
                });

                if (!res.ok) break;
                data = await res.json() as WorkdayResponse;
            } catch {
                break;
            }

            if (!data.jobPostings?.length) break;

            for (const posting of data.jobPostings) {
                if (!this.isRelevant(posting.title)) continue;
                const location = posting.locationsText ?? '';
                if (this.isNonUS(location, posting.externalPath)) continue;

                const applyUrl = `${baseUrl}/en-US/${board.careerSite}${posting.externalPath}`;
                const externalId = posting.externalPath.split('_').pop() ?? posting.externalPath;

                jobs.push({
                    title: posting.title,
                    company: board.displayName,
                    location: location || 'US',
                    description: `${posting.title} internship at ${board.displayName}. Location: ${location || 'US'}. Apply at the link below.`,
                    applyUrl,
                    source: 'workday',
                    externalId: `${board.tenant}-${externalId}`,
                });
            }

            offset += limit;
            if (offset >= data.total) break;

            // Rate limit
            await new Promise(r => setTimeout(r, 300));
        }

        return jobs;
    }

    private isRelevant(title: string): boolean {
        const t = title.toLowerCase();
        return INTERN_KEYWORDS.some(k => t.includes(k)) && ROLE_KEYWORDS.some(k => t.includes(k));
    }

    private isNonUS(location: string, externalPath?: string): boolean {
        const l = location.toLowerCase();
        const p = (externalPath ?? '').toLowerCase().replace(/-/g, ' ');
        return NON_US.some(c => l.includes(c) || p.includes(c));
    }
}

export { BOARDS as WORKDAY_BOARDS };
