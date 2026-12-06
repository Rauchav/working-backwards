import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { as, freshDb } from "./db";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const OWNER = id(1), CONS = id(2), FACI = id(3), SOCIO = id(4), OUTSIDER = id(5), NEWBIE = id(6);
const V1 = id(100), V2 = id(200), VER1 = id(101), VER2 = id(201);
const Q1 = id(111), Q2 = id(112), GATE1 = id(121), Q_V2 = id(211);

let db: PGlite;

async function seed() {
  for (const [uid, email] of [[OWNER, "o@x"], [CONS, "c@x"], [FACI, "f@x"], [SOCIO, "s@x"], [OUTSIDER, "x@x"], [NEWBIE, "n@x"]]) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [uid, email]);
  }
  await db.exec(`
    insert into ventures (id, name, status, join_code, created_by) values
      ('${V1}', 'Idea Uno', 'published', 'CODE1', '${OWNER}'),
      ('${V2}', 'Idea Dos', 'published', 'CODE2', '${OUTSIDER}');
    insert into venture_content_versions (id, venture_id, version, status) values
      ('${VER1}', '${V1}', 1, 'published'), ('${VER2}', '${V2}', 1, 'published');
    update ventures set content_version_id = '${VER1}' where id = '${V1}';
    update ventures set content_version_id = '${VER2}' where id = '${V2}';
    insert into content_questions (id, version_id, venture_id, phase_number, prompt) values
      ('${Q1}', '${VER1}', '${V1}', 1, '¿Quién es el cliente?'),
      ('${Q2}', '${VER1}', '${V1}', 1, '¿Qué problema resuelve?'),
      ('${Q_V2}', '${VER2}', '${V2}', 1, 'Pregunta de otra idea');
    insert into content_gate_items (id, version_id, venture_id, phase_number, text) values
      ('${GATE1}', '${VER1}', '${V1}', 1, 'Cliente objetivo acordado');
    insert into venture_phases (venture_id, phase_number, status)
      select '${V1}', n, case when n = 0 then 'closed' when n = 1 then 'open' else 'locked' end from generate_series(0, 5) n;
    insert into venture_phases (venture_id, phase_number, status)
      select '${V2}', n, case when n = 1 then 'open' else 'locked' end from generate_series(0, 5) n;
    insert into venture_members (venture_id, user_id, role, status, full_name, committed_at) values
      ('${V1}', '${CONS}', 'consolidator', 'active', 'Cons', now()),
      ('${V1}', '${FACI}', 'facilitator', 'active', 'Faci', now()),
      ('${V1}', '${SOCIO}', 'partner', 'active', 'Socio', now()),
      ('${V2}', '${OUTSIDER}', 'consolidator', 'active', 'Otro', now());
  `);
}

const answer = (uid: string, q: string, body = "respuesta", round = 1) =>
  as(db, uid, `insert into answers (venture_id, phase_number, round, question_id, user_id, body, tag) values ($1, 1, $5, $2, $3, $4, 'H')`, [V1, q, uid, body, round]);

async function everyoneSubmits() {
  for (const u of [CONS, FACI, SOCIO]) {
    await answer(u, Q1);
    await answer(u, Q2);
    await as(db, u, `select submit_phase($1, 1)`, [V1]);
  }
}

const countAnswersOf = async (viewer: string, author: string) =>
  (await as<{ n: number }>(db, viewer, `select count(*)::int n from answers where user_id = $1`, [author]))[0].n;

beforeEach(async () => {
  db = await freshDb();
  await seed();
});

describe("aislamiento", () => {
  it("un usuario sin membresía no ve nada de la idea", async () => {
    await answer(SOCIO, Q1);
    for (const t of ["ventures", "venture_members", "venture_phases", "content_questions", "answers"]) {
      const rows = await as(db, NEWBIE, `select * from ${t} where ${t === "ventures" ? "id" : "venture_id"} = $1`, [V1]);
      expect(rows, t).toHaveLength(0);
    }
  });

  it("las ideas están aisladas entre sí", async () => {
    const ventures = await as<{ id: string }>(db, CONS, `select id from ventures`);
    expect(ventures.map((v) => v.id)).toEqual([V1]);
    expect(await as(db, CONS, `select * from content_questions where venture_id = $1`, [V2])).toHaveLength(0);
    // cannot answer another idea's question by spoofing venture_id
    await expect(as(db, CONS, `insert into answers (venture_id, phase_number, question_id, user_id, body) values ($1, 1, $2, $3, 'x')`, [V1, Q_V2, CONS])).rejects.toThrow();
  });

  it("anónimo no ve nada", async () => {
    expect(await as(db, null, `select * from ventures`)).toHaveLength(0);
  });
});

