import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    console.log('Seed: Creating test job...');

    const testJob = await prisma.job.create({
        data: {
            title: 'Software Engineering Internship (Test)',
            company: 'Acme Corp (Demo)',
            location: 'Remote',
            description: `
                <p><strong>About the Role:</strong></p>
                <p>We are looking for a Software Engineering Intern to join our demo team. You will work on simulated features and help test our robotic overlords.</p>
                <p><strong>Requirements:</strong></p>
                <ul>
                    <li>React, TypeScript, and Node.js</li>
                    <li>Ability to be a robot</li>
                    <li>Passion for automation</li>
                </ul>
            `,
            applyUrl: 'http://localhost:3000/demo-board/apply',
            source: 'demo-board',
            isActive: true,
        },
    });

    console.log(`Created test job with ID: ${testJob.id}`);
    console.log(`View it at: http://localhost:3000/jobs`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
