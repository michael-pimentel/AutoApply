import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import ResumeUploader from '@/components/ResumeUploader';
import ResumeCard from '@/components/ResumeCard';
import Document from '@/components/workbench/Document';

export default async function ResumesPage() {
    const session = await getSession();

    const resumes = await db.resume.findMany({
        where: { userId: session?.userId },
        orderBy: { createdAt: 'desc' },
    });

    const serialized = resumes.map(r => ({
        id: r.id,
        filename: r.filename,
        isBase: r.isBase,
        createdAt: r.createdAt.toISOString(),
    }));

    return (
        <Document title="Resumes" intro="The newest one you upload is attached to your applications. PDF works best.">
            <ResumeUploader />
            <div className="mt-6">{serialized.map(r => <ResumeCard key={r.id} {...r} />)}</div>
        </Document>
    );
}
