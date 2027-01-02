import ApplicationsView from '@/components/workbench/ApplicationsView';

export default async function AppliedPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
    return <ApplicationsView initial={(await searchParams).show ?? 'ready'} />;
}
