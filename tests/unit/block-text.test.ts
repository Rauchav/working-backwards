import { describe, expect, it } from "vitest";
import { blockLines } from "@/lib/block-text";

describe("texto de bloques para el acta", () => {
  it("usa las etiquetas propias de la idea y omite filas vacías", () => {
    const config = { columns: [{ key: "a", label: "Columna A" }, { key: "b", label: "Columna B" }] };
    expect(blockLines("unclear_points", config, { rows: [{ a: "x", b: "" }, { a: "", b: "" }] })).toEqual(["Columna A: x · Columna B: —"]);
    expect(blockLines("position", { fields: [{ key: "f1", label: "Mi decisión" }] }, { fields: { f1: "GO" } })).toEqual(["Mi decisión: GO"]);
    expect(blockLines("unclear_points", null, null)).toEqual(["(sin respuesta)"]);
  });
});