describe("respuestas ciegas", () => {
  it("nadie lee respuestas ajenas antes de publicar la matriz", async () => {
    await answer(SOCIO, Q1);
    expect(await countAnswersOf(SOCIO, SOCIO)).toBe(1);
    expect(await countAnswersOf(CONS, SOCIO)).toBe(0);
    expect(await countAnswersOf(FACI, SOCIO)).toBe(0);
    expect(await countAnswersOf(OWNER, SOCIO)).toBe(0);
  });

  it("el Consolidador lee al consolidar; los demás solo al publicar", async () => {
    await everyoneSubmits();
    expect(await countAnswersOf(CONS, SOCIO)).toBe(0); // all submitted, but not consolidating yet
    await as(db, CONS, `select start_consolidation($1, 1)`, [V1]);
    expect(await countAnswersOf(CONS, SOCIO)).toBe(2);
    expect(await countAnswersOf(FACI, SOCIO)).toBe(0);
    await as(db, CONS, `select publish_matrix($1, 1)`, [V1]);
    expect(await countAnswersOf(FACI, SOCIO)).toBe(2);
    expect(await countAnswersOf(SOCIO, FACI)).toBe(2);
  });

  it("no se puede consolidar antes de que todos entreguen o venza el plazo", async () => {
    await answer(SOCIO, Q1);
    await expect(as(db, CONS, `select start_consolidation($1, 1)`, [V1])).rejects.toThrow(/not_all_submitted/);
    await db.query(`update venture_phases set due_at = now() - interval '1 hour' where venture_id = $1 and phase_number = 1`, [V1]);
    await as(db, CONS, `select start_consolidation($1, 1)`, [V1]);
  });

  it("enviar exige todo respondido y bloquea la edición", async () => {
    await answer(SOCIO, Q1);
    await expect(as(db, SOCIO, `select submit_phase($1, 1)`, [V1])).rejects.toThrow(/incomplete_answers/);
    await answer(SOCIO, Q2);
    await as(db, SOCIO, `select submit_phase($1, 1)`, [V1]);
    await as(db, SOCIO, `update answers set body = 'cambiada' where user_id = $1`, [SOCIO]);
    const rows = await as<{ body: string }>(db, SOCIO, `select body from answers where user_id = $1`, [SOCIO]);
    expect(rows.every((r) => r.body === "respuesta")).toBe(true);
  });
});

describe("permisos por rol", () => {
  it("abrir una fase exige su fecha límite y reunión (cronograma progresivo)", async () => {
    await db.query(`update venture_phases set status = 'closed' where venture_id = $1 and phase_number = 1`, [V1]);
    await expect(as(db, CONS, `select open_phase($1, 2)`, [V1])).rejects.toThrow(/schedule_required/);
    await as(db, CONS, `select set_phase_schedule($1, 2, null, now() + interval '5 days', now() + interval '8 days')`, [V1]);
    await as(db, CONS, `select open_phase($1, 2)`, [V1]);
  });

  it("un Socio no consolida, no publica, no cierra ni aprueba", async () => {
    await everyoneSubmits();
    for (const fn of ["start_consolidation($1, 1)", "publish_matrix($1, 1)", "close_phase($1, 1, 'porque sí')", "open_phase($1, 2)"]) {
      await expect(as(db, SOCIO, `select ${fn}`, [V1]), fn).rejects.toThrow(/forbidden/);
    }
    await expect(as(db, FACI, `select publish_matrix($1, 1)`, [V1])).rejects.toThrow(/forbidden/);
  });

  it("un miembro no puede activarse ni cambiarse el rol a sí mismo", async () => {
    await as(db, NEWBIE, `select join_venture('CODE1')`);
    await expect(as(db, NEWBIE, `update venture_members set status = 'active' where user_id = $1`, [NEWBIE])).rejects.toThrow(/permission denied/);
    await expect(as(db, NEWBIE, `update venture_members set role = 'consolidator' where user_id = $1`, [NEWBIE])).rejects.toThrow(/permission denied/);
    // pending: sees the idea name, not its content
    expect(await as(db, NEWBIE, `select name from ventures`)).toEqual([{ name: "Idea Uno" }]);
    expect(await as(db, NEWBIE, `select * from content_questions`)).toHaveLength(0);
    // role already taken
    await expect(as(db, NEWBIE, `select choose_role($1, 'consolidator')`, [V1])).rejects.toThrow(/role_taken/);
    await as(db, NEWBIE, `select choose_role($1, 'partner')`, [V1]);
    // only Consolidator/owner approves
    const [{ id: mid }] = await as<{ id: string }>(db, NEWBIE, `select id from venture_members where user_id = $1`, [NEWBIE]);
    await expect(as(db, SOCIO, `select approve_member($1, true)`, [mid])).rejects.toThrow(/forbidden/);
    await as(db, CONS, `select approve_member($1, true)`, [mid]);
    expect(await as(db, NEWBIE, `select * from content_questions`)).toHaveLength(2);
  });
});

