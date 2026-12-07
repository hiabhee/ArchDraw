import Image from 'next/image';
import { AGENT_SESSION_ICONS, type LiveAgentSession } from '@/lib/diagram/projects/liveActivity';

export function LiveAgentMark({ session, size = 14 }: {
  session: Pick<LiveAgentSession, 'agent' | 'color'>;
  size?: number;
}) {
  return session.agent ? (
    <Image src={AGENT_SESSION_ICONS[session.agent]} alt="" width={size} height={size} className="shrink-0" unoptimized />
  ) : (
    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: session.color }} />
  );
}
