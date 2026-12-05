import { notFound } from 'next/navigation';
import Portal from '@/components/auth/portal';
import AttemptWorkspace from '@/components/attempts/attempt-workspace';
import { requirePageUser } from '@/lib/server/auth';
import { uuidPattern } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export default async function AttemptPage({ params }: {
    params: Promise<{
        id: string;
    }>;
}) { const user = await requirePageUser(), { id } = await params; if (!uuidPattern.test(id))
    notFound(); return <Portal user={user} title="Assessment attempt"><AttemptWorkspace attemptId={id}/></Portal>; }
