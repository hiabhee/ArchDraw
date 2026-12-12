import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { LiveWatchViewer } from '@/components/viewers/LiveWatchViewer';
import { auth } from '@/lib/server/auth';
import prisma from '@/lib/server/prisma';
import { parseWatchToken, verifyWatchToken } from '@/lib/server/projects/watchLink';

interface Props {
  params: Promise<{ token: string }>;
}

// Live data: always render on demand.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Live project',
  description: 'A live architecture diagram showing which coding-agent session is working on which component.',
  robots: { index: false, follow: false },
};

/** Read-only live project view; anyone with the link can watch, no sign-in. */
export default async function LiveWatchPage({ params }: Props) {
  const { token } = await params;
  const parsed = parseWatchToken(token);
  if (parsed) {
    const [session, canvas] = await Promise.all([
      auth.api.getSession({ headers: await headers() }).catch(() => null),
      prisma.userCanvas.findUnique({
        where: { id: parsed.canvasId },
        select: { id: true, userId: true, agenticProjectId: true },
      }),
    ]);
    if (
      session?.user?.id && canvas?.agenticProjectId && canvas.userId === session.user.id &&
      verifyWatchToken(token, canvas.id, canvas.agenticProjectId)
    ) {
      redirect(`/editor?canvas=${encodeURIComponent(canvas.id)}`);
    }
  }
  return <LiveWatchViewer token={decodeURIComponent(token)} />;
}
