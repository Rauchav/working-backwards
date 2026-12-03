import { WhatNow } from "@/components/what-now";
import { getStatus } from "@/lib/venture";
import { whatNow } from "@/lib/what-now";

/** Server component: the "¿Qué hago ahora?" card for the current viewer of an idea. */
export async function VentureWhatNow({ ventureId }: { ventureId: string }) {
  const s = await getStatus(ventureId);
  const card = whatNow({
    ventureId,
    ideaName: s.venture.name,
    joinCode: s.venture.join_code,
    isOwner: s.isOwner,
    memberStatus: s.me?.status ?? null,
    role: s.role,
    committed: s.onboarded,
    decision: s.venture.decision,
    committedCount: s.committedCount,
    minCommitted: s.venture.min_committed,
    pendingApprovals: s.pendingApprovals,
    scheduleSet: s.scheduleSet,
    phase: s.cur ? { number: s.cur.phase_number, status: s.cur.status, round: s.cur.round } : null,
    submitted: s.submitted,
    votedGate: s.votedGate,
  });
  return <WhatNow {...card} />;
}
