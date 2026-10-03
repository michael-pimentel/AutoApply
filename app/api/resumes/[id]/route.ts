import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';
import { contentDisposition } from '@/lib/http/content-disposition';

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await requireAuth();
        const { id } = await params;
        const inline = new URL(request.url).searchParams.get('inline') === '1';

        const resume = await db.resume.findUnique({ where: { id } });

        if (!resume || resume.userId !== session.userId) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }

        const buffer = Buffer.from(resume.content, 'base64');
        const isPdf = resume.filename.toLowerCase().endsWith('.pdf');
        const contentType = isPdf
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

        // Use inline disposition for PDF viewing in browser; attachment for download / DOCX
        const disposition = contentDisposition(inline && isPdf ? 'inline' : 'attachment', resume.filename);

        return new NextResponse(buffer, {
            headers: {
                'Content-Type': contentType,
                'Content-Disposition': disposition,
            },
        });
    } catch (error) {
        console.error('Download error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
