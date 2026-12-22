import { isCglSetupId } from "./cgl-round-email";
import { sgtProviderUserId, type SgtRow } from "./cgl-sgt-live";

export const weeklyEmail = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";

export function weeklySetupId(value: unknown) {
  const id = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value;
  return isCglSetupId(id) ? id : null;
}

// Never infer a guest's private number from a public handle or a scorecard.
// Require a single active owner in both private SGT rosters, including aliases.
export function weeklyGuestSetupEvidence(tour: SgtRow[], club: SgtRow[], player: {
  playerId: string; email: string; name: string;
}) {
  const email = weeklyEmail(player.email), username = weeklyEmail(player.name);
  if (!email || !username || !player.playerId) return null;
  const record = tour.find(row => sgtProviderUserId(row) === player.playerId);
  const setup = weeklySetupId(record?.user_game_id);
  if (!setup || /^0+$/.test(setup)) return null;
  for (const roster of [tour, club]) {
    const matches = roster.filter(row =>
      sgtProviderUserId(row) === player.playerId || weeklyEmail(row.user_email) === email ||
      weeklyEmail(row.user_name) === username || weeklySetupId(row.user_game_id) === setup);
    const owner = matches[0];
    if (matches.length !== 1 || !["true","1"].includes(String(owner.user_active)) ||
        sgtProviderUserId(owner) !== player.playerId || weeklyEmail(owner.user_email) !== email ||
        weeklyEmail(owner.user_name) !== username || weeklySetupId(owner.user_game_id) !== setup) return null;
  }
  return setup;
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
