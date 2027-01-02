/**
 * Is this title a software / data / IT role at all? The title filter's early-career
 * patterns ("intern", "new grad", "junior", "entry level") match any field, so an HR
 * internship passes it. This is the second half of that check.
 */
const TECH = /software|developer|develop?ment engineer|programm(er|ing)|\bswe\b|\bsde\b|\bsdet\b|full[\s-]?stack|front[\s-]?end|back[\s-]?end|\bweb\b|mobile|\bios\b|android|\bdata\b|analytics|machine learning|deep learning|\bml\b|\bai\b|\bllm|\bnlp\b|computer|computing|comput(ational)?\b|algorithm|quant|cloud|devops|\bsre\b|reliability engineer|infrastructure|platform|cyber|security engineer|information (technology|systems|security)|\bit\b|network engineer|systems? (engineer|analyst|administrator)|robotics|autonomy|simulation|automation|firmware|embedded|compiler|database|\bsql\b|python|java|\bqa\b|test engineer|forward deployed|solutions engineer|technical (support|staff)|technology|applied scien|research (engineer|scientist)|\bengineer (i|1|0)\b|new grad(uate)?\b.*engineer|engineering (intern|co-?op)/i;
/** Other fields that borrow tech words ("Data Center Electrician", "AI Video Producer"). */
const OTHER_FIELD = /\b(electrical|mechanical|civil|structural|chemical|hardware|asic|rtl|analog|photonics?|optical|manufacturing|materials|industrial|biolog\w*|clinical|nurs\w*|sales|account (executive|manager)|recruit\w*|talent|human resources|\bhr\b|marketing|video|content|social media|legal|counsel|government affairs|policy|communications|finance|accounting|audit|tax|supply chain|procurement|technician|electrician|data entry|customer (success|service))\b/i;
const CORE = /software|developer|programmer|full[\s-]?stack|front[\s-]?end|back[\s-]?end|machine learning|\bswe\b|data (engineer|scien|analy)|firmware|embedded|\bai engineer/i;

export function isTechTitle(title: string): boolean {
    if (!TECH.test(title)) return false;
    return !OTHER_FIELD.test(title) || CORE.test(title);
}

/** Needs a clearance you must already hold. */
export function needsActiveClearance(title: string): boolean {
    return /clearance|ts\/sci|top secret|\bpolygraph\b/i.test(title) && !/ability to obtain|clearable|obtain/i.test(title);
}
