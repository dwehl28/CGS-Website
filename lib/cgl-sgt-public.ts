import "server-only";
import { createHmac } from "node:crypto";
import { sgtExtractRows, sgtPlayerName, sgtProviderUserId, sgtRow, type SgtRow } from "./cgl-sgt-live";

export function sgtPublicIdentity(secret: string | undefined, club: string) {
  return (id: string, kind: "player" | "card" = "player") => {
    if (!secret || !/^[1-9]\d{0,15}$/.test(id)) return null;
    const hash = createHmac("sha256", secret).update(`cgl-sgt-v1:${kind}:${club}:${id}`).digest("base64url").slice(0, 24);
    return `${kind === "player" ? "p" : "c"}_${hash}`;
  };
}

export function createSgtPublicProjector(
  roster: SgtRow[],
  identity: ReturnType<typeof sgtPublicIdentity>,
  sanitize: (value: unknown) => unknown,
) {
  const handles = new Map<string, Set<string>>();
  for (const row of roster) {
    const id = sgtProviderUserId(row);
    const handle = sgtPlayerName(row).toLowerCase();
    if (!id || handle === "player") continue;
    const owners = handles.get(handle) ?? new Set<string>();
    owners.add(id);
    handles.set(handle, owners);
  }

  const project = (row: SgtRow, matchRoster = false, isCard = false) => {
    const clean = sgtRow(sanitize(row));
    delete clean.player_ref;
    delete clean.card_ref;
    const explicitIdentity = [row.user_id, row.userId, row.player_id, row.playerId].some((value) => value != null);
    const owners = handles.get(sgtPlayerName(row).toLowerCase());
    const id = sgtProviderUserId(row) ?? (matchRoster && !explicitIdentity && owners?.size === 1 ? [...owners][0] : null);
    const ref = id && identity(id);
    if (ref) clean.player_ref = ref;
    if (isCard) {
      const cardRef = identity(String(row.tournamentScorecardId ?? row.scorecard_id ?? ""), "card");
      if (cardRef) clean.card_ref = cardRef;
    }
    return clean;
  };

  return {
    rows: (value: unknown, matchRoster = false, isCard = false) => sgtExtractRows(value).slice(0, 2_000).map((row) => project(row, matchRoster, isCard)),
    stats: (value: unknown, matchRoster: boolean) => Object.fromEntries(Object.entries(sgtRow(value)).flatMap(([key, rows]) => {
      const entries = sgtExtractRows(rows, ["stats", "results", "leaders", "rows"]);
      return entries.length ? [[key, entries.slice(0, 2_000).map((row) => project(row, matchRoster))]] : [];
    })),
  };
}
