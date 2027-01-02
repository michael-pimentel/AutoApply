import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import Workbench from '@/components/workbench/Workbench';

export default async function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
    if (!(await getSession())) redirect('/auth/login');
    return <Workbench>{children}</Workbench>;
}
