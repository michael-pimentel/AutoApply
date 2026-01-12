import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';

export async function GET(request: NextRequest) {
    try {
        const session = await requireAuth();
        const { searchParams } = new URL(request.url);

        const page = parseInt(searchParams.get('page') || '1');
        const limit = parseInt(searchParams.get('limit') || '10');
        const skip = (page - 1) * limit;

        // Fetch jobs that haven't been reviewed by this user
        const jobs = await db.job.findMany({
            where: {
                isActive: true,
                jobReviews: {
                    none: {
                        userId: session.userId,
                    },
                },
            },
            orderBy: {
                dateFound: 'desc',
            },
            take: limit,
            skip: skip,
        });

        return NextResponse.json({ jobs });
    } catch (error) {
        console.error('Error fetching jobs:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
