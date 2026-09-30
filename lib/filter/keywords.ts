import { escapeRegExp } from './stage1';

// The triage page edits titleIncludePatterns as a comma-separated keyword list. Stored
// patterns are regexes, so the round trip has to be lossless: a plain keyword is shown
// unescaped ("node.js", stored as "node\.js"), and a real regex pattern such as the
// default "\bintern(?!al\b|ational)" is shown verbatim and passed back through
// untouched. Without this, every save re-escaped whatever the page displayed --
// "node.js" grew another backslash per save, and the intern pattern turned into a
// literal string that could never match a title.

const ESCAPED_CHAR = /\\([.*+?^${}()|[\]\\])/g;

function unescapeRegExp(pattern: string): string {
    return pattern.replace(ESCAPED_CHAR, '$1');
}

/** True when the pattern is exactly escapeRegExp(someLiteral), i.e. a plain keyword. */
function isEscapedLiteral(pattern: string): boolean {
    return escapeRegExp(unescapeRegExp(pattern)) === pattern;
}

/** Stored patterns -> what the keyword box shows. */
export function patternsToKeywords(patterns: string[]): string[] {
    return patterns.map(p => (isEscapedLiteral(p) ? unescapeRegExp(p) : p));
}

/**
 * What the keyword box sent -> patterns to store. A keyword identical to a currently
 * stored regex pattern came back from patternsToKeywords() verbatim, so it's kept as
 * that regex; anything else is a plain keyword and gets escaped. Duplicates collapse.
 */
export function keywordsToPatterns(keywords: string[], currentPatterns: string[]): string[] {
    const currentRegexes = new Set(currentPatterns.filter(p => !isEscapedLiteral(p)));
    const out: string[] = [];
    for (const raw of keywords) {
        const keyword = raw.trim();
        if (!keyword) continue;
        const pattern = currentRegexes.has(keyword) ? keyword : escapeRegExp(keyword);
        if (!out.includes(pattern)) out.push(pattern);
    }
    return out;
}
