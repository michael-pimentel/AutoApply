import type { Job, UserProfile } from '@prisma/client';

export interface ScoredJob extends Job {
    relevanceScore: number;
    matchedSkills: string[];    // user's profile skills found in job
    otherSkills: string[];      // other tech skills found in job
    scoreBreakdown: {
        skills: number;
        title: number;
        location: number;
        requirements: number;
    };
}

interface AppData {
    primaryRole?: string;
    topSkills?: string;
    experienceSummary?: string;
}

// Standard tech skills to detect in job descriptions (for "other skills" display)
const TECH_SKILLS = [
    'Python', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'Go', 'Golang',
    'Java', 'C++', 'C#', 'Rust', 'Swift', 'Kotlin', 'Ruby', 'Scala', 'PHP',
    'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Elasticsearch',
    'AWS', 'GCP', 'Azure', 'Docker', 'Kubernetes', 'Terraform', 'Linux',
    'Git', 'CI/CD', 'GraphQL', 'gRPC', 'Kafka', 'Spark',
    'Machine Learning', 'Deep Learning', 'PyTorch', 'TensorFlow',
    'Computer Vision', 'NLP', 'CUDA', 'LLM', 'RAG',
    'React Native', 'Flutter', 'iOS', 'Android', 'Vue', 'Angular',
    'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Rails',
    'Distributed Systems', 'Microservices', 'System Design',
    'Data Structures', 'Algorithms', 'OOP', 'Pandas', 'NumPy',
];

function parseAppData(raw: string | null | undefined): AppData {
    if (!raw) return {};
    try { return JSON.parse(raw); } catch { return {}; }
}

function normalize(s: string): string {
    return s.toLowerCase().replace(/<[^>]*>/g, ' ');
}

function scoreSkills(
    jobText: string,
    topSkills: string | undefined,
): { score: number; matched: string[]; other: string[] } {
    const text = normalize(jobText);

    // User profile skills
    const userSkills = (topSkills ?? '').split(',').map(s => s.trim()).filter(Boolean);
    const matched = userSkills.filter(skill => text.includes(skill.toLowerCase()));

    // Other standard tech skills not in user profile
    const userSkillsLower = new Set(userSkills.map(s => s.toLowerCase()));
    const other = TECH_SKILLS
        .filter(skill => !userSkillsLower.has(skill.toLowerCase()) && text.includes(skill.toLowerCase()))
        .slice(0, 8);

    if (userSkills.length === 0) return { score: 20, matched, other }; // neutral when no skills set

    const ratio = matched.length / userSkills.length;
    return { score: Math.round(ratio * 40), matched, other };
}

function scoreTitleMatch(jobTitle: string, primaryRole: string | undefined): number {
    if (!primaryRole) return 15; // neutral when no role set

    const title = normalize(jobTitle);
    const role = normalize(primaryRole);

    // Common role aliases
    const aliases: Record<string, string[]> = {
        swe: ['software engineer', 'software developer', 'sde'],
        mle: ['machine learning', 'ml engineer'],
        sde: ['software engineer', 'software developer'],
    };

    let expandedRole = role;
    for (const [abbr, expansions] of Object.entries(aliases)) {
        if (role.includes(abbr)) {
            expandedRole += ' ' + expansions.join(' ');
        }
    }

    const roleWords = expandedRole.split(/\s+/).filter(w => w.length > 3);
    if (roleWords.length === 0) return 15;

    const matches = roleWords.filter(w => title.includes(w));
    const ratio = matches.length / roleWords.length;

    let score = Math.round(ratio * 30);

    // Penalty if title doesn't indicate internship/new-grad
    const isEarlyCareer = title.includes('intern') || title.includes('new grad') || title.includes('entry') || title.includes('junior');
    if (!isEarlyCareer) score = Math.max(0, score - 5);

    return Math.min(30, score);
}

