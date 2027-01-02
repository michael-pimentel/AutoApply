/** What Claude may see and write through the local connector (scripts/mcp.ts). */
import { db } from '../db/db';
import { classifyQuestion, normalizeQuestion } from '../ext/question';

export interface OpenQuestion { question: string; options?: string[]; draft?: string }
interface Need { question: string; options?: string[]; reason?: string }
interface Draft { question: string; answer: string; at: string }

const list = <T>(json: string | null): T[] => { try { const v = JSON.parse(json ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** Written answers only. Facts, legal, personal and multiple-choice questions stay with the applicant. */
export const canDraft = (q: Need): boolean => !q.options?.length && classifyQuestion(q.question).kind === 'open'
    && !/\b(salar|compensation|pay\b|visa|sponsor|immigration|citizen|authori[sz]|eligib|legally|clearance|convict|crimin|felon|date of birth|birthday|social security|ssn\b|related to (any|some)|relative|referr|(previously|ever) (been )?(work|appl|employ|interview)|start date|when (can|could) you start|notice period|gpa\b|address\b|phone|e-?mail|relocat)/i.test(q.question);

export function openQuestions(app: { needsInput: string | null; drafts: string | null }): OpenQuestion[] {
    const drafts = new Map(list<Draft>(app.drafts).map(d => [normalizeQuestion(d.question), d.answer]));
    return list<Need>(app.needsInput).filter(canDraft).map(q => ({ question: q.question, ...(drafts.has(normalizeQuestion(q.question)) ? { draft: drafts.get(normalizeQuestion(q.question)) } : {}) }));
}

/** Contact details aren't needed to write an answer, so they're left out. */
export function withoutContact(text: string): string {
    return text.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]').replace(/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, '[phone]');
}

export async function saveDraft(userId: string, applicationId: string, question: string, answer: string): Promise<string> {
    const app = await db.application.findFirst({ where: { id: applicationId, userId }, select: { needsInput: true, drafts: true, status: true } });
    if (!app) throw new Error('No such application. Call list_questions for the current ones.');
    if (app.status === 'SUBMITTED') throw new Error('That application was already sent.');
    const match = list<Need>(app.needsInput).find(q => normalizeQuestion(q.question) === normalizeQuestion(question));
    if (!match) throw new Error('That question isn’t open on this application. Use the wording from list_questions.');
    if (!canDraft(match)) throw new Error('That one is for the applicant to answer.');
    const text = answer.trim();
    if (!text || text.length > 6000) throw new Error('A draft needs 1 to 6000 characters.');
    const drafts = [...list<Draft>(app.drafts).filter(d => normalizeQuestion(d.question) !== normalizeQuestion(question)), { question: match.question, answer: text, at: new Date().toISOString() }];
    await db.application.update({ where: { id: applicationId }, data: { drafts: JSON.stringify(drafts) } });
    return match.question;
}
