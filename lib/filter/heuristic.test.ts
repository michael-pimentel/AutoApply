import { describe, it, expect } from 'vitest';
import { extractResumeKeywords, computeHeuristicScore } from './heuristic';

describe('extractResumeKeywords', () => {
    it('finds known skills mentioned in resume text, case-insensitively', () => {
        const resume = 'Experienced with Python, React, and PostgreSQL. Also know Docker.';
        const keywords = extractResumeKeywords(resume);
        expect(keywords).toEqual(expect.arrayContaining(['python', 'react', 'postgresql', 'docker']));
    });

    it('does not include skills absent from the resume', () => {
        const keywords = extractResumeKeywords('I know Python and nothing else technical.');
        expect(keywords).not.toContain('kubernetes');
        expect(keywords).not.toContain('rust');
    });

    it('returns an empty array for a resume with no recognized skills', () => {
        expect(extractResumeKeywords('I enjoy hiking and photography.')).toEqual([]);
    });
});

describe('computeHeuristicScore', () => {
    it('scores a strong skill-overlap job higher than a zero-overlap job', () => {
        const resumeKeywords = extractResumeKeywords('Python, React, TypeScript, PostgreSQL, Docker, AWS');

        const strongMatch = computeHeuristicScore(resumeKeywords, {
            title: 'Software Engineer, New Grad',
            descriptionText: 'Build features using React, TypeScript, and PostgreSQL. Deploy with Docker on AWS.',
        });
        const noMatch = computeHeuristicScore(resumeKeywords, {
            title: 'Software Engineer, New Grad',
            descriptionText: 'Work on legacy COBOL mainframe systems.',
        });

        expect(strongMatch).toBeGreaterThan(noMatch);
    });

    it('weights a skill mentioned in the title higher than the same skill only in the description', () => {
        // Both titles match the same target-role terms ("software engineer", "new grad")
        // so that comparison isolates the title-skill-match effect specifically, rather
        // than being swamped by a difference in target-role bonus.
        const resumeKeywords = extractResumeKeywords('React');

        const inTitle = computeHeuristicScore(resumeKeywords, {
            title: 'Software Engineer, New Grad (React)',
            descriptionText: 'General engineering role.',
        });
        const inDescriptionOnly = computeHeuristicScore(resumeKeywords, {
            title: 'Software Engineer, New Grad',
            descriptionText: 'We use React on the frontend.',
        });

        expect(inTitle).toBeGreaterThan(inDescriptionOnly);
    });

    it('gives target-role language in the title a bonus even with weak skill overlap', () => {
        const resumeKeywords = extractResumeKeywords('Python');

        const targeted = computeHeuristicScore(resumeKeywords, {
            title: 'Software Engineer, New Grad Intern',
            descriptionText: 'Uses Java and Scala.',
        });
        const untargeted = computeHeuristicScore(resumeKeywords, {
            title: 'Backend Developer III',
            descriptionText: 'Uses Java and Scala.',
        });

        expect(targeted).toBeGreaterThan(untargeted);
    });

    it('never exceeds 100 or drops below 0', () => {
        const resumeKeywords = extractResumeKeywords(
            'Python, JavaScript, TypeScript, React, Node.js, Go, Java, SQL, AWS, Docker, Kubernetes, Machine Learning, PyTorch'
        );
        const score = computeHeuristicScore(resumeKeywords, {
            title: 'Software Engineer, New Grad ML Intern',
            descriptionText: 'Python JavaScript TypeScript React Node.js Go Java SQL AWS Docker Kubernetes Machine Learning PyTorch',
        });
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);

        const zero = computeHeuristicScore([], { title: 'Backend Developer III', descriptionText: 'Nothing relevant.' });
        expect(zero).toBeGreaterThanOrEqual(0);
    });

    it('handles a null description without throwing', () => {
        const resumeKeywords = extractResumeKeywords('Python');
        expect(() => computeHeuristicScore(resumeKeywords, { title: 'Software Engineer', descriptionText: null })).not.toThrow();
    });

    it('is deterministic -- same inputs always produce the same score', () => {
        const resumeKeywords = extractResumeKeywords('Python, React');
        const input = { title: 'Software Engineer, New Grad', descriptionText: 'Python and React role.' };
        const a = computeHeuristicScore(resumeKeywords, input);
        const b = computeHeuristicScore(resumeKeywords, input);
        expect(a).toBe(b);
    });
});
