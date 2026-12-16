import { sgtCardProgress, sgtNumber, sgtProviderUserId, sgtRows, sgtScore } from "./cgl-sgt-live";
import { CGL_SUMMER_SWING_BONUS_ID, CGL_SUMMER_SWING_EVENT_IDS } from "./cgl-summer-swing";

export function observeWeeklyCards(
  tournament: string, feed: unknown, previous: Record<string, unknown>, now: string,
  identity: (id: string, kind?: "player" | "card") => string | null,
) {
  const out: Record<string, string> = {};
  if (![...CGL_SUMMER_SWING_EVENT_IDS, CGL_SUMMER_SWING_BONUS_ID].includes(tournament) || !Number.isFinite(Date.parse(now))) return out;
  for (const [key, value] of Object.entries(previous).slice(0, 2000)) {
    if (/^p_[A-Za-z0-9_-]{24}:\d{1,16}:c_[A-Za-z0-9_-]{24}$/.test(key) && key.split(":")[1] === tournament &&
      typeof value === "string" && Number.isFinite(Date.parse(value)) && Date.parse(value) <= Date.parse(now)) out[key] = value;
  }
  const groups = new Map<string, ReturnType<typeof sgtRows>>();
  for (const row of sgtRows(feed)) {
    const player = sgtProviderUserId(row);
    if (player) groups.set(player, [...(groups.get(player) ?? []), row]);
  }
  for (const [playerId, entries] of groups) {
    if (entries.length !== 1) continue;
    const [row] = entries;
    if (/disputed|review/i.test(String(row.status ?? ""))) continue;
    const progress = sgtCardProgress(row, 18);
    const holes = progress.holes.filter((hole) => hole.gross !== null && hole.net !== null && hole.par !== null);
    const gross = sgtScore(row,"gross"), nett = sgtScore(row,"net");
    const par = holes.reduce((sum,hole) => sum + hole.par!,0);
    if (!progress.completed || holes.length !== 18 || gross === null || nett === null ||
      holes.reduce((sum,hole) => sum + hole.net!,0) !== nett ||
      [sgtNumber(row.toPar_gross), sgtNumber(row.toPar_net)].some((score,index) => score !== null && score !== (index ? nett : gross) - par)) continue;
    const p = identity(playerId), c = identity(String(row.tournamentScorecardId ?? row.scorecard_id ?? ""), "card");
    if (!p || !c) continue;
    const key = [p, tournament, c].join(":");
    if (!out[key] && Object.keys(out).length < 2000) out[key] = now;
  }
  return out;
}
