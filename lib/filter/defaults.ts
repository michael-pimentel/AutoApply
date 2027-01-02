import type { FilterPrefsInput } from './types';

// Every pattern below is compiled as a case-insensitive regex (new RegExp(p, 'i')), not
// matched as plain text -- that's why the exclude lists use \b, \., \+ etc. Two entries
// got a word-boundary fix on top of what was specified: bare "ca" and "vp" would
// otherwise match as *substrings* of unrelated words ("ca" inside "Chicago", "vp" is
// less risky but treated the same way for consistency) -- \bca\b / \bvp\b avoid that.
// Everything else here is seeded verbatim.

export const DEFAULT_SENIORITY_EXCLUDE_PATTERNS: string[] = [
    'senior',
    'sr\\.?\\b',
    'staff',
    'principal',
    'lead',
    'manager',
    'director',
    '\\bvp\\b',
    'head of',
    // Level II+ -- but "I/II" (government "hire at either level") stays in.
    '(?<!\\bi/)\\bii\\b',
    'iii\\b',
    'iv\\b',
    '\\s(v|vi)\\s*($|[,(])',
    'architect',
    '10\\+ years',
    '8\\+ years',
    '7\\+ years',
    '6\\+ years',
    '5\\+ years',
    'distinguished',
    // Need a PhD -- not a fit for a B.S. new grad.
    'post-?doc',
    'postdoctoral',
    '\\bph\\.?d\\b',
    'doctoral',
];

export const DEFAULT_FILTER_PREFS: FilterPrefsInput = {
    titleIncludePatterns: [
        'software engineer',
        'software developer',
        'software development engineer',
        '\\bdeveloper\\b',
        'programmer',
        'computer scientist',
        'data scientist',
        'research engineer',
        'swe',
        'new grad',
        'new graduate',
        'entry level',
        'entry-level',
        'junior',
        'associate engineer',
        'ml engineer',
        'machine learning',
        'ai engineer',
        'data engineer',
        'backend',
        'full stack',
        'fullstack',
        'front end',
        'frontend',
        // Catches "Intern"/"Internship"/"Interns" anywhere in the title without
        // false-matching "International"/"Internal", which also start with the literal
        // substring "intern".
        '\\bintern(?!al\\b|ational)',
    ],
    titleExcludePatterns: [
        ...DEFAULT_SENIORITY_EXCLUDE_PATTERNS,
        // Engineering disciplines that aren't software.
        '\\b(geotechnical|civil|structural|mechanical|chemical|process|manufacturing|field service|hvac|electrical|environmental|mining|petroleum)\\s+engineer',
    ],
    excludeSeniorityPatterns: DEFAULT_SENIORITY_EXCLUDE_PATTERNS,
    // Location is decided by isUsLocation() (lib/filter/location.ts) when usOnly is on;
    // locationAllow is only for extra regex allow-patterns on top of that.
    locationAllow: [],
    usOnly: true,
    remoteOnly: false,
    maxAgeDays: 14,
    minSalary: null,
};
