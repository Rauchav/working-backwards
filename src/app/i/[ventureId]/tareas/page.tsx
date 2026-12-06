import { redirect } from "next/navigation";
import { VentureWhatNow } from "@/components/venture-what-now";
import { getVentureContext } from "@/lib/venture";
import { Board, type TaskItem } from "./board";

export default async function TasksPage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const { supabase, role, me } = await getVentureContext(ventureId);
  if (!role) redirect(`/i/${ventureId}`);
  const [{ data: tasks }, { data: members }] = await Promise.all([
    supabase.from("tasks").select("*").eq("venture_id", ventureId).order("due_date", { ascending: true, nullsFirst: false }),
    supabase.from("venture_members").select("id, full_name").eq("venture_id", ventureId).eq("status", "active").order("created_at"),
  ]);
  const paths = (tasks ?? []).filter((t) => t.evidence_path).map((t) => t.evidence_path as string);
  const signed = paths.length ? (await supabase.storage.from("files").createSignedUrls(paths, 3600)).data ?? [] : [];
  const items: TaskItem[] = (tasks ?? []).map((t) => ({
    id: t.id, title: t.title, detail: t.detail, status: t.status, phase: t.phase_number, due: t.due_date,
    assigneeId: t.assignee_member_id, who: members?.find((m) => m.id === t.assignee_member_id)?.full_name ?? t.assignee_text ?? "Sin responsable",
    evidenceUrl: t.evidence_url, evidenceFile: signed.find((s) => s.path === t.evidence_path)?.signedUrl ?? null,
    source: t.source, mine: t.assignee_member_id === me?.id, methods: t.methods ?? [], doneCriteria: t.done_criteria, result: t.result_summary,
  }));
  return (
    <>
      <VentureWhatNow ventureId={ventureId} />
      <h1 className="text-2xl font-black text-navy">Tareas</h1>
      <Board ventureId={ventureId} tasks={items} members={(members ?? []).map((m) => ({ id: m.id, name: m.full_name ?? "" }))}
        canManage={role === "consolidator" || role === "facilitator"} />
    </>
  );
}
