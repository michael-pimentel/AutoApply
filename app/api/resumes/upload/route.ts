import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';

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
                isBase: isBase,
            },
        });

        return NextResponse.json({ success: true, resume });
    } catch (error) {
        console.error('Upload error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
