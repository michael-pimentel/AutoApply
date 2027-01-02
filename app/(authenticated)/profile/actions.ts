'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { EEO_DECLINE, EEO_FIELDS, TEXT_FIELDS, profileFromChanges, type EeoField } from '@/lib/profile/fields';

export type SaveResult = { ok: true } | { ok: false; error: string };

/** The saved values as form strings. Read on every visit: the Back button can show an old copy of the page. */
export async function loadProfileValues(): Promise<Record<string, string> | null> {
    const session = await getSession();
    if (!session) return null;
    const p = await db.userProfile.findUnique({ where: { userId: session.userId } });
    if (!p) return null;
    const out: Record<string, string> = { earliestStartDate: p.earliestStartDate?.toISOString().slice(0, 10) ?? '' };
    for (const f of TEXT_FIELDS) out[f] = p[f] ?? '';
    for (const f of Object.keys(EEO_FIELDS) as EeoField[]) out[f] = p[f] ?? EEO_DECLINE;
    return out;
}

/** Saves only the fields that changed, so a page opened earlier can't blank out newer answers. */
export async function saveProfile(changes: Record<string, string>): Promise<SaveResult> {
    const session = await getSession();
    if (!session) return { ok: false, error: 'You were signed out. Copy anything you just typed, then reopen the app.' };

    const data = profileFromChanges(changes);
    if (Object.keys(data).length === 0) return { ok: true };
    try {
        await db.userProfile.upsert({
            where: { userId: session.userId },
            create: { ...data, userId: session.userId },
            update: data,
        });
    } catch (err) {
        // Field names only: never log what you typed.
        console.error('Profile save failed for', Object.keys(data).join(', '), err instanceof Error ? err.name : '');
        return { ok: false, error: 'The database didn’t accept the change.' };
    }
    revalidatePath('/', 'layout');
    return { ok: true };
}
