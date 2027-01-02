// Decides whether a raw ATS location string ("San Jose, CA", "Remote - US",
// "Bengaluru, IN", "Hybrid in London") refers to somewhere in the United States.
//
// Why not a regex allow-list: two-letter state codes collide with ISO country codes
// (IN = India, DE = Germany, IL = Israel, CO = Colombia, CA = Canada, ...), so a
// pattern like \bin\b accepts "Bengaluru, IN" and even "Hybrid in London". This
// classifier checks explicit country signals first, then only trusts a colliding
// state code when the city in front of it isn't a known foreign city.

export const US_STATES: Record<string, string> = {
    AL: 'alabama', AK: 'alaska', AZ: 'arizona', AR: 'arkansas', CA: 'california',
    CO: 'colorado', CT: 'connecticut', DE: 'delaware', FL: 'florida', GA: 'georgia',
    HI: 'hawaii', ID: 'idaho', IL: 'illinois', IN: 'indiana', IA: 'iowa', KS: 'kansas',
    KY: 'kentucky', LA: 'louisiana', ME: 'maine', MD: 'maryland', MA: 'massachusetts',
    MI: 'michigan', MN: 'minnesota', MS: 'mississippi', MO: 'missouri', MT: 'montana',
    NE: 'nebraska', NV: 'nevada', NH: 'new hampshire', NJ: 'new jersey', NM: 'new mexico',
    NY: 'new york', NC: 'north carolina', ND: 'north dakota', OH: 'ohio', OK: 'oklahoma',
    OR: 'oregon', PA: 'pennsylvania', RI: 'rhode island', SC: 'south carolina',
    SD: 'south dakota', TN: 'tennessee', TX: 'texas', UT: 'utah', VT: 'vermont',
    VA: 'virginia', WA: 'washington', WV: 'west virginia', WI: 'wisconsin', WY: 'wyoming',
    DC: 'district of columbia', PR: 'puerto rico',
};

// State codes that are also ISO 3166 country codes -- "City, XX" with one of these is
// ambiguous, so the city decides.
const COLLIDING_STATE_CODES = new Set([
    'AL', 'AR', 'AZ', 'CA', 'CO', 'DE', 'GA', 'ID', 'IL', 'IN', 'KY', 'LA', 'MA', 'MD',
    'ME', 'MN', 'MO', 'MS', 'MT', 'NC', 'NE', 'PA', 'PR', 'SC', 'SD', 'TN', 'VA',
]);

