"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { BLOCK_TYPES, type BlockType } from "@/method/blueprint";
import { deleteContentRow, insertContentRow, updateContentRow } from "../../actions";

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Field = { key: string; label: string; long?: boolean };

const Q_FIELDS: Field[] = [
  { key: "section", label: "Sección" },
  { key: "prompt", label: "Pregunta", long: true },
  { key: "why", label: "Por qué importa", long: true },
  { key: "good_example", label: "Ejemplo bien", long: true },
  { key: "bad_example", label: "Ejemplo mal", long: true },
];

export function ContentEditor(props: {
  ventureId: string; versionId: string; editable: boolean;
  phaseNumber?: number; spec?: { title: string; range: [number, number]; hasGate: boolean };
  phase?: Row | null; questions?: Row[]; gates?: Row[]; blocks?: Row[]; glossary?: Row[];
}) {
  const { ventureId, versionId, editable, phaseNumber, spec } = props;
  if (props.glossary) {
    return (
      <section className="rounded-2xl border bg-card p-5" aria-label="Glosario">
        <h2 className="text-xl font-black text-navy">Glosario</h2>
        <RowList ventureId={ventureId} versionId={versionId} editable={editable} table="content_glossary" rows={props.glossary}
          fields={[{ key: "term", label: "Término" }, { key: "definition", label: "Definición", long: true }]}
          render={(r) => <><strong>{r.term}:</strong> {r.definition}</>} newRow={{ term: "", definition: "" }} addLabel="Agregar término" />
      </section>
    );
  }
  const nq = props.questions?.length ?? 0;
  const [min, max] = spec!.range;
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5" aria-label={spec!.title}>
      <div>
        <h2 className="text-xl font-black text-navy">{props.phase?.title ?? spec!.title}</h2>
        <p className="text-sm text-muted-foreground">{props.phase?.objective}</p>
        <p className={`mt-1 text-xs font-bold ${nq < min || nq > max ? "text-orange" : "text-green"}`}>
          {nq} preguntas · rango orientativo del método: {min}–{max}
        </p>
      </div>

      {(props.blocks?.length ?? 0) > 0 && (
        <div>
          <h3 className="font-extrabold text-navy">Bloques</h3>
          <RowList ventureId={ventureId} versionId={versionId} editable={editable} table="content_blocks" rows={props.blocks!}
            fields={[{ key: "title", label: "Título" }, { key: "instructions", label: "Instrucciones", long: true }]}
            render={(r) => (
              <>
                <strong>{r.title}</strong> <span className="text-xs text-muted-foreground">({BLOCK_TYPES[r.block_type as BlockType]?.label})</span>
                <p className="whitespace-pre-line text-sm">{r.instructions}</p>
                {Array.isArray(r.config?.fields) && <p className="text-xs">Campos: {r.config.fields.map((f: { label: string }) => f.label).join(" · ")}</p>}
                {Array.isArray(r.config?.columns) && <p className="text-xs">Columnas: {r.config.columns.map((f: { label: string }) => f.label).join(" · ")}</p>}
                {Array.isArray(r.config?.rows) && <p className="text-xs">Filas: {r.config.rows.map((x: string | Record<string, string>) => (typeof x === "string" ? x : x[r.config.columns?.[0]?.key] ?? Object.values(x)[0])).join(" · ")}</p>}
                {Array.isArray(r.config?.checklist) && r.config.checklist.length > 0 && <p className="text-xs">Checklist: {r.config.checklist.join(" · ")}</p>}
              </>
            )} />
        </div>
      )}

      <div>
        <h3 className="font-extrabold text-navy">Preguntas</h3>
        <RowList ventureId={ventureId} versionId={versionId} editable={editable} table="content_questions" rows={props.questions ?? []}
          fields={Q_FIELDS} numbered
          render={(r) => (
            <>
              <p className="text-xs font-bold text-blue">{r.section}</p>
              <p className="font-semibold">{r.prompt}</p>
              {r.why && <p className="text-sm text-muted-foreground">Por qué importa: {r.why}</p>}
              {r.good_example && <p className="text-sm"><span className="font-bold text-green">✔ Bien:</span> {r.good_example}</p>}
              {r.bad_example && <p className="text-sm"><span className="font-bold text-red">✖ Mal:</span> {r.bad_example}</p>}
            </>
          )}
          newRow={{ phase_number: phaseNumber, section: props.phase?.sections?.[0] ?? "", prompt: "", why: "", good_example: "", bad_example: "", position: nq }}
          addLabel="Agregar pregunta" />
      </div>

      {spec!.hasGate && (
        <div>
          <h3 className="font-extrabold text-navy">Puerta (casillas de acuerdo)</h3>
          <RowList ventureId={ventureId} versionId={versionId} editable={editable} table="content_gate_items" rows={props.gates ?? []}
            fields={[{ key: "text", label: "Casilla" }]} render={(r) => <>☐ {r.text}</>}
            newRow={{ phase_number: phaseNumber, text: "", position: props.gates?.length ?? 0 }} addLabel="Agregar casilla" />
        </div>
      )}
    </section>
  );
}