describe("puertas y orden de fases", () => {
  async function toPublished() {
    await everyoneSubmits();
    await as(db, CONS, `select start_consolidation($1, 1)`, [V1]);
    await as(db, CONS, `select publish_matrix($1, 1)`, [V1]);
  }
  const vote = (u: string, ok: boolean) =>
    as(db, u, `insert into gate_votes (venture_id, phase_number, round, gate_item_id, user_id, accepted) values ($1, 1, 1, $2, $3, $4)`, [V1, GATE1, u, ok]);
  const phaseStatus = async (n: number) =>
    (await db.query<{ status: string }>(`select status from venture_phases where venture_id = $1 and phase_number = $2`, [V1, n])).rows[0].status;

  it("la fase siguiente queda con candado hasta cerrar la puerta", async () => {
    await expect(as(db, CONS, `select open_phase($1, 2)`, [V1])).rejects.toThrow(/previous_phase_not_closed/);
    await toPublished();
    await vote(CONS, true);
    await vote(FACI, true);
    await vote(SOCIO, false);
    await expect(as(db, CONS, `select close_phase($1, 1)`, [V1])).rejects.toThrow(/gate_not_unanimous/);
    expect(await phaseStatus(2)).toBe("locked");
    await as(db, SOCIO, `update gate_votes set accepted = true where user_id = $1`, [SOCIO]);
    // progressive schedule: the next phase opens only with its deadline and meeting
    await expect(as(db, CONS, `select close_phase($1, 1)`, [V1])).rejects.toThrow(/schedule_required/);
    await as(db, CONS, `select set_phase_schedule($1, 2, null, now() + interval '5 days', now() + interval '8 days')`, [V1]);
    await as(db, CONS, `select close_phase($1, 1)`, [V1]);
    expect(await phaseStatus(1)).toBe("closed");
    expect(await phaseStatus(2)).toBe("open");
  });

  it("forzar el cierre exige motivo y queda registrado", async () => {
    await toPublished();
    await as(db, CONS, `select set_phase_schedule($1, 2, null, now() + interval '5 days', now() + interval '8 days')`, [V1]);
    await as(db, CONS, `select close_phase($1, 1, 'Socio ausente, acordado por correo')`, [V1]);
    const log = await as<{ action: string }>(db, CONS, `select action from audit_log where action = 'phase.close'`);
    expect(log).toHaveLength(1);
  });

  it("ronda de validación: exige reunión posterior a la fecha límite; solo lo pendiente, respuestas anteriores siguen visibles", async () => {
    await toPublished();
    await expect(as(db, CONS, `select new_round($1, 1, $2, now() + interval '3 days', now() + interval '2 days')`, [V1, [Q2]])).rejects.toThrow(/meeting_before_due/);
    await as(db, CONS, `select new_round($1, 1, $2, now() + interval '3 days', now() + interval '5 days')`, [V1, [Q2]]);
    const [ph] = await as<{ meeting_at: string | null; round: number }>(db, CONS, `select meeting_at, round from venture_phases where venture_id = $1 and phase_number = 1`, [V1]);
    expect(ph.round).toBe(2);
    expect(ph.meeting_at).not.toBeNull();
    expect(await phaseStatus(1)).toBe("open");
    expect(await countAnswersOf(FACI, SOCIO)).toBe(2); // round 1 stays published
    await answer(SOCIO, Q2, "ronda 2", 2);
    await expect(answer(SOCIO, Q2, "ronda vieja", 1)).rejects.toThrow(); // closed round
    expect(await countAnswersOf(FACI, SOCIO)).toBe(2); // round-2 answer is blind
  });
});