const CANADIAN_PROVINCE_CODES = new Set(['ON', 'QC', 'BC', 'AB', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE', 'YT', 'NT', 'NU']);

// Country and region names. Deliberately omits names shared with US states or common
// US towns (Georgia, Jordan, Lebanon, Panama, Peru) -- those would reject real US jobs.
// "(?<!new )" keeps New Mexico / New England from reading as Mexico / England.
const FOREIGN_REGION_PATTERNS: RegExp[] = [
    'canada', '(?<!new )mexico', 'brazil', 'brasil', 'argentina', 'colombia', 'chile', 'uruguay',
    'costa rica', 'united kingdom', 'uk', 'great britain', '(?<!new )england', 'scotland', 'wales',
    'ireland', 'france', 'germany', 'deutschland', 'spain', 'portugal', 'italy', 'netherlands',
    'belgium', 'switzerland', 'austria', 'poland', 'czech republic', 'czechia', 'romania',
    'hungary', 'greece', 'sweden', 'norway', 'denmark', 'finland', 'estonia', 'latvia',
    'lithuania', 'ukraine', 'serbia', 'croatia', 'bulgaria', 'turkey', 'türkiye', 'israel',
    'uae', 'united arab emirates', 'saudi arabia', 'egypt', 'south africa', 'nigeria', 'kenya',
    'india', 'pakistan', 'bangladesh', 'sri lanka', 'china', 'hong kong', 'taiwan', 'japan',
    'south korea', 'korea', 'singapore', 'malaysia', 'indonesia', 'philippines', 'vietnam',
    'thailand', 'australia', 'new zealand', 'morocco', 'tunisia', 'ghana', 'ethiopia',
    'qatar', 'kuwait', 'bahrain', 'oman', 'luxembourg', 'iceland', 'slovakia', 'slovenia',
    'cyprus', 'malta', 'armenia', 'kazakhstan', 'russia', 'belarus', 'moldova',
    'emea', 'apac', 'latam', 'latin america', 'south america', 'central america', 'europe', 'asia',
].map(name => new RegExp(`(?:^|[^\\p{L}])${name}(?![\\p{L}])`, 'iu'));

// Major non-US tech-hub cities that show up with a bare (colliding) country code,
// e.g. "Bengaluru, IN". Excludes names that are also notable US cities (Cambridge,
// Vienna, Athens, Rome, Reading, Richmond) so "Cambridge, MA" etc. still pass.
const FOREIGN_CITIES = [
    'bengaluru', 'bangalore', 'hyderabad', 'pune', 'mumbai', 'chennai', 'new delhi', 'delhi',
    'gurgaon', 'gurugram', 'noida', 'kolkata', 'ahmedabad', 'kochi', 'jaipur', 'chandigarh',
    'berlin', 'munich', 'münchen', 'hamburg', 'frankfurt', 'cologne', 'köln', 'stuttgart',
    'düsseldorf', 'dusseldorf', 'tel aviv', 'tel-aviv', 'jerusalem', 'haifa', 'herzliya',
    'raanana', "ra'anana", 'petah tikva', 'bogota', 'bogotá', 'medellin', 'medellín',
    'toronto', 'vancouver', 'montreal', 'montréal', 'ottawa', 'calgary', 'edmonton',
    'waterloo', 'kitchener', 'mississauga', 'winnipeg', 'london', 'edinburgh', 'glasgow',
    'belfast', 'dublin', 'cork', 'galway', 'paris', 'amsterdam', 'madrid', 'barcelona',
    'lisbon', 'warsaw', 'krakow', 'kraków', 'wroclaw', 'wrocław', 'prague', 'bucharest',
    'budapest', 'zurich', 'zürich', 'geneva', 'stockholm', 'copenhagen', 'oslo', 'helsinki',
    'tallinn', 'milan', 'brussels', 'kyiv', 'kiev', 'lviv', 'belgrade', 'sofia', 'istanbul',
    'singapore', 'tokyo', 'osaka', 'seoul', 'beijing', 'shanghai', 'shenzhen', 'hangzhou',
    'taipei', 'manila', 'jakarta', 'kuala lumpur', 'bangkok', 'ho chi minh', 'hanoi',
    'sydney', 'melbourne', 'brisbane', 'auckland', 'dubai', 'abu dhabi', 'riyadh', 'cairo',
    'lagos', 'nairobi', 'cape town', 'johannesburg', 'karachi', 'lahore', 'islamabad',
    'dhaka', 'colombo', 'mexico city', 'cdmx', 'guadalajara', 'monterrey', 'sao paulo',
    'são paulo', 'rio de janeiro', 'buenos aires', 'santiago', 'montevideo',
];
const FOREIGN_CITY_RE = new RegExp(`(?:^|[^\\p{L}])(?:${FOREIGN_CITIES.join('|')})(?![\\p{L}])`, 'iu');

// Well-known US cities that often appear without a state ("Seattle", "NYC").
const US_CITIES = [
    'san francisco', 'bay area', 'silicon valley', 'nyc', 'new york city', 'manhattan',
    'brooklyn', 'seattle', 'boston', 'austin', 'chicago', 'los angeles', 'san diego',
    'denver', 'atlanta', 'miami', 'dallas', 'houston', 'philadelphia', 'pittsburgh',
    'portland', 'salt lake city', 'washington dc', 'washington d.c.', 'palo alto',
    'mountain view', 'menlo park', 'sunnyvale', 'san jose', 'santa clara', 'redwood city',
    'cupertino', 'oakland', 'berkeley', 'irvine', 'santa monica', 'phoenix', 'minneapolis',
    'detroit', 'raleigh', 'durham', 'nashville', 'ann arbor', 'boulder', 'baltimore',
    'st. louis', 'saint louis', 'kansas city', 'charlotte', 'orlando', 'tampa', 'las vegas',
    'sacramento', 'san antonio', 'jersey city', 'hoboken', 'reston', 'mclean', 'bellevue',
    'redmond', 'kirkland', 'columbus',
];
const US_CITY_RE = new RegExp(`(?:^|[^\\p{L}])(?:${US_CITIES.map(c => c.replace(/\./g, '\\.')).join('|')})(?![\\p{L}])`, 'iu');
const US_STATE_NAME_RE = new RegExp(`(?:^|[^\\p{L}])(?:${Object.values(US_STATES).join('|')})(?![\\p{L}])`, 'iu');

// "US" must be uppercase so the English word "us" ("join us in London") doesn't count.
const US_COUNTRY_RE = /\bunited states\b|\bu\.s\.a?\.?|\busa\b|\bamericas\b|\bnorth america\b/i;
const US_UPPER_RE = /(?:^|[^A-Za-z])US(?![A-Za-z])/;

const REMOTE_ANYWHERE_RE = /\b(remote|anywhere|worldwide|global|distributed)\b/i;

/** Splits "San Francisco, CA; London, UK" / "NYC | Remote" / "Austin, TX or Remote" into alternatives.
 *  " or " / " and " are matched lowercase only, so the Oregon code in "Portland, OR" is never a separator. */
function splitAlternatives(location: string): string[] {
    return location
        .split(/\s*(?:;|\||•|\n|\s\/\s|&)\s*/)
        .flatMap(s => s.split(/\s+(?:or|and)\s+/))
        .map(s => s.trim())
        .filter(Boolean);
}

type Verdict = 'us' | 'foreign' | 'unknown';

function classifyOne(raw: string): Verdict {
    const text = raw.trim();
    if (!text) return 'unknown';

    if (US_COUNTRY_RE.test(text) || US_UPPER_RE.test(text)) return 'us';
    if (FOREIGN_REGION_PATTERNS.some(re => re.test(text))) return 'foreign';

    // Structured "City, XX" / "City, Region, XX".
    const segments = text.split(',').map(s => s.trim()).filter(Boolean);
    if (segments.length >= 2) {
        const code = segments[1].toUpperCase();
        if (CANADIAN_PROVINCE_CODES.has(code)) return 'foreign';
        if (code in US_STATES) {
            if (COLLIDING_STATE_CODES.has(code) && FOREIGN_CITY_RE.test(segments[0])) return 'foreign';
            return 'us';
        }
        // "City, Region, XX" where Region isn't a US state: XX is a country code (US was
        // already handled above), e.g. "Sydney, NSW, AU".
        const last = segments[segments.length - 1];
        if (segments.length >= 3 && /^[A-Za-z]{2}$/.test(last)) return 'foreign';
    }

    // US names beat foreign cities so a list like "New York, San Francisco, London"
    // counts as having a US option.
    if (US_STATE_NAME_RE.test(text) || US_CITY_RE.test(text)) return 'us';
    if (FOREIGN_CITY_RE.test(text)) return 'foreign';
    return 'unknown';
}

/**
 * True when the location is in the US. `remote` is the ATS's own remote flag: a
 * remote job whose location names no country at all ("Remote", "Anywhere", or blank)
 * is accepted, but "Remote - Canada" is not.
 */
export function isUsLocation(location: string | null | undefined, remote = false): boolean {
    const text = (location ?? '').trim();
    if (!text) return remote;

    const verdicts = splitAlternatives(text).map(classifyOne);
    if (verdicts.includes('us')) return true;
    if (verdicts.includes('foreign')) return false;
    return remote || REMOTE_ANYWHERE_RE.test(text);
}

const STATE_BY_NAME = new Map(Object.entries(US_STATES).map(([code, name]) => [name, code]));
const STATE_NAMES_RE = new RegExp(`\\b(?:${[...STATE_BY_NAME.keys()].sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi');
const CITY_STATES: Array<[RegExp, string]> = [
    [/san francisco|bay area|silicon valley|los angeles|san diego|palo alto|mountain view|menlo park|sunnyvale|san jose|santa clara|redwood city|cupertino|oakland|berkeley|irvine|santa monica|sacramento/i, 'CA'],
    [/\bnyc\b|new york city|manhattan|brooklyn/i, 'NY'], [/seattle|bellevue|redmond|kirkland/i, 'WA'], [/boston/i, 'MA'],
    [/austin|dallas|houston|san antonio/i, 'TX'], [/chicago/i, 'IL'], [/denver|boulder/i, 'CO'], [/atlanta/i, 'GA'],
    [/miami|orlando|tampa/i, 'FL'], [/philadelphia|pittsburgh/i, 'PA'], [/washington,? d\.?c/i, 'DC'],
];

/** US state codes a location string mentions. */
export function statesIn(location: string | null | undefined): string[] {
    if (!location) return [];
    const found = new Set<string>();
    for (const m of location.matchAll(/(?:,|^|;|-|\()\s*([A-Z]{2})\b/g)) if (m[1] in US_STATES) found.add(m[1]);
    const text = location.replace(/washington,?\s*d\.?c\.?/gi, () => { found.add('DC'); return ''; }).replace(/new york,\s*ny/gi, '');
    for (const m of text.matchAll(STATE_NAMES_RE)) found.add(STATE_BY_NAME.get(m[0].toLowerCase())!);
    if (!found.size) for (const [re, code] of CITY_STATES) if (re.test(location)) found.add(code);
    return [...found];
}