function RowList({ ventureId, versionId, editable, table, rows, fields, render, newRow, addLabel, numbered }: {
  ventureId: string; versionId: string; editable: boolean; table: string; rows: Row[]; fields: Field[];
  render: (r: Row) => React.ReactNode; newRow?: Row; addLabel?: string; numbered?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="mt-2 space-y-2">
      <ol className="space-y-2">
        {rows.map((r, i) => (
          <EditableRow key={r.id} index={numbered ? i + 1 : undefined} ventureId={ventureId} table={table} row={r} fields={fields} render={render} editable={editable} />
        ))}
      </ol>
      {editable && newRow && (adding ? (
        <RowForm fields={fields} initial={newRow} onCancel={() => setAdding(false)}
          onSave={(d) => insertContentRow(ventureId, versionId, table, { ...newRow, ...d })} onDone={() => setAdding(false)} />
      ) : (
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}>+ {addLabel}</Button>
      ))}
    </div>
  );
}

function EditableRow({ ventureId, table, row, fields, render, editable, index }: {
  ventureId: string; table: string; row: Row; fields: Field[]; render: (r: Row) => React.ReactNode; editable: boolean; index?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (editing) {
    return (
      <li>
        <RowForm fields={fields} initial={row} onCancel={() => setEditing(false)}
          onSave={(d) => updateContentRow(ventureId, table, row.id, d)} onDone={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className="flex gap-3 rounded-lg border p-3">
      {index && <span className="font-black text-navy">{index}.</span>}
      <div className="min-w-0 flex-1">{render(row)}</div>
      {editable && (
        <div className="flex shrink-0 flex-col gap-1">
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Editar</Button>
          {table !== "content_blocks" && (
            <Button size="sm" variant="ghost" disabled={pending} aria-label="Quitar"
              onClick={() => start(async () => { await deleteContentRow(ventureId, table, row.id); router.refresh(); })}>Quitar</Button>
          )}
        </div>
      )}
    </li>
  );
}

function RowForm({ fields, initial, onSave, onCancel, onDone }: {
  fields: Field[]; initial: Row; onSave: (d: Row) => Promise<{ ok: boolean; error?: string }>; onCancel: () => void; onDone: () => void;
}) {
  const [d, setD] = useState<Row>(Object.fromEntries(fields.map((f) => [f.key, initial[f.key] ?? ""])));
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form className="space-y-2 rounded-lg border border-blue/40 p-3" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await onSave(d);
        if (!r.ok) return setErr(r.error ?? "Error");
        onDone();
        router.refresh();
      });
    }}>
      {fields.map((f) => (
        <label key={f.key} className="block text-sm font-semibold">
          {f.label}
          {f.long
            ? <Textarea className="mt-1" value={d[f.key]} onChange={(e) => setD({ ...d, [f.key]: e.target.value })} />
            : <Input className="mt-1" value={d[f.key]} onChange={(e) => setD({ ...d, [f.key]: e.target.value })} />}
        </label>
      ))}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar"}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
      </div>
      {err && <p role="alert" className="text-sm font-semibold text-red">⚠ {err}</p>}
    </form>
  );
}
