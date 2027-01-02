/**
 * Years of experience a posting asks for: the lower bound of the first "N years ...
 * experience" in the description ("0-2 years" -> 0, "5+ years" -> 5). Null when it
 * doesn't say. The first mention is nearly always the headline requirement; later ones
 * are per-skill or "nice to have".
 */
const YEARS = /(?<![\d.$-])(\d{1,2})\s*(?:\+|plus|or more)?\s*(?:(?:-|–|—|to)\s*\d{1,2}\s*\+?\s*)?(?:years?|yrs?)\b['’]?/gi;
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
/** "three (3) years", "two or more years", "two to four years" -> digits. */
const SPELLED = /\b(one|two|three|four|five|six|seven|eight|nine|ten)\b(?:\s*\(\d{1,2}\+?\))?(?=\s*(?:\+|plus|or more|to|-|–|years?|yrs?))/gi;
/** Says outright that new graduates are welcome. */
const NEW_GRADS_WELCOME = /\b(recent|new) (college |university )?grad(uate)?s? (are |is )?(welcome|encouraged|may apply|preferred)|no (prior |previous |professional )?(work )?experience (is )?(required|necessary|needed)|this is an? entry[- ]level/i;

/** "1&#43; years" -> "1+ years": some systems leave numbered entities in their text. */
export const decodeNumbered = (s: string) => s.replace(/&#(\d{2,5});/g, (_, n) => String.fromCharCode(Number(n))).replace(/&nbsp;|\u00a0/g, ' ');
/** "Bachelor's degree; OR 2+ years ...": the years are for people without the degree. */
const INSTEAD_OF_DEGREE = /\b(degree|bachelor['’]?s?|b\.?s\.?|discipline|field)\b[^.]{0,80}[;,\s]or\s+(?:at least\s+|a minimum of\s+)?$/i;

export function minYearsRequired(raw: string | null | undefined): number | null {
    if (!raw) return null;
    const text = decodeNumbered(raw).replace(SPELLED, w => String(WORDS[w.toLowerCase().match(/^[a-z]+/)![0]]));
    for (const m of text.matchAll(YEARS)) {
        const n = Number(m[1]);
        if (n > 20) continue; // "for 40 years, we've..."
        const after = text.slice(m.index + m[0].length, m.index + m[0].length + 90);
        const before = text.slice(Math.max(0, m.index - 60), m.index);
        if (!/experience|professional|industry|building|developing|writing|programming|working|software|engineering|hands[- ]on/i.test(after) && !/experience|minimum|at least/i.test(before)) continue;
        if (INSTEAD_OF_DEGREE.test(text.slice(Math.max(0, m.index - 140), m.index))) continue;
        // Company history, age limits, benefits.
        if (/\b(founded|our team|over the (past|last)|in the (past|last)|we have|we've|combined|vest\w*|within|graduat\w*)\b[^.]*$/i.test(before) || /^\s*(old|of age|ago|combined)\b/i.test(after)) continue;
        return n;
    }
    return NEW_GRADS_WELCOME.test(text) ? 0 : null;
}
