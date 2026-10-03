import { NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { withApiToken } from '@/lib/auth/api-token';
import { isPdfResume } from '@/lib/ext/profile';
import { contentDisposition } from '@/lib/http/content-disposition';

// The base resume as a file the extension can attach to an application form. PDF only:
// every ATS accepts PDF, and it renders the same for every reviewer.
export const GET = withApiToken(async (_request, { userId }) => {
    const resume = await db.resume.findFirst({ where: { userId, isBase: true }, select: { filename: true, content: true } });
    if (!resume) {
        return NextResponse.json({ error: 'No base resume. Upload a PDF on the Resumes page and set it as base.' }, { status: 404 });
    }
    if (!isPdfResume(resume)) {
        return NextResponse.json({ error: 'The extension needs a PDF resume. Upload a PDF on the Resumes page and set it as base.' }, { status: 409 });
    }

    return new Response(Buffer.from(resume.content, 'base64'), {
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': contentDisposition('inline', resume.filename),
            'Cache-Control': 'no-store',
        },
    });
});
