// Classifies a job by role (is it a CS job, and which kind), level (intern / new grad),
// region (Modesto-209, Bay Area, ...) and salary. Pure and DB-free: the ingest gate,
// Stage 1 and the triage page all call it, so they agree on what a "CS job" is.

export type Role =
    | 'swe' | 'ml' | 'data' | 'frontend' | 'backend' | 'fullstack' | 'mobile'
    | 'devops' | 'security' | 'embedded' | 'qa' | 'it';

export type Level = 'intern' | 'newgrad' | 'unspecified';

export type Region = 'modesto209' | 'sacramento' | 'bayarea' | 'california' | 'remote';

export const ROLE_LABELS: Record<Role, string> = {
    swe: 'Software Eng',
    backend: 'Backend',
    frontend: 'Frontend',
    fullstack: 'Full Stack',
    ml: 'ML / AI',
    data: 'Data',
    mobile: 'Mobile',
    devops: 'DevOps / Cloud',
    security: 'Security',
    embedded: 'Embedded',
    qa: 'QA / Test',
    it: 'IT / Systems',
};

export const REGION_LABELS: Record<Region, string> = {
    modesto209: 'Modesto / 209',
    sacramento: 'Sacramento',
    bayarea: 'Bay Area',
    california: 'California',
    remote: 'Remote',
};

// Titles that are never CS jobs even when they contain a tech-ish word
// ("Sales Engineer, AI", "Electrical Engineer - Data Centers").
const NON_CS = new RegExp([
    'sales', 'account (executive|manager)', 'recruit', 'marketing(?! (data|analytics|engineer))', 'content creator',
    'graphic design', 'copywriter', 'mechanical', 'electrical engineer', 'civil', 'chemical', 'structural',
    'manufacturing engineer', 'process engineer', 'field service', 'technician, (hvac|electrical)', 'nurse',
    'supply chain', 'procurement', 'people partner', 'human resources', '\\bhr\\b', 'legal', 'paralegal',
    'accountant', 'accounting', 'finance(?! (engineer|data))', 'customer success', 'customer support(?! engineer)',
].join('|'), 'i');

// Order matters: the first match is the job's primary role.
const ROLE_RULES: Array<[Role, RegExp]> = [
    ['ml', /machine learning|\bml\b|\bai\b|artificial intelligence|deep learning|\bllm|computer vision|\bnlp\b|applied scientist|research (scientist|engineer)|inference/i],
    ['data', /data (engineer|scientist|science|analyst|analytics|platform|infrastructure)|analytics engineer|\betl\b|business intelligence|\bbi (developer|engineer|analyst)/i],
    ['security', /security engineer|cyber ?security|\bappsec\b|security analyst|information security|offensive security|detection engineer/i],
    ['embedded', /embedded|firmware|flight software|autonomy software|robotics software/i],
    ['mobile', /\bios\b|android|mobile (engineer|developer)|react native/i],
    ['frontend', /front[- ]?end|\bui engineer|web developer|\bweb engineer/i],
    ['fullstack', /full[- ]?stack/i],
    ['backend', /back[- ]?end|api engineer|distributed systems/i],
    ['devops', /devops|\bsre\b|site reliability|cloud (engineer|developer)|infrastructure engineer|platform engineer|release engineer|build engineer/i],
    ['qa', /\bqa\b|quality assurance engineer|test (automation )?engineer|\bsdet\b|software (development )?engineer in test|automation engineer/i],
    ['it', /\bit (support|specialist|analyst|technician|intern)|help ?desk|desktop support|service desk|system(s)? administrator|sysadmin|network (administrator|engineer|technician|analyst)|programmer analyst|systems analyst|information (technology|systems)|technical support|application(s)? (analyst|developer)|database (administrator|developer)|\bdba\b|gis (analyst|developer|technician)|erp (analyst|developer)/i],
    ['swe', /software|developer|programmer|\bswe\b|\bsde\b|forward deployed engineer|founding engineer|product engineer|solutions engineer|member of technical staff|engineer, (new grad|early career|university)|new grad engineer|(new grad|early career|junior|associate|entry[- ]level) engineer\b|engineer (i|1)\b|computer scien/i],
];

