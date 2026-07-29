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
    'ii\\b',
    'iii\\b',
    'iv\\b',
    'architect',
    '10\\+ years',
    '8\\+ years',
    '7\\+ years',
    '6\\+ years',
    '5\\+ years',
    'distinguished',
];

export const DEFAULT_FILTER_PREFS: FilterPrefsInput = {
    titleIncludePatterns: [
        'software engineer',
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
        'ml intern',
        'ai intern',
        'software engineer intern',
        'engineering intern',
    ],
    titleExcludePatterns: DEFAULT_SENIORITY_EXCLUDE_PATTERNS,
    excludeSeniorityPatterns: DEFAULT_SENIORITY_EXCLUDE_PATTERNS,
    locationAllow: [
        'remote',
        'california',
        '\\bca\\b',
        'san francisco',
        'bay area',
        'los angeles',
        'san diego',
        'sacramento',
        'san jose',
        'oakland',
        'palo alto',
        'mountain view',
        'sunnyvale',
        'santa clara',
        'remote us',
        'us remote',
    ],
    remoteOnly: false,
    maxAgeDays: 14,
    minSalary: null,
};
