export type SgtPublicStatLeader = { name: string; value: number };
export type SgtPublicCtpLeader = SgtPublicStatLeader & { hole: number; round: number };
export type SgtPublicEventStats = {
  coursePins?: { tournament: string; leaders: SgtPublicCtpLeader[] }[];
  closest: SgtPublicCtpLeader[] | null;
  drivingDistance: SgtPublicStatLeader[] | null;
  feetPuttsMade: SgtPublicStatLeader[] | null;
};

const username = "([a-z0-9_\\-]{1,48})";
const amount = "(\\d{1,4}(?:\\.\\d{1,3})?)";
const closest = new RegExp(
  `CLOSEST\\s*<span\\b[^>]*>\\s*${username}\\s*</span>\\s*<span\\b[^>]*>[^<]*</span>\\s*<span\\b[^>]*>\\s*(?:${amount}\\s*FT(?:\\s+${amount}\\s*IN)?|${amount}\\s*IN)\\s*</span>\\s*<span\\b[^>]*>[^<]*</span>\\s*HOLE\\s+(\\d{1,2})`,
  "i",
);

export function parseSgtPublicCtp(html: string): SgtPublicCtpLeader[] | null {
  const rounds = html.split(/<h3\b[^>]*>\s*ROUND\s+(\d{1,2})\s*<\/h3>/i);
  if (rounds.length === 1) return /<p\b[^>]*>\s*No shots recorded yet\.\s*<\/p>/i.test(html) ? [] : null;
  const leaders: SgtPublicCtpLeader[] = [];
  for (let index = 1; index < rounds.length; index += 2) {
    const summary = /<div\b[^>]*class=['"][^'"]*\bhole-round-best\b[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i.exec(rounds[index + 1]);
    const match = summary?.[1].match(closest);
    if (!match) return null;
    const [, name, feet, extraInches, onlyInches, number] = match;
    const hole = Number(number);
    const round = Number(rounds[index]);
    if (hole < 1 || hole > 18 || round < 1 || (extraInches && (Number(extraInches) >= 12 || feet.includes(".")))) return null;
    leaders.push({ name, value: Number(feet ?? 0) + Number(extraInches ?? onlyInches ?? 0) / 12, hole, round });
  }
  return leaders.toSorted((a, b) => a.value - b.value || a.round - b.round);
}

export function parseSgtPublicDistanceStats(html: string) {
  const block = /(?=<div\b[^>]*\bdata-view-all-subtype=['"])/i;
  const parts = html.split(block);
  function read(type: "drivingDistance" | "feetPuttsMade", unit: "YDS" | "FT"): SgtPublicStatLeader[] | null {
    if (/No (?:statistics|stats) (?:recorded|available)(?: yet)?/i.test(html)) return [];
    const group = parts.find((part) => new RegExp(`^<div\\b[^>]*data-view-all-subtype=['"]${type}['"]`, "i").test(part));
    if (!group) return null;
    const nameThenAmount = new RegExp(
      `<a\\b[^>]*class=['"][^'"]*\\bstat-(leader|runner)-name\\b[^'"]*['"][^>]*>\\s*${username}\\s*</a>\\s*<(?:div|span)\\b[^>]*class=['"][^'"]*\\bstat-(?:leader|runner)-value\\b[^'"]*['"][^>]*>\\s*${amount}\\s*(?:<span\\b[^>]*>\\s*)?${unit}\\b`,
      "gi",
    );
    const matches = [...group.matchAll(nameThenAmount)];
    return matches[0]?.[1].toLowerCase() === "leader"
      ? matches.slice(0, 3).map(([, , name, value]) => ({ name, value: Number(value) }))
      : null;
  }
  return { drivingDistance: read("drivingDistance", "YDS"), feetPuttsMade: read("feetPuttsMade", "FT") };
}
