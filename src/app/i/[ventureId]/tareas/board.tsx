"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { MethodChips } from "@/components/method-chips";
import { createTask, updateTask } from "../fase/[n]/phase-actions";

export type TaskItem = {
  id: string; title: string; detail: string; status: "todo" | "doing" | "done" | "verified"; phase: number | null; due: string | null;
  assigneeId: string | null; who: string; evidenceUrl: string | null; evidenceFile: string | null; source: string; mine: boolean; methods: string[]; doneCriteria: string | null; result: string | null;
};
const COLS = [
  { key: "todo", label: "Por hacer" }, { key: "doing", label: "En curso" }, { key: "done", label: "Hecha" }, { key: "verified", label: "Verificada" },
] as const;

export function Board({ ventureId, tasks, members, canManage }: { ventureId: string; tasks: TaskItem[]; members: { id: string; name: string }[]; canManage: boolean }) {
  const [mineOnly, setMineOnly] = useState(!canManage);
  const shown = tasks.filter((t) => !mineOnly || t.mine);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Vista">
        <Button variant={mineOnly ? "default" : "outline"} aria-pressed={mineOnly} onClick={() => setMineOnly(true)}>Mis tareas ({tasks.filter((t) => t.mine).length})</Button>
        <Button variant={!mineOnly ? "default" : "outline"} aria-pressed={!mineOnly} onClick={() => setMineOnly(false)}>Todas ({tasks.length})</Button>
      </div>
      {canManage && <NewTask ventureId={ventureId} members={members} />}
      <div className="grid gap-4 md:grid-cols-4">
        {COLS.map((c) => (
          <section key={c.key} aria-label={c.label} className="space-y-2 rounded-xl bg-muted p-3">
            <h2 className="font-black text-navy">{c.label} ({shown.filter((t) => t.status === c.key).length})</h2>
            {shown.filter((t) => t.status === c.key).map((t) => (
              <TaskCard key={t.id} ventureId={ventureId} t={t} canManage={canManage} late={!!t.due && t.due < today && t.status !== "done" && t.status !== "verified"} />
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

function TaskCard({ ventureId, t, canManage, late }: { ventureId: string; t: TaskItem; canManage: boolean; late: boolean }) {
  const router = useRouter();
  const [url, setUrl] = useState(t.evidenceUrl ?? "");
  const [result, setResult] = useState(t.result ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const canEdit = canManage || t.mine;
  const set = (patch: Record<string, unknown>) => start(async () => {
    const r = await updateTask(ventureId, t.id, patch);
    setErr(r.ok ? null : r.error);
    router.refresh();
  });
  async function upload(file: File) {
    if (file.size > 10_000_000) return setErr("Máximo 10 MB.");
    const path = `${ventureId}/evidence/${t.id}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
    const { error } = await createClient().storage.from("files").upload(path, file);
    if (error) return setErr("No se pudo subir el archivo.");
    set({ evidence_path: path });
  }
  return (
    <article className={cn("space-y-2 rounded-lg border bg-card p-3 text-sm", late && "border-red")}>
      <p className="font-bold">{t.title}</p>
      {t.detail && <p className="text-xs text-muted-foreground">{t.detail}</p>}
      <MethodChips methods={t.methods} />
      {t.doneCriteria && <p className="text-xs"><strong>Se cierra cuando:</strong> {t.doneCriteria}</p>}
      {t.result && <p className="text-xs"><strong>Resultado:</strong> {t.result}</p>}
      <p className="text-xs"><strong>{t.who}</strong> · {t.due ?? "sin fecha"}{late && <span className="font-bold text-red"> · ⚠ vencida</span>}{t.phase !== null && ` · ${t.phase === 0 ? "Prep." : `F${t.phase}`}`}</p>
      {(t.evidenceUrl || t.evidenceFile) && (
        <p className="text-xs">Evidencia: {t.evidenceUrl && <a className="font-bold text-blue underline" href={t.evidenceUrl} target="_blank" rel="noreferrer">enlace</a>} {t.evidenceFile && <a className="font-bold text-blue underline" href={t.evidenceFile} target="_blank" rel="noreferrer">archivo</a>}</p>
      )}
      {canEdit && t.status !== "verified" && (
        <div className="space-y-2">
          <div className="flex gap-1">
            <Input aria-label="Enlace de evidencia" placeholder="https://… evidencia" value={url} onChange={(e) => setUrl(e.target.value)} className="h-8" />
            <Button size="sm" variant="outline" disabled={pending || !url.startsWith("http")} onClick={() => set({ evidence_url: url })}>OK</Button>
          </div>
          {(t.status === "todo" || t.status === "doing") && (
            <label className="block text-xs font-semibold">Resultado: qué encontraste (obligatorio para marcarla hecha)
              <textarea className="mt-1 w-full rounded-lg border bg-transparent p-2 text-xs" rows={2} value={result} onChange={(e) => setResult(e.target.value)} />
            </label>
          )}
          <label className="block text-xs font-semibold">o sube un archivo <input type="file" className="block w-full text-xs" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
          <div className="flex flex-wrap gap-1">
            {t.status === "todo" && <Button size="sm" variant="outline" disabled={pending} onClick={() => set({ status: "doing" })}>Empezar</Button>}
            {(t.status === "todo" || t.status === "doing") && <Button size="sm" disabled={pending} onClick={() => set({ status: "done", result_summary: result, ...(url ? { evidence_url: url } : {}) })}>Marcar hecha</Button>}
            {t.status === "done" && canManage && <Button size="sm" variant="gold" disabled={pending} onClick={() => set({ status: "verified" })}>✔ Verificar</Button>}
          </div>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">{t.source === "human" ? "Creada por el equipo" : t.source === "claude" ? "Propuesta por Claude, confirmada" : "Propuesta automática, confirmada"}</p>
      {err && <p className="text-xs font-semibold text-red">⚠ {err}</p>}
    </article>
  );
}

function NewTask({ ventureId, members }: { ventureId: string; members: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", owner: "", free: "", due: "" });
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <Button variant="outline" onClick={() => setOpen(true)}>+ Nueva tarea</Button>;
  return (
    <div className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-5">
      <Input aria-label="Título" placeholder="Título" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className="sm:col-span-2" />
      <select aria-label="Responsable" className="h-9 rounded-lg border px-2 text-sm" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}>
        <option value="">Responsable…</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <Input aria-label="Responsable externo" placeholder="o texto libre" value={f.free} onChange={(e) => setF({ ...f, free: e.target.value })} />
      <Input aria-label="Fecha" type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />
      <div className="flex gap-2 sm:col-span-5">
        <Button disabled={pending} onClick={() => start(async () => {
          const r = await createTask(ventureId, { phase: null, title: f.title, assignee_member_id: f.owner || null, assignee_text: f.owner ? null : f.free, due_date: f.due || null });
          if (!r.ok) return setErr(r.error);
          setOpen(false); setF({ title: "", owner: "", free: "", due: "" }); router.refresh();
        })}>Crear</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
      </div>
      {err && <p className="text-sm font-semibold text-red sm:col-span-5">⚠ {err}</p>}
    </div>
  );
}