function scoreLocation(jobLocation: string, userLocation: string | null | undefined): number {
    if (!userLocation) return 10; // neutral when no location set

    const jloc = normalize(jobLocation);
    const uloc = normalize(userLocation);

    if (jloc.includes('remote') || jloc.includes('anywhere')) return 15;

    // Try to match city or state from user's location (e.g. "San Francisco, CA")
    const parts = uloc.split(',').map(p => p.trim());
    const city = parts[0] ?? '';
    const state = parts[1] ?? '';

    if (city && jloc.includes(city)) return 20;
    if (state && jloc.includes(state)) return 10;

    // Common tech hubs as secondary preference
    const techHubs = ['san francisco', 'new york', 'seattle', 'boston', 'austin', 'chicago', 'los angeles', 'denver', 'atlanta', 'raleigh', 'san jose', 'menlo park', 'palo alto'];
    if (techHubs.some(h => jloc.includes(h))) return 7;

    return 3;
}

function scoreRequirements(job: Job, profile: UserProfile | null): number {
    if (!profile) return 5;

    let score = 10;

    // Sponsorship compatibility
    if (profile.requireSponsorship === 'Yes') {
        const desc = normalize(job.description + ' ' + job.title);
        if (
            desc.includes('no sponsorship') ||
            desc.includes('must be authorized') ||
            (desc.includes('us citizen') && !desc.includes('not required')) ||
            desc.includes('permanent resident only')
        ) {
            score -= 8;
        }
    }

    // Graduation timing — slight penalty if job requires an earlier graduation
    if (profile.graduationYear) {
        const gradYear = parseInt(profile.graduationYear);
        const desc = normalize(job.description);
        if (gradYear > 2026 && desc.includes('2025') && !desc.includes('2026') && !desc.includes('2027')) {
            score -= 3;
        }
    }

    return Math.max(0, score);
}

export function scoreJob(job: Job, profile: UserProfile | null): ScoredJob {
    const appData = parseAppData(profile?.applicationData);
    const jobText = job.description + ' ' + job.title + ' ' + (job.requirementsSummary ?? '');

    const { score: skillScore, matched: matchedSkills, other: otherSkills } = scoreSkills(jobText, appData.topSkills);
    const titleScore = scoreTitleMatch(job.title, appData.primaryRole);
    const locationScore = scoreLocation(job.location, profile?.location);
    const requirementScore = scoreRequirements(job, profile);

    const relevanceScore = Math.min(100, skillScore + titleScore + locationScore + requirementScore);

    return {
        ...job,
        relevanceScore,
        matchedSkills,
        otherSkills,
        scoreBreakdown: {
            skills: skillScore,
            title: titleScore,
            location: locationScore,
            requirements: requirementScore,
        },
    };
}

export function scoreAndSortJobs(jobs: Job[], profile: UserProfile | null): ScoredJob[] {
    const now = Date.now();
    const DECAY_DAYS = 28;

    return jobs
        .map(job => scoreJob(job, profile))
        .sort((a, b) => {
            // Blend relevance (70%) with recency (30%) so fresh jobs surface
            const ageA = Math.max(0, (now - new Date(a.dateFound).getTime()) / (1000 * 60 * 60 * 24));
            const ageB = Math.max(0, (now - new Date(b.dateFound).getTime()) / (1000 * 60 * 60 * 24));
            const recencyA = Math.max(0, 1 - ageA / DECAY_DAYS) * 100;
            const recencyB = Math.max(0, 1 - ageB / DECAY_DAYS) * 100;
            const blendedA = 0.7 * a.relevanceScore + 0.3 * recencyA;
            const blendedB = 0.7 * b.relevanceScore + 0.3 * recencyB;
            return blendedB - blendedA;
        });
}

export function matchLabel(score: number): { label: string; color: string } {
    if (score >= 75) return { label: 'Strong Match', color: 'green' };
    if (score >= 55) return { label: 'Good Match', color: 'amber' };
    if (score >= 35) return { label: 'Fair Match', color: 'orange' };
    return { label: 'Low Match', color: 'gray' };
}
