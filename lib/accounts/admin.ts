/**
 * Permanent platform administrator identity.
 *
 * Only this owner email receives the "admin" role (both on email sign-up and on
 * Google Sign-In) so a fresh database or random visitor can never claim admin
 * access, and the owner can always recover full control via Google Sign-In.
 */
const DEFAULT_ADMIN_EMAIL = "baskinltd@gmail.com";

function canonicalEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const [local, domain] = clean.split("@");
  if (!local || !domain) return clean;
  // Gmail ignores dots in the local part (baskin.ltd@gmail.com === baskinltd@gmail.com).
  if (domain === "gmail.com" || domain === "googlemail.com") {
    return `${local.replace(/\./g, "")}@gmail.com`;
  }
  return clean;
}

export function isPlatformAdmin(email: string | undefined | null): boolean {
  if (!email) return false;
  const target = canonicalEmail(email);
  const configured = [
    DEFAULT_ADMIN_EMAIL,
    ...(process.env.PLATFORM_ADMIN_EMAIL || "").split(","),
    ...(process.env.ADMIN_EMAIL || "").split(","),
  ]
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map(canonicalEmail);
  return configured.includes(target);
}

export function roleForEmail(email: string): "admin" | "owner" {
  return isPlatformAdmin(email) ? "admin" : "owner";
}
