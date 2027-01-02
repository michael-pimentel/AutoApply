import { describe, expect, it } from 'vitest';
import { isTechTitle, needsActiveClearance } from './relevance';

describe('isTechTitle', () => {
    it.each(['Software Engineer I', '2027 Machine Learning Engineer Intern', 'Data Scientist, New Grad', 'Modeling & Simulation Intern (Summer)', 'Forward Deployed Engineer', 'IT Systems Engineering Intern', 'Embedded Software Engineer, Hardware Team', 'Marketing Data Analyst', 'AI Engineer Intern', 'Backend Engineer Intern'])('keeps %s', t => expect(isTechTitle(t)).toBe(true));
    it.each(['Human Resources Intern (Winter 2027)', 'Government Affairs Intern', 'Production Assistant Intern', 'Video Production Intern - AI & Automation', 'Spring Intern, Americas Program', 'Entry Level Electrical Design Engineer', 'Traveling Field Technician', 'Junior Accountant'])('drops %s', t => expect(isTechTitle(t)).toBe(false));
});
describe('needsActiveClearance', () => {
    it('spots clearance roles', () => {
        expect(needsActiveClearance('Software Engineer (Active Clearance)')).toBe(true);
        expect(needsActiveClearance('Software Engineer')).toBe(false);
    });
});