describe("publicación de contenido", () => {
  it("solo el owner publica; al publicar se crean las fases y el código de invitación", async () => {
    const V3 = id(300), VER3 = id(301);
    await db.exec(`
      insert into ventures (id, name, created_by) values ('${V3}', 'Borrador', '${OWNER}');
      insert into venture_content_versions (id, venture_id, version) values ('${VER3}', '${V3}', 1);
      insert into content_questions (version_id, venture_id, phase_number, prompt) values ('${VER3}', '${V3}', 1, 'Pregunta');
    `);
    // owner edits the draft through RLS
    await as(db, OWNER, `update content_questions set prompt = 'Editada' where version_id = $1`, [VER3]);
    await expect(as(db, CONS, `select publish_content_version($1)`, [VER3])).rejects.toThrow(/forbidden/);
    await as(db, OWNER, `select publish_content_version($1)`, [VER3]);
    const [v] = await as<{ status: string; join_code: string }>(db, OWNER, `select status, join_code from ventures where id = $1`, [V3]);
    expect(v.status).toBe("published");
    expect(v.join_code).toMatch(/^[0-9A-F]{8}$/);
    expect(await as(db, OWNER, `select * from venture_phases where venture_id = $1`, [V3])).toHaveLength(6);
    // published content is frozen
    await as(db, OWNER, `update content_questions set prompt = 'Otra' where version_id = $1`, [VER3]);
    expect((await as<{ prompt: string }>(db, OWNER, `select prompt from content_questions where version_id = $1`, [VER3]))[0].prompt).toBe("Editada");
    // a new version needs a reason and copies the content
    await expect(as(db, OWNER, `select new_content_version($1, '')`, [V3])).rejects.toThrow(/reason_required/);
    const [{ new_content_version: ver2 }] = await as<{ new_content_version: string }>(db, OWNER, `select new_content_version($1, 'Ajuste de preguntas')`, [V3]);
    expect(await as(db, OWNER, `select * from content_questions where version_id = $1`, [ver2])).toHaveLength(1);
    await as(db, OWNER, `select publish_content_version($1)`, [ver2]);
    const [cur] = await as<{ content_version_id: string }>(db, OWNER, `select content_version_id from ventures where id = $1`, [V3]);
    expect(cur.content_version_id).toBe(ver2);
  });
});

describe("fases solo con bloques", () => {
  it("enviar un bloque cuenta como entrega y habilita la consolidación", async () => {
    const B0 = id(130);
    await db.exec(`
      insert into content_blocks (id, version_id, venture_id, phase_number, block_type, title) values ('${B0}', '${VER1}', '${V1}', 0, 'unclear_points', 'Puntos no claros');
      update venture_phases set status = 'open' where venture_id = '${V1}' and phase_number = 0;
      update venture_phases set status = 'locked' where venture_id = '${V1}' and phase_number = 1;`);
    // nothing written yet: submit must fail
    await expect(as(db, SOCIO, `select submit_phase($1, 0)`, [V1])).rejects.toThrow(/incomplete_answers/);
    for (const u of [CONS, FACI, SOCIO]) {
      await as(db, u, `insert into block_responses (venture_id, phase_number, block_id, user_id, data) values ($1, 0, $2, $3, '{"rows":[{"unclear":"x"}]}')`, [V1, B0, u]);
      await as(db, u, `select submit_phase($1, 0)`, [V1]);
    }
    const prog = await as<{ submitted: boolean }>(db, CONS, `select submitted from phase_progress($1, 0)`, [V1]);
    expect(prog.every((p) => p.submitted)).toBe(true);
    await as(db, CONS, `select start_consolidation($1, 0)`, [V1]);
    expect(await as(db, OUTSIDER, `select has_submitted($1, 0, 1, $2) as s`, [V1, SOCIO])).toEqual([{ s: false }]);
    await expect(as(db, null, `select has_submitted($1, 0, 1, $2)`, [V1, SOCIO])).rejects.toThrow(/permission denied/);
    // no consolidation rows and no gate items: publish and close still work
    await as(db, CONS, `select publish_matrix($1, 0)`, [V1]);
    expect(await as(db, FACI, `select * from block_responses where phase_number = 0 and user_id = $1`, [SOCIO])).toHaveLength(1);
    await as(db, CONS, `select set_phase_schedule($1, 1, null, now() + interval '5 days', now() + interval '8 days')`, [V1]);
    await as(db, CONS, `select close_phase($1, 0)`, [V1]);
    const [{ status }] = await as<{ status: string }>(db, CONS, `select status from venture_phases where venture_id = $1 and phase_number = 1`, [V1]);
    expect(status).toBe("open");
  });
});
