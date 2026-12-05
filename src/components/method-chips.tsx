import { METHODS, onlyMethods } from "@/method/blueprint";

/** Read-only list of evidence methods (encuesta, entrevista…). */
export function MethodChips({ methods, className }: { methods: unknown; className?: string }) {
  const ms = onlyMethods(methods);
  if (!ms.length) return null;
  return (
    <span className={`inline-flex flex-wrap gap-1 ${className ?? ""}`}>
      {ms.map((m) => (
        <span key={m} title={METHODS[m].help} className="rounded-full bg-blue/10 px-2 py-0.5 text-xs font-medium text-blue ring-1 ring-inset ring-blue/25">
          {METHODS[m].label}
        </span>
      ))}
    </span>
  );
}
