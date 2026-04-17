import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/session';

export async function POST(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    await requireAuth();
    const { id } = await params;

    // Puppeteer-based auto-submit is not available in serverless environments.
    // Enable by setting PUPPETEER_ENABLED=true (e.g. on a self-hosted server).
    if (process.env.PUPPETEER_ENABLED !== 'true') {
        return NextResponse.json(
            { error: 'Auto-submit is not enabled in this deployment. Open the job URL and apply manually.' },
            { status: 501 }
        );
    }

    try {
        // Dynamically import to avoid bundling Puppeteer on serverless
        const { AutoApplyService } = await import('@/lib/auto-apply/auto-apply-service');
        const autoApply = new AutoApplyService();
        await autoApply.apply(id);
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Auto-apply API error:', error);
        return NextResponse.json(
            { error: (error as Error).message || 'Failed to auto-apply' },
            { status: 500 }
        );
    }
}
