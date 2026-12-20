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

// The ALL tab already includes every grade. Neither grade tabs nor the
// "closest" summary are additional shots.
function allFlights(html: string) {
  const views = html.split(/<div\b[^>]*\sdata-flight-view\s*=\s*["']([^"']+)["'][^>]*>/i);
  if (views.length === 1) return html;
  for (let i = 1; i < views.length; i += 2) {
    if (views[i].toLowerCase() === "all") return views[i + 1];
  }
  return null;
}

function distanceFeet(text: string) {
  const match = /^(\d{1,4}(?:\.\d{1,3})?)(?:\s*(FT|IN))?(?:\s+(\d{1,2}(?:\.\d{1,3})?)\s*IN)?$/i.exec(text.trim());
  if (!match) return null;
  const [, value, unit, inches] = match;
  if (inches && (unit?.toUpperCase() !== "FT" || value.includes(".") || Number(inches) >= 12)) return null;
  return unit?.toUpperCase() === "IN" ? Number(value) / 12 : Number(value) + Number(inches ?? 0) / 12;
}

function readShots(html: string, round: number, hole: number, table: boolean) {
  const parts = table ? html.split(/<tr\b/i) : html.split(/<div\b[^>]*\bclass=["'][^"']*\bhole-leader-row\b[^"']*["']/i);
  const shots: SgtPublicCtpLeader[] = [];
  for (const part of parts.slice(1)) {
    const tag = part.slice(0, part.indexOf(">"));
    if (table && !/data-player-name=/i.test(tag)) continue;
    const name = /\bdata-player-name=["']([a-z0-9_. -]{1,64})["']/i.exec(tag)?.[1]?.trim();
    const distance = table
      ? /<td\b[^>]*\bclass=["'][^"']*\btotal\b[^"']*["'][^>]*>([^<]*)<\/td>/i.exec(part)
      : /<div\b[^>]*\bclass=["'][^"']*\bhole-leader-value\b[^"']*["'][^>]*>([^<]*)<\/div>/i.exec(part);
    const value = distance && distanceFeet(distance[1]);
    if (!name || value === null) return null;
    shots.push({ name, round, hole, value });
  }
  return shots;
}

type CtpHole = { round: number; hole: number; count: number; preview: SgtPublicCtpLeader[] };

export async function parseSgtPublicCtp(
  html: string,
  expand: (round: number, hole: number) => Promise<string>,
): Promise<SgtPublicCtpLeader[] | null> {
  const field = allFlights(html);
  if (!field) return null;
  const rounds = field.split(/<h3\b[^>]*>\s*ROUND\s+(\d{1,2})\s*<\/h3>/i);
  if (rounds.length === 1) return /<p\b[^>]*>\s*No shots recorded yet\.\s*<\/p>/i.test(field) ? [] : null;
  const holes = new Map<string, CtpHole>();
  for (let i = 1; i < rounds.length; i += 2) {
    const round = Number(rounds[i]);
    const sections = rounds[i + 1].split(/<div\b[^>]*\bclass=["'][^"']*\bhole-section\b[^"']*["'][^>]*>/i).slice(1);
    if (!round || !sections.length) return null;
    for (const section of sections) {
      const header = section.split(/<div\b[^>]*\bhole-leader-list\b/i, 1)[0].replace(/<[^>]*>/g, " ");
      const hole = Number(/\bHOLE\s+(\d+)\b/i.exec(header)?.[1]);
      const count = Number(/\b(\d+)\s+SHOTS?\b/i.exec(header)?.[1]);
      if (!(hole >= 1 && hole <= 18) || !Number.isSafeInteger(count) || !/\bFIELD AVG\s+[\d.]+\s*FT\b/i.test(header)) return null;
      const preview = readShots(section, round, hole, false);
      if (!preview || preview.length > count) return null;
      holes.set(round + "-" + hole, { round, hole, count, preview });
    }
  }

  // Busy holes only include five rows. Replace (never append to) that preview
  // with the matching full table, and don't publish an incomplete course.
  const lists = await Promise.all([...holes.values()].map(async ({ round, hole, count, preview }) => {
    if (preview.length === count) return preview;
    const page = await expand(round, hole);
    if (Number(/<h5\b[^>]*>\s*ROUND\s+(\d+)\s*<\/h5>/i.exec(page)?.[1]) !== round ||
        Number(/<p\b[^>]*>\s*HOLE\s+(\d+)\s*<\/p>/i.exec(page)?.[1]) !== hole) return null;
    const table = allFlights(page)?.match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0];
    if (!table || !/>\s*DTP\s*\(ft\)\s*<\/th>/i.test(table)) return null;
    const rows = readShots(table, round, hole, true);
    return rows?.length === count ? rows : null;
  }));
  if (lists.some((list) => !list)) return null;
  return lists.flatMap((list) => list ?? []).sort((a, b) => a.value - b.value || a.round - b.round || a.hole - b.hole);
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
