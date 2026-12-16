import { isCglSetupId } from "./cgl-round-email";

export const weeklyEmail = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";

export function weeklySetupId(value: unknown) {
  const id = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value;
  return isCglSetupId(id) ? id : null;
}

export function weeklySetupEvidence({ recipient, rosterEmail, accountEmail, confirmed, rosterId, memberId, auditedLink, conflicting }: {
  recipient: string; rosterEmail: unknown; accountEmail: unknown; confirmed: boolean; rosterId: unknown; memberId: unknown;
  auditedLink: boolean; conflicting?: boolean;
}) {
  if (!recipient || !confirmed || weeklyEmail(rosterEmail) !== recipient || weeklyEmail(accountEmail) !== recipient || conflicting) return null;
  const provider = weeklySetupId(rosterId), local = weeklySetupId(memberId);
  // A roster value corroborated by a confirmed member is stronger evidence than a legacy link-request row alone.
  if (provider && provider === local) return provider;
  return !provider && auditedLink ? local : null;
}
