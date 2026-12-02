import "server-only";

/** Platform owners come from OWNER_EMAILS (comma-separated). */
export function isOwnerEmail(email: string | null | undefined) {
  if (!email) return false;
  const owners = (process.env.OWNER_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return owners.includes(email.toLowerCase());
}
