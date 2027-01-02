import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/db';

/** Your details as label/value pairs, for copying into sites AutoApply can't fill in. */
export async function GET() {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const p = await db.userProfile.findUnique({ where: { userId: session.userId } });
    const grad = [p?.graduationMonth, p?.graduationYear].filter(Boolean).join(' ');
    const all: Array<[string, string | null | undefined]> = [
        ['First name', p?.firstName], ['Last name', p?.lastName], ['Email', p?.email], ['Phone', p?.phone],
        ['City', p?.city], ['State', p?.state], ['Postal code', p?.postalCode],
        ['LinkedIn', p?.linkedin], ['GitHub', p?.github], ['Website', p?.portfolio],
        ['School', p?.university], ['Degree', p?.degree], ['Major', p?.major], ['GPA', p?.gpa], ['Graduated', grad],
    ];
    return NextResponse.json(all.flatMap(([label, value]) => (value ? [{ label, value }] : [])));
}
