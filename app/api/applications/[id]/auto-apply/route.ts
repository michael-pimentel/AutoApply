import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/session';
import { AutoApplyService } from '@/lib/auto-apply/auto-apply-service';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const session = await requireAuth();
    const { id } = await params;

    try {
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
