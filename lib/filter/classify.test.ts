import { describe, it, expect } from 'vitest';
import { classifyRole, classifyLevel, classifyRegions, isCsJob, parseSalary } from './classify';

describe('classifyRole / isCsJob', () => {
    it.each([
        ['Software Engineer, New Grad', 'swe'],
        ['Junior AI/ML Engineer', 'ml'],
        ['Data Engineer', 'data'],
        ['Full Stack Developer', 'fullstack'],
        ['Founding Engineer, Backend & Infra', 'backend'],
        ['Flight Software Engineering Intern (Summer 2027)', 'embedded'],
        ['IT Support Specialist', 'it'],
        ['Programmer Analyst I', 'it'],
        ['Site Reliability Engineer', 'devops'],
    ])('%s -> %s', (title, role) => expect(classifyRole(title)).toBe(role));

    it.each([
        'Internship - Jr. Content Creator', 'Procurement Operations Specialist Intern', 'People Partner Intern (Summer 2027)',
        'Mechanical Engineering Intern', 'Technical Recruiter (Entry Level)', 'Sales Engineer, AI Platform',
        'Intern/Co-op - Site/Civil Engineering (Summer 2027)', 'Legal Intern',
    ])('rejects %s', title => expect(isCsJob(title)).toBe(false));

    it('rejects senior CS titles', () => {
        expect(isCsJob('Full Stack Engineer - Vice President')).toBe(false);
        expect(isCsJob('Experienced Software Engineer')).toBe(false);
        expect(isCsJob('Senior Backend Engineer')).toBe(false);
    });
});

describe('classifyLevel', () => {
    it('finds internships, new grad roles and the rest', () => {
        expect(classifyLevel('Software Engineering Intern')).toBe('intern');
        expect(classifyLevel('Summer 2027 Software Development Co-op')).toBe('intern');
        expect(classifyLevel('Software Engineer, New Grad')).toBe('newgrad');
        expect(classifyLevel('Software Engineer I')).toBe('newgrad');
        expect(classifyLevel('Software Engineer - Early Career')).toBe('newgrad');
        expect(classifyLevel('Software Engineer')).toBe('unspecified');
        expect(classifyLevel('International Payments Engineer')).toBe('unspecified');
    });
});

describe('classifyRegions', () => {
    it('knows the 209', () => {
        expect(classifyRegions('Modesto, CA', false)).toEqual(['modesto209', 'california']);
        expect(classifyRegions('Stockton, California', false)).toContain('modesto209');
        expect(classifyRegions('Turlock', false)).toContain('modesto209');
    });
    it('tags Bay Area, Sacramento, remote', () => {
        expect(classifyRegions('San Mateo, CA', false)).toEqual(['bayarea', 'california']);
        expect(classifyRegions('Sacramento, CA', false)).toContain('sacramento');
        expect(classifyRegions('New York, NY', true)).toEqual(['remote']);
        expect(classifyRegions('Remote - US', false)).toEqual(['remote']);
        expect(classifyRegions('Austin, TX', false)).toEqual([]);
    });
});

describe('parseSalary', () => {
    it('reads common formats', () => {
        expect(parseSalary('The base salary is $145,000 - $175,000 USD + Equity')).toEqual({ min: 145000, max: 175000 });
        expect(parseSalary('Pay: $120K–$150K')).toEqual({ min: 120000, max: 150000 });
        expect(parseSalary('$130,000 to $160,000 per year')).toEqual({ min: 130000, max: 160000 });
    });
    it('ignores hourly pay and missing salaries', () => {
        expect(parseSalary('$25 - $35 per hour')).toBeNull();
        expect(parseSalary('Competitive pay')).toBeNull();
        expect(parseSalary(null)).toBeNull();
    });
});