const INTERN = /\bintern(ship)?s?\b(?!al|ational)|co-?op\b|summer 20\d\d|fall 20\d\d/i;
const NEW_GRAD = /new grad|new graduate|early career|early-career|university (grad|hire)|recent grad|campus|entry[- ]level|junior|\bjr\.?\b|associate (software|engineer|developer)|graduate 20\d\d|20\d\d grad|class of 20\d\d|\b(engineer|developer|analyst) (i|1)\b|residency|apprentice/i;

export function classifyRole(title: string): Role | null {
    if (NON_CS.test(title)) return null;
    for (const [role, re] of ROLE_RULES) if (re.test(title)) return role;
    return null;
}

// Senior titles the per-user seniority patterns can miss.
const SENIOR = /vice president|\bvp\b|experienced|senior|\bsr\.?\b|staff|principal|\blead\b|manager|director|head of|architect|distinguished/i;

/** True for an entry-level-compatible CS job title: a CS role and not a senior one. */
export const isCsJob = (title: string): boolean => classifyRole(title) !== null && !SENIOR.test(title);

export function classifyLevel(title: string): Level {
    if (INTERN.test(title)) return 'intern';
    if (NEW_GRAD.test(title)) return 'newgrad';
    return 'unspecified';
}

// Cities and counties of the 209 area code (Stanislaus, San Joaquin, Merced and the foothills).
const AREA_209 = /modesto|turlock|stockton|merced|\btracy\b|manteca|\blodi\b|\bceres\b|riverbank|oakdale|patterson|livingston|atwater|escalon|\bripon\b|salida|newman|los banos|hughson|waterford|lathrop|mountain house|sonora|jamestown|angels camp|mariposa|\bdelhi\b|hilmar|gustine|denair|\bkeyes\b|french camp|stanislaus|san joaquin|central valley/i;
const SACRAMENTO = /sacramento|roseville|folsom|\bdavis\b|rancho cordova|el dorado hills|elk grove|rocklin/i;
const BAY_AREA = /san francisco|\bsf\b|oakland|berkeley|san jose|palo alto|mountain view|sunnyvale|santa clara|menlo park|redwood city|san mateo|fremont|pleasanton|livermore|cupertino|burlingame|emeryville|foster city|milpitas|walnut creek|san ramon|dublin, ca|hayward|bay area|san carlos|los gatos|campbell|santa cruz|brisbane/i;
const CALIFORNIA = /\bca\b|california|los angeles|san diego|irvine|santa monica|pasadena|culver city|el segundo|long beach|santa barbara|fresno|bakersfield|hawthorne|torrance|burbank|glendale|orange county/i;

export function classifyRegions(location: string | null, remote: boolean): Region[] {
    const loc = location ?? '';
    const out: Region[] = [];
    if (AREA_209.test(loc)) out.push('modesto209');
    if (SACRAMENTO.test(loc)) out.push('sacramento');
    if (BAY_AREA.test(loc)) out.push('bayarea');
    if (out.length || CALIFORNIA.test(loc)) out.push('california');
    if (remote || /remote|anywhere/i.test(loc)) out.push('remote');
    return out;
}

/** Pulls a yearly USD range like "$145,000 - $175,000" or "$120K–$150K" out of a description. */
export function parseSalary(text: string | null): { min: number; max: number } | null {
    if (!text) return null;
    const m = text.match(/\$\s?(\d{2,3})(?:,(\d{3})|\s?[kK])(?:\.\d+)?\s*(?:USD)?\s*(?:-|–|—|to)\s*\$?\s?(\d{2,3})(?:,(\d{3})|\s?[kK])/);
    if (!m) return null;
    const min = Number(m[1]) * 1000 + (m[2] ? Number(m[2]) : 0);
    const max = Number(m[3]) * 1000 + (m[4] ? Number(m[4]) : 0);
    // Ignore hourly rates and nonsense ranges.
    if (min < 30000 || max < min || max > 1000000) return null;
    return { min, max };
}
