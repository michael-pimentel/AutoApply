import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';
import { extractResumeText } from '@/lib/llm/extract-resume-text';

export async function POST(request: NextRequest) {
    try {
        const session = await requireAuth();
        const formData = await request.formData();
        const file = formData.get('file') as File;
        const isBase = formData.get('isBase') === 'true';

        if (!file) {
            return NextResponse.json({ error: 'No file provided' }, { status: 400 });
        }

        // Validation
        const allowedTypes = ['application/pdf', 'application/docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
        if (!allowedTypes.includes(file.type)) {
            return NextResponse.json({ error: 'Invalid file type. Only PDF and DOCX allowed.' }, { status: 400 });
        }

        // Convert to base64
        const buffer = Buffer.from(await file.arrayBuffer());
        const base64Content = buffer.toString('base64');

        // Extract the text once, here, so scoring/ingest/the extension never parse the
        // file on their request path. A file with no extractable text (e.g. a scanned
        // PDF) is still stored -- it can be attached to applications -- just flagged.
        let textContent: string | null = null;
        try {
            textContent = await extractResumeText(base64Content, file.name);
        } catch (error) {
            console.warn('Resume text extraction failed:', error instanceof Error ? error.message : error);
        }

        // If setting as base, unset previous base
        if (isBase) {
            await db.resume.updateMany({
                where: { userId: session.userId, isBase: true },
                data: { isBase: false },
            });
        }

        const resume = await db.resume.create({
            data: {
                userId: session.userId,
                filename: file.name,
                content: base64Content,
                textContent,
                isBase: isBase,
            },
            select: { id: true, filename: true, isBase: true, createdAt: true },
        });

        return NextResponse.json({
            success: true,
            resume,
            textExtracted: textContent !== null,
            ...(textContent === null && { warning: 'No text could be extracted from this file (is it a scanned image?). Fit scoring and AI answers need a text-based resume.' }),
        });
    } catch (error) {
        console.error('Upload error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
