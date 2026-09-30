import type { Resume, UserProfile } from '@prisma/client';
import { EEO_DECLINE, EEO_FIELDS, TEXT_FIELDS, type EeoField, type TextField } from '../profile/fields';

/** Base64 of the "%PDF" magic bytes every PDF starts with. */
const PDF_BASE64_MAGIC = 'JVBER';

export function isPdfResume(resume: Pick<Resume, 'content'>): boolean {
    return resume.content.startsWith(PDF_BASE64_MAGIC);
}

export interface ExtensionProfile {
    accountEmail: string;
    profile: Record<TextField, string | null> & Record<EeoField, string> & {
        earliestStartDate: string | null; // YYYY-MM-DD
        fullName: string | null;
    };
    resume: { available: boolean; filename: string | null; isPdf: boolean };
}

/** What GET /api/ext/profile returns. With no saved profile, text fields are null and EEO fields decline. */
export function toExtensionProfile(
    accountEmail: string,
    profile: UserProfile | null,
    baseResume: Pick<Resume, 'filename' | 'content'> | null
): ExtensionProfile {
    const fields = {} as ExtensionProfile['profile'];
    for (const field of TEXT_FIELDS) fields[field] = profile?.[field] ?? null;
    for (const field of Object.keys(EEO_FIELDS) as EeoField[]) fields[field] = profile?.[field] ?? EEO_DECLINE;
    fields.earliestStartDate = profile?.earliestStartDate?.toISOString().slice(0, 10) ?? null;
    fields.fullName = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || null;

    return {
        accountEmail,
        profile: fields,
        resume: {
            available: !!baseResume,
            filename: baseResume?.filename ?? null,
            isPdf: baseResume ? isPdfResume(baseResume) : false,
        },
    };
}
