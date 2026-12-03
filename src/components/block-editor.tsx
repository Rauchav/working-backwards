"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { BLOCK_TYPES, type BlockType, type FieldSpec } from "@/method/blueprint";
import { blockRows, type BlockData } from "@/lib/validation";

/** Generic editor for every structured block type (fields or table). Read-only when onChange is absent. */
export function BlockEditor({ type, config, data, onChange }: {
  type: BlockType; config?: Record<string, unknown> | null; data: BlockData | null | undefined; onChange?: (d: BlockData) => void;
}) {
  const spec = BLOCK_TYPES[type];
  const ro = !onChange;
  const d: BlockData = data ?? {};

  if (spec.kind === "fields") {
    return (
      <div className="space-y-3">
        {spec.fields!.map((f) => (
          <FieldInput key={f.key} id={`f-${f.key}`} spec={f} value={d.fields?.[f.key] ?? ""} readOnly={ro} showLabel
            onChange={(v) => onChange?.({ ...d, fields: { ...d.fields, [f.key]: v } })} />
        ))}
        {spec.checklist && (
          <fieldset className="rounded-lg border bg-card p-3">
            <legend className="px-1 text-sm font-bold">Checklist</legend>
            {spec.checklist.map((c, i) => (
              <label key={c} className="flex items-start gap-2 py-1 text-sm">
                <input type="checkbox" disabled={ro} className="mt-1 size-4" checked={!!d.checklist?.[i]}
                  onChange={(e) => { const cl = spec.checklist!.map((_, j) => (j === i ? e.target.checked : !!d.checklist?.[j])); onChange?.({ ...d, checklist: cl }); }} />
                {c}
              </label>
            ))}
          </fieldset>
        )}
      </div>
    );
  }

  const cols = spec.columns!;
  const preset = blockRows(type, config);
  const rows: Record<string, string>[] = d.rows?.length ? d.rows : preset.length ? preset.map((r) => ({ [cols[0].key]: r })) : Array.from({ length: spec.minRows ?? 1 }, () => ({} as Record<string, string>));
  const set = (i: number, k: string, v: string) => onChange?.({ ...d, rows: rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });

  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="rounded-xl border bg-card p-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(160px,1fr))]">
            {cols.map((c) => (
              <FieldInput key={c.key} id={`r${i}-${c.key}`} spec={c} value={r[c.key] ?? ""} readOnly={ro} showLabel onChange={(v) => set(i, c.key, v)} />
            ))}
          </div>
          {!ro && rows.length > (spec.minRows ?? 1) && (
            <Button variant="ghost" size="sm" className="mt-1" onClick={() => onChange?.({ ...d, rows: rows.filter((_, j) => j !== i) })}>Quitar fila</Button>
          )}
        </div>
      ))}
      {!ro && rows.length < (spec.maxRows ?? 20) && (
        <Button variant="outline" size="sm" onClick={() => onChange?.({ ...d, rows: [...rows, {}] })}>+ Agregar fila</Button>
      )}
    </div>
  );
}

function FieldInput({ id, spec, value, onChange, readOnly, showLabel }: {
  id: string; spec: FieldSpec; value: string; onChange: (v: string) => void; readOnly?: boolean; showLabel?: boolean;
}) {
  const label = <label htmlFor={id} className="text-xs font-bold">{spec.label}</label>;
  if (readOnly) return <div>{showLabel && <p className="text-xs font-bold">{spec.label}</p>}<p className="whitespace-pre-wrap text-sm">{value || "—"}</p></div>;
  return (
    <div className="space-y-1">
      {showLabel && label}
      {spec.type === "select" ? (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm">
          <option value="">Elegir…</option>
          {spec.options!.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : spec.type === "textarea" ? (
        <Textarea id={id} rows={3} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input id={id} type={spec.type === "number" ? "number" : "text"} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
      {spec.help && <p className="text-xs text-muted-foreground">{spec.help}</p>}
    </div>
  );
}
