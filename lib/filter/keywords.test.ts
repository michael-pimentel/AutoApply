import { describe, it, expect } from 'vitest';
import { keywordsToPatterns, patternsToKeywords } from './keywords';

const INTERN_PATTERN = '\\bintern(?!al\\b|ational)';

describe('keyword <-> pattern conversion', () => {
    it('shows plain keywords unescaped and regex patterns verbatim', () => {
        expect(patternsToKeywords(['node\\.js', 'c\\+\\+', 'software engineer', INTERN_PATTERN]))
            .toEqual(['node.js', 'c++', 'software engineer', INTERN_PATTERN]);
    });

    it('escapes new plain keywords and keeps a stored regex that comes back unchanged', () => {
        expect(keywordsToPatterns(['node.js', 'c++', INTERN_PATTERN], [INTERN_PATTERN]))
            .toEqual(['node\\.js', 'c\\+\\+', INTERN_PATTERN]);
    });

    it('escapes regex-looking text the user typed if it is not already a stored pattern', () => {
        expect(keywordsToPatterns(['a|b'], [])).toEqual(['a\\|b']);
    });

    it('is a fixed point after one save, for any number of further round trips', () => {
        let patterns = keywordsToPatterns(['node.js', INTERN_PATTERN, 'swe'], [INTERN_PATTERN]);
        const first = patterns;
        for (let i = 0; i < 5; i++) {
            patterns = keywordsToPatterns(patternsToKeywords(patterns), patterns);
        }
        expect(patterns).toEqual(first);
    });

    it('drops blanks and duplicates', () => {
        expect(keywordsToPatterns(['swe', ' ', 'swe', ' swe '], [])).toEqual(['swe']);
    });
});
