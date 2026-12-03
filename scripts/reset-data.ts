// npm run reset:data -- [--dry-run] [--backup] (--only-tests | --all) [--confirm "BORRAR TODO"] [--no-backup]
// See docs/RESET.md. Never deletes the schema, the code, the method templates or OWNER_EMAILS accounts.
import { mkdirSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { admin, arg, flag, ownerEmails } from "./_admin";
import { backupData, executeReset, planReset } from "@/lib/reset";

async function main() {
  const mode = flag("all") ? "all" : flag("only-tests") ? "tests" : null;
  if (!mode) throw new Error("Indica --only-tests (solo ideas de prueba) o --all (todo). Agrega --dry-run para solo contar.");
  const db = admin();
  const plan = await planReset(db, mode, ownerEmails());
  console.log(`\nModo: ${mode === "all" ? "TODO (todas las ideas y usuarios no propietarios)" : "solo ideas de prueba"}`);
  console.log(`Ideas: ${plan.ventures.length}${plan.ventures.length ? " → " + plan.ventures.map((v) => `${v.name}${v.is_test ? " [PRUEBA]" : ""}`).join(", ") : ""}`);
  console.log(`Usuarios a borrar: ${plan.users.length}${plan.users.length ? " → " + plan.users.map((u) => u.email).join(", ") : ""}`);
  console.log(`Archivos de Storage: ${plan.files.length}`);
  console.log("Filas:", Object.entries(plan.counts).filter(([, n]) => n).map(([t, n]) => `${t}=${n}`).join(" ") || "ninguna");
  console.log(`Se conservan: esquema, código, plantillas del método y las cuentas de OWNER_EMAILS (${ownerEmails().join(", ")}).`);
  if (flag("dry-run")) return console.log("\n(--dry-run: no se borró nada)");
  if (!plan.ventures.length && !plan.users.length) return console.log("\nNo hay nada que borrar.");

  if (mode === "all") {
    let typed = arg("confirm");
    if (typed !== "BORRAR TODO") {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      typed = (await rl.question('\nEscribe "BORRAR TODO" para confirmar: ')).trim();
      rl.close();
    }
    if (typed !== "BORRAR TODO") throw new Error("Confirmación incorrecta. No se borró nada.");
  }
  if (flag("backup") || (mode === "all" && !flag("no-backup"))) {
    mkdirSync("backups", { recursive: true });
    const file = `backups/reset-${mode}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    writeFileSync(file, JSON.stringify(await backupData(db, plan), null, 2));
    console.log(`✔ Respaldo guardado en ${file} (contiene datos personales: no lo subas al repositorio).`);
  }
  await executeReset(db, plan, { mode });
  const after = await planReset(db, mode, ownerEmails());
  console.log(`✔ Reinicio hecho. Quedan: ${after.ventures.length} ideas ${mode === "tests" ? "de prueba" : ""}, ${after.users.length} usuarios afectables.`);
}
main().catch((e) => { console.error("✖", e.message); process.exit(1); });
