import { db } from '@/lib/db/db';

export async function seedDemoJob() {
    'use server';
    // Create a job that points to our internal demo board
    await db.job.create({
        data: {
            title: 'Senior Software Engineer (Demo Role)',
            company: 'Acme Corp (AutoApply Demo)',
            location: 'Remote',
            description: '<p>This is a <strong>demo job</strong> used to test the Auto-Apply bot. Applying here is safe and stays within the local environment.</p>',
            applyUrl: 'http://localhost:3000/demo-board/apply',
            source: 'demo'
        }
    });
}
