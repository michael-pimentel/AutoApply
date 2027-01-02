// Which system an apply link opens. Decides whether the applier can submit it
// (Greenhouse, Lever, Ashby: no account needed) or it goes on your manual list.

export type ApplyAts =
    | 'GREENHOUSE' | 'LEVER' | 'ASHBY'
    | 'SMARTRECRUITERS' | 'RECRUITEE' | 'WORKDAY' | 'ICIMS' | 'TALEO'
    | 'SUCCESSFACTORS' | 'ORACLE' | 'JOBVITE' | 'WORKABLE' | 'NEOGOV' | 'OTHER';

const RULES: Array<[ApplyAts, RegExp]> = [
    ['GREENHOUSE', /(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io|[?&]gh_jid=/i],
    ['LEVER', /jobs\.(?:eu\.)?lever\.co/i],
    ['ASHBY', /jobs\.ashbyhq\.com/i],
    ['SMARTRECRUITERS', /smartrecruiters\.com/i],
    ['RECRUITEE', /\.recruitee\.com/i],
    ['WORKDAY', /myworkdayjobs\.com|myworkdaysite\.com|\.wd\d+\./i],
    ['ICIMS', /icims\.com/i],
    ['TALEO', /taleo\.net/i],
    ['SUCCESSFACTORS', /successfactors\.|jobs\.sap\.com|career\d*\.sapsf/i],
    ['ORACLE', /oraclecloud\.com\/hcmUI/i],
    ['JOBVITE', /jobvite\.com/i],
    ['WORKABLE', /apply\.workable\.com/i],
    ['NEOGOV', /governmentjobs\.com|schooljobs\.com/i],
];

export function detectApplyAts(url: string): ApplyAts {
    for (const [ats, re] of RULES) if (re.test(url)) return ats;
    return 'OTHER';
}

/** Systems the applier fills and submits by itself. */
export const AUTO_APPLY_ATS: ReadonlySet<string> = new Set(['GREENHOUSE', 'LEVER', 'ASHBY']);

export function canAutoApply(applyAts: string | null | undefined): boolean {
    return !!applyAts && AUTO_APPLY_ATS.has(applyAts);
}
