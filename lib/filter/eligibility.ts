/**
 * Who a posting is for. Used so the job list can show only roles someone who has already
 * graduated, with a bachelor's and little experience, can actually apply to.
 */
import { decodeNumbered } from './experience';
import { needsActiveClearance } from './relevance';

export type Level = 'internship' | 'newgrad' | 'entry' | 'unstated' | 'experienced';
export type Field = 'software' | 'ai' | 'data' | 'embedded' | 'infra' | 'security' | 'it' | 'other';

const SAYS_NEW_GRAD = /new\s*(college\s*)?grad|\bgraduate\b|early[\s-]careers?|\buniversity\b|campus|entry[\s-]level/i;
const SAYS_JUNIOR = /\bjunior\b|\bjr\b|\bassociate\b|\b(?:engineer|developer|programmer|analyst|scientist|swe|sde)[\s,-]+(?:i|1|l1)\b(?!\s*[-/&]\s*(?:ii|2|iii|3|4))/i;
const SAYS_LEVEL_TWO = /\b(?:engineer|developer|programmer|analyst|scientist|administrator|swe|sde)[\s,-]+(?:ii|iii|l?[23])\b(?!\s*[-–]?\s*(?:months?|weeks?|positions?))/i;

export function levelOf(j: { title: string; category: string | null; minYears: number | null }): Level {
    if (j.category === 'internship') return 'internship';
    if (SAYS_NEW_GRAD.test(j.title)) return 'newgrad';
    // The feeds call plenty of jobs "new grad" that ask for 2+ years once you read them.
    if (j.minYears != null && j.minYears >= 2) return 'experienced';
    // "Software Engineer 2" is one promotion in, unless the posting says newcomers are fine.
    if (SAYS_LEVEL_TWO.test(j.title) && j.minYears == null) return 'experienced';
    if (j.category === 'newgrad' && !SAYS_JUNIOR.test(j.title)) return 'newgrad';
    if (j.minYears != null || SAYS_JUNIOR.test(j.title)) return 'entry';
    return 'unstated';
}

const ENROLLED = /\b(currently|actively|presently)\s+(be\s+)?(enrolled|pursuing|attending|working (towards?|on) an?)|\b(must|should) be (a |an )?((current|full[- ]time|active) )*(enrolled|student)|\benrolled (in|at) (an? |your )?(\w+[ -]){0,3}(accredited|undergraduate|bachelor|college|university|degree|program)|\breturning to (school|campus|university|college|an? (academic|degree|accredited))|\brising (junior|senior)s?\b|\bpursuing (a|an|your|their) (\w+ )?(bachelor|b\.?s\b|undergraduate|degree|master|advanced)|\bexpected (graduation|to graduate)|\bgraduating (in|between|after)\b|\bgraduation date (of|between|in)\b|\bcurrent (\w+ )?student\b|\ban? (ph\.?d\.?|master['’]?s) (student|candidate)\b/i;
const GRADUATES_TOO = /recent(ly)? (college |university )?grad|new grad|have (recently )?(graduated|(completed|earned|obtained) (a|an|your|their) )|\bor (have |has )?(recently )?(completed|graduated|earned|hold|possess)|(completed|graduated|earned|obtained|hold|possess|have)( a[^.]{0,40})? or (are |is )?(currently|actively|pursuing|enrolled|working)/i;

/** The posting only takes people who are still in school. */
export function studentsOnly(raw: string | null | undefined): boolean {
    if (!raw) return false;
    const text = decodeNumbered(raw);
    const hit = text.match(ENROLLED);
    if (!hit) return false;
    const around = text.slice(Math.max(0, hit.index! - 160), hit.index! + hit[0].length + 160);
    return !GRADUATES_TOO.test(around);
}

const SEASON_START: Record<string, number> = { winter: 0, spring: 0, summer: 5, fall: 8 };

/** "Summer 2027" and the like, from the feed or the title. */
export function termsOf(title: string, terms: string[]): string[] {
    terms = terms.filter(t => /20\d\d/.test(t));
    if (terms.length) return terms;
    const m = title.match(/\b(winter|spring|summer|fall|autumn)\s*(?:of\s*)?['’]?(20\d\d|\d\d)\b/i) ?? title.match(/\b(20\d\d)\s+(winter|spring|summer|fall|autumn)\b/i);
    if (!m) return [];
    const [season, year] = /\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
    const s = season.toLowerCase() === 'autumn' ? 'fall' : season.toLowerCase();
    return [`${s[0].toUpperCase()}${s.slice(1)} ${year.length === 2 ? `20${year}` : year}`];
}

/** Every listed term started more than a month ago. */
export function termIsOver(terms: string[], now = new Date()): boolean {
    const starts = terms.flatMap(t => {
        const m = t.match(/(winter|spring|summer|fall)\s+(20\d\d)/i);
        return m ? [new Date(Number(m[2]), SEASON_START[m[1].toLowerCase()] + 1, 1)] : [];
    });
    return starts.length > 0 && starts.length === terms.length && starts.every(s => s < now);
}

/** Why you can't apply, or null when nothing in the posting rules you out. */
export function ruledOutBy(j: { title: string; studentsOnly: boolean; degrees: string[] }, graduated: boolean): string | null {
    if (graduated && j.studentsOnly) return 'Current students only';
    if (j.degrees.length && !j.degrees.some(d => /bachelor|associate/i.test(d))) return `Needs a ${/master/i.test(j.degrees.join()) ? 'master’s' : 'PhD'}`;
    if (/\(\s*(ms|m\.s\.|master'?s?|phd)\s*\)|master'?s (intern|student|graduate)|\bmba\b/i.test(j.title)) return 'Needs a graduate degree';
    if (needsActiveClearance(j.title)) return 'Needs an active clearance';
    return null;
}

const FIELDS: Array<[Field, RegExp]> = [
    ['security', /security|cyber|infosec|cryptograph/i],
    ['ai', /machine learning|deep learning|\bml\b|\bai\b|\bai[/-]|\bllm|\bnlp\b|computer vision|artificial intelligence|generative|perception/i],
    ['embedded', /embedded|firmware|robot|autonom|kernel|fpga|flight software|controls/i],
    ['infra', /devops|\bsre\b|reliability|cloud|infrastructure|platform|network|systems? (engineer|administrator)|linux/i],
    ['data', /\bdata\b|analytics|\bsql\b|database|quant|business intelligence|\bbi\b|statistic/i],
    ['software', /software|developer|programm|full[\s-]?stack|front[\s-]?end|back[\s-]?end|\bswe\b|\bsde\b|\bweb\b|mobile|\bios\b|android|application|\bqa\b|test|automation/i],
    ['it', /\bit\b|information technology|technical support|help ?desk|systems? analyst|technology/i],
];

export function fieldOf(title: string): Field {
    return FIELDS.find(([, re]) => re.test(title))?.[0] ?? 'other';
}
