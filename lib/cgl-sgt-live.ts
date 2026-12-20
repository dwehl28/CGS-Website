export type SgtRow = Record<string, unknown>;
export type SgtScoreMode = "gross" | "net";

export type SgtHole = {
  hole: number;
  par: number | null;
  gross: number | null;
  net: number | null;
  strokeIndex: number | null;
};

export type SgtLeaderboardEntry = {
  key: string;
  playerRef: string | null;
  name: string;
  position: number;
  tied: boolean;
  total: number | null;
  toPar: number | null;
  holesPlayed: number;
  holeCount: number;
  roundsCompleted: number;
  currentRound: number;
  status: "waiting" | "live" | "finished" | "incomplete";
  thru: string;
  cards: SgtRow[];
};

export type SgtStatEntry = {
  name: string;
  playerRef: string | null;
  value: number;
  average: number | null;
};

export type SgtStatCategory = {
  key: string;
  label: string;
  shortLabel: string;
  description: string;
  unit: string;
  precision: number;
  signed: boolean;
  entries: SgtStatEntry[];
};

type StatDefinition = Omit<SgtStatCategory, "key" | "entries"> & {
  valueKeys: string[];
  lowerIsBetter?: boolean;
};

const STAT_DEFINITIONS: Record<string, StatDefinition> = {
  drivingDistance: {
    label: "Driving distance",
    shortLabel: "Drive",
    description: "Matches Driving Distance in SGT's Statistics tab, not its separate Long Drive leaderboard.",
    valueKeys: ["longest_drive", "long_drive"],
    unit: " yd",
    precision: 2,
    signed: false,
  },
  drivingAccuracy: {
    label: "Fairways hit",
    shortLabel: "FIR",
    description: "Percentage of eligible fairways hit.",
    valueKeys: ["fir_percent", "fairwayspcthit", "drivingAccuracy", "percentage"],
    unit: "%",
    precision: 1,
    signed: false,
  },
  greenAccuracy: {
    label: "Greens in regulation",
    shortLabel: "GIR",
    description: "Percentage of greens reached in regulation.",
    valueKeys: ["gir_percent", "GIR", "greenAccuracy", "percentage"],
    unit: "%",
    precision: 1,
    signed: false,
  },
  girAccuracy: {
    label: "Greens in regulation",
    shortLabel: "GIR",
    description: "Percentage of greens reached in regulation.",
    valueKeys: ["GIR", "gir_percent", "girAccuracy", "percentage"],
    unit: "%",
    precision: 1,
    signed: false,
  },
  girProx: {
    label: "GIR proximity",
    shortLabel: "GIR prox",
    description: "Average proximity after a green-in-regulation approach.",
    valueKeys: ["girProx", "gir_prox", "proximity"],
    unit: "ft",
    precision: 1,
    signed: false,
    lowerIsBetter: true,
  },
  closestToPin: {
    label: "Closest to pin",
    shortLabel: "CTP",
    description: "Closest recorded approach to the pin.",
    valueKeys: ["closest_to_pin", "closestToPin", "proximity", "distance"],
    unit: "ft",
    precision: 1,
    signed: false,
    lowerIsBetter: true,
  },
  scoringAverage: {
    label: "Scoring average",
    shortLabel: "Scoring",
    description: "Average gross score recorded in SGT.",
    valueKeys: ["scoring_avg", "scoring_average", "average_score"],
    unit: "",
    precision: 1,
    signed: false,
    lowerIsBetter: true,
  },
  puttsPerRound: {
    label: "Putts per round",
    shortLabel: "Putts / rnd",
    description: "Average putts per completed round.",
    valueKeys: ["putts_per_round", "puttsperRND"],
    unit: "",
    precision: 1,
    signed: false,
    lowerIsBetter: true,
  },
  puttsPerGIR: {
    label: "Putts per GIR",
    shortLabel: "Putts / GIR",
    description: "Average putts after reaching a green in regulation.",
    valueKeys: ["putts_per_gir", "puttsPerGIR", "average"],
    unit: "",
    precision: 2,
    signed: false,
    lowerIsBetter: true,
  },
  feetPuttsMade: {
    label: "Putting distance made per round",
    shortLabel: "Putting",
    description: "Average total distance of putts made per round.",
    valueKeys: ["putts_feet_per_round", "puttsftperRND"],
    unit: " ft",
    precision: 2,
    signed: false,
  },
  sandSave: {
    label: "Sand saves",
    shortLabel: "Sand save",
    description: "Percentage of bunker attempts saved.",
    valueKeys: ["sand_save_percent", "sandpcthit"],
    unit: "%",
    precision: 1,
    signed: false,
  },
  scramble: {
    label: "Scrambling",
    shortLabel: "Scramble",
    description: "Percentage of missed greens converted into par or better.",
    valueKeys: ["scramble_percent", "scramblepcthit"],
    unit: "%",
    precision: 1,
    signed: false,
  },
  scrambling: {
    label: "Scrambling",
    shortLabel: "Scramble",
    description: "Percentage of missed greens converted into par or better.",
    valueKeys: ["scramble_percent", "scramblepcthit"],
    unit: "%",
    precision: 1,
    signed: false,
  },
  birdies: countStat("Birdies", "Birdies", "Total birdies recorded."),
  eagles: countStat("Eagles", "Eagles", "Total eagles recorded."),
  aces: countStat("Aces", "Aces", "Total holes-in-one recorded."),
  bogeys: countStat("Bogeys", "Bogeys", "Total bogeys recorded.", true),
  doublebogeys: countStat(
    "Double bogeys",
    "Doubles",
    "Total double bogeys recorded.",
    true,
  ),
  onePutts: { ...countStat("One putts", "One putts", "Total one-putt holes recorded."), valueKeys: ["putts1"] },
  threePutts: { ...countStat(
    "Three putts",
    "Three putts",
    "Total three-putt holes recorded.",
    true,
  ), valueKeys: ["putts3"] },
  sgTee: strokesGainedStat("Strokes gained: tee", "SG tee"),
  strokesGainedTee: strokesGainedStat("Strokes gained: tee", "SG tee"),
  sgApproach: strokesGainedStat("Strokes gained: approach", "SG approach"),
  strokesGainedApproach: strokesGainedStat(
    "Strokes gained: approach",
    "SG approach",
  ),
  sgATG: strokesGainedStat("Strokes gained: around green", "SG ARG"),
  strokesGainedATG: strokesGainedStat(
    "Strokes gained: around green",
    "SG ARG",
  ),
  sgGreen: strokesGainedStat("Strokes gained: putting", "SG putting"),
  strokesGainedGreen: strokesGainedStat(
    "Strokes gained: putting",
    "SG putting",
  ),
  sgTeeToGreen: strokesGainedStat(
    "Strokes gained: tee to green",
    "SG T2G",
  ),
  strokesGainedTee2Green: strokesGainedStat(
    "Strokes gained: tee to green",
    "SG T2G",
  ),
  sgTotal: strokesGainedStat("Strokes gained: total", "SG total"),
  strokesGainedTotal: strokesGainedStat(
    "Strokes gained: total",
    "SG total",
  ),
};

STAT_DEFINITIONS.scores = STAT_DEFINITIONS.scoringAverage;
STAT_DEFINITIONS.puttsFtPerRND = STAT_DEFINITIONS.feetPuttsMade;

for (const range of [
  "10to30",
  "30to50",
  "50to100",
  "100to125",
  "125to150",
  "150to175",
  "175to200",
  "200to225",
]) {
  STAT_DEFINITIONS[`prox${range}`] = {
    label: `Proximity ${range.replace("to", "–")} yd`,
    shortLabel: `${range.replace("to", "–")} yd`,
    description: "Average approach proximity for this distance band.",
    valueKeys: ["prox", `prox${range}`, "proximity"],
    unit: "ft",
    precision: 1,
    signed: false,
    lowerIsBetter: true,
  };
}

for (const distance of [1, 2, 3, 4, 5]) {
  STAT_DEFINITIONS[`puttMakePct${distance}`] = {
    label: `${distance} ft putt make rate`,
    shortLabel: `${distance} ft putts`,
    description: `Percentage of ${distance}-foot putts made.`,
    valueKeys: [
      `putt_make_pct_${distance}`,
      `puttMakePct${distance}`,
      "percentage",
    ],
    unit: "%",
    precision: 1,
    signed: false,
  };
}

function countStat(
  label: string,
  shortLabel: string,
  description: string,
  lowerIsBetter = false,
): StatDefinition {
  return {
    label,
    shortLabel,
    description,
    valueKeys: [label.toLowerCase().replaceAll(" ", "")],
    unit: "",
    precision: 0,
    signed: false,
    lowerIsBetter,
  };
}

function strokesGainedStat(label: string, shortLabel: string): StatDefinition {
  return {
    label,
    shortLabel,
    description: "SGT strokes gained performance against the comparison field.",
    valueKeys: [
      label.includes("approach")
        ? "sgApproach"
        : label.includes("around")
          ? "sgATG"
          : label.includes("putting")
            ? "sgGreen"
            : label.includes("tee to green")
              ? "sgTeeToGreen"
              : label.includes("total")
                ? "sgTotal"
                : "sgTee",
      "value",
    ],
    unit: "",
    precision: 2,
    signed: true,
  };
}

export function sgtRows(value: unknown): SgtRow[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is SgtRow =>
          !!item && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}

export function sgtRow(value: unknown): SgtRow {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as SgtRow)
    : {};
}

export function sgtFirst(
  record: SgtRow,
  keys: string[],
  fallback: unknown = null,
) {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return fallback;
}

export function sgtNumber(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function sgtHoleScore(value: unknown) {
  const score = sgtNumber(value);
  return score !== null && Number.isInteger(score) && score > 0 ? score : null;
}

function nettHoleScore(value: unknown, gross: number | null) {
  const score = sgtNumber(value);
  return score !== null && Number.isInteger(score) && (gross !== null || score > 0) ? score : null;
}

export function sgtProviderUserId(record: SgtRow) {
  const values = [record.user_id, record.userId, record.player_id, record.playerId].filter((value) => value != null && value !== "");
  if (!values.every((value) => (typeof value === "string" || (typeof value === "number" && Number.isSafeInteger(value))) && /^[1-9]\d{0,15}$/.test(String(value)))) return null;
  const ids = new Set(values.map(String));
  return ids.size === 1 ? [...ids][0] : null;
}

export function sgtPlayerRef(record: SgtRow) {
  return typeof record.player_ref === "string" && /^p_[A-Za-z0-9_-]{24}$/.test(record.player_ref) ? record.player_ref : null;
}

export const sgtProfileHref = (ref: string) => `/cgl/players/sgt/${ref}`;
export const sgtCardRound = (card: SgtRow) => {
  const value = sgtNumber(sgtFirst(card, ["round", "round_number"]));
  return value && Number.isInteger(value) && value > 0 && value <= 20 ? value : 1;
};

export function sgtPlayerName(record: SgtRow) {
  const value = sgtFirst(record, [
    "user_name",
    "username",
    "player_name",
    "playerName",
    "display_name",
    "team_name",
    "teamName",
    "name",
    "TeamPlayer1",
  ]);
  return typeof value === "string" && value.trim() ? value.trim() : "Player";
}

export function sgtScore(record: SgtRow, mode: SgtScoreMode) {
  return sgtNumber(
    sgtFirst(
      record,
      mode === "net"
        ? ["total_net", "net", "net_score", "netscore", "netTotal", "points"]
        : ["total_gross", "gross", "gross_score", "grossscore", "grossTotal", "score"],
    ),
  );
}

export function sgtToPar(record: SgtRow, mode: SgtScoreMode) {
  return sgtNumber(
    sgtFirst(
      record,
      mode === "net"
        ? ["toPar_net", "to_par_net", "net_to_par"]
        : ["toPar_gross", "to_par_gross", "gross_to_par"],
    ),
  );
}

export function sgtExtractRows(value: unknown, keys: string[] = []) {
  const direct = sgtRows(value);
  if (direct.length) return direct;
  const object = sgtRow(value);
  for (const key of keys) {
    const nested = sgtRows(object[key]);
    if (nested.length) return nested;
  }
  return [];
}

export function sgtScorecardHoles(card: SgtRow): SgtHole[] {
  const nested = sgtRow(card.scorecard);
  const direct = sgtExtractRows(
    card.holes ?? card.scores ?? nested.holes ?? nested.scores,
    ["holes", "scores"],
  );
  if (direct.length) {
    const holes = direct.slice(0, 18).map((hole, index) => ({
      hole: sgtNumber(sgtFirst(hole, ["hole", "hole_number", "number"])) ?? index + 1,
      par: sgtNumber(sgtFirst(hole, ["par", "hole_par"])),
      gross: sgtHoleScore(sgtFirst(hole, ["gross", "score", "strokes"])),
      net: nettHoleScore(sgtFirst(hole, ["net", "net_score", "netscore"]), sgtHoleScore(sgtFirst(hole, ["gross", "score", "strokes"]))),
      strokeIndex: sgtNumber(sgtFirst(hole, ["stroke_index", "index", "si"])),
    }));
    const finalHole = holes.findLastIndex(
      (hole) => hole.gross !== null || hole.net !== null,
    );
    return finalHole < 0 ? [] : holes.slice(0, finalHole + 1).filter((hole) => Number.isInteger(hole.hole) && hole.hole >= 1 && hole.hole <= 18);
  }

  const holes = Array.from({ length: 18 }, (_, index): SgtHole => {
    const hole = index + 1;
    const gross = sgtHoleScore(sgtFirst(card, [`hole${hole}_gross`, `hole${hole}_Gross`, `h${hole}`, `hole${hole}`, `gross${hole}`, `gross_${hole}`]));
    return {
      hole,
      par: sgtNumber(
        sgtFirst(card, [
          `h${hole}_Par`,
          `h${hole}_par`,
          `par${hole}`,
          `par_${hole}`,
          `hole${hole}_par`,
        ]),
      ),
      gross,
      net: nettHoleScore(
        sgtFirst(card, [
          `hole${hole}_net`,
          `hole${hole}_Net`,
          `net${hole}`,
          `net_${hole}`,
        ]), gross,
      ),
      strokeIndex: sgtNumber(
        sgtFirst(card, [
          `h${hole}_index`,
          `hole${hole}_index`,
          `index${hole}`,
        ]),
      ),
    };
  });
  const finalHole = holes.findLastIndex(
    (hole) => hole.gross !== null || hole.net !== null,
  );
  return finalHole < 0 ? [] : holes.slice(0, finalHole + 1);
}

const entrantKey = (row: SgtRow) => sgtPlayerRef(row) ?? sgtProviderUserId(row);
const isCompleted = (row: SgtRow) => /^(?:completed|finished)$/i.test(String(row.status ?? "").trim());
const isKicked = (card: SgtRow) => /^(?:true|1|yes)$/i.test(String(card.Kicked ?? card.kicked ?? ""));

export function sgtCardProgress(card: SgtRow, expected: number) {
  const holes = sgtScorecardHoles(card);
  const scored = holes.filter((hole) => hole.gross !== null && hole.par !== null && hole.par >= 3 && hole.par <= 6);
  const played = new Set(scored.map((hole) => hole.hole)).size;
  const gross = sgtScore(card, "gross");
  const activeHole = sgtNumber(sgtFirst(card, ["activeHole", "active_hole"]));
  const completed = !isKicked(card) && !/withdraw|disqual|disput|review|incomplete|abandon|^dq$|^wd$|invalid|rejected/i.test(String(card.status ?? "")) && scored.length === played && played === expected &&
    (activeHole === null || activeHole === 0 || activeHole === expected + 1 || isCompleted(card)) &&
    (gross === null || gross === scored.reduce((total, hole) => total + hole.gross!, 0));
  return { played, completed, holes };
}

export function sgtEventHoleCount(event: SgtRow, cards: SgtRow[], registrations: SgtRow[]) {
  const configured = String(event.number_holes ?? "").trim().match(/^(?:(?:front|back)\s+)?(9|12|18)(?:[ -]?holes?)?$/i);
  if (configured) return Number(configured[1]);
  const completedPlayers = new Set(registrations.filter(isCompleted).map(entrantKey).filter(Boolean));
  // A truncated card is not evidence of the format. Require SGT's completed
  // registration, a finish marker and a full card agreeing with its gross total.
  const evidence = new Set(cards.flatMap((card) => {
    const count = (sgtNumber(sgtFirst(card, ["activeHole", "active_hole"])) ?? 0) - 1;
    return completedPlayers.has(entrantKey(card)) && [9, 12, 18].includes(count) && sgtCardProgress(card, count).completed ? [count] : [];
  }));
  return evidence.size === 1 ? [...evidence][0] : 18;
}

export function buildSgtTournamentLeaderboard(
  cards: SgtRow[],
  mode: SgtScoreMode,
  stableford = false,
  options: { event?: SgtRow; registrations?: SgtRow[]; inPlay?: boolean } = {},
): SgtLeaderboardEntry[] {
  const registrations = options.registrations ?? [];
  const expected = sgtEventHoleCount(options.event ?? {}, cards, registrations);
  const expectedRounds = sgtNumber(options.event?.number_rounds);
  const grouped = new Map<string, SgtRow[]>();
  const registrationsByKey = new Map(registrations.flatMap((row) => {
    const key = entrantKey(row);
    return key ? [[key, row] as const] : [];
  }));
  cards.forEach((card, index) => {
    if (isKicked(card)) return;
    const key = entrantKey(card) ?? `unlinked-${index}`;
    const group = grouped.get(key);
    if (group) group.push(card);
    else grouped.set(key, [card]);
  });

  const entries = [...grouped.entries()].map(([key, playerCards]): SgtLeaderboardEntry => {
    const byRound = new Map<number, SgtRow[]>();
    for (const card of playerCards) {
      const number = sgtCardRound(card);
      const group = byRound.get(number) ?? [];
      const ref = card.card_ref ?? card.tournamentScorecardId;
      const repeatIndex = ref ? group.findIndex((prior) => (prior.card_ref ?? prior.tournamentScorecardId) === ref) : -1;
      if (repeatIndex < 0) group.push(card);
      else if (sgtCardProgress(card, expected).played >= sgtCardProgress(group[repeatIndex], expected).played) group[repeatIndex] = card;
      byRound.set(number, group);
    }
    const ordered = [...byRound.values()].filter((group) => group.length === 1).map(([card]) => card).sort((a, b) => sgtCardRound(a) - sgtCardRound(b));
    const progress = ordered.map((card) => sgtCardProgress(card, expected));
    const roundsCompleted = progress.filter((card) => card.completed).length;
    const registration = registrationsByKey.get(key) ?? {};
    const done = ordered.length > 0 && byRound.size === roundsCompleted && (expectedRounds && Number.isInteger(expectedRounds) && expectedRounds > 0 && expectedRounds <= 20
      ? Array.from({ length: expectedRounds }, (_, index) => index + 1).every((round) => ordered.some((card) => sgtCardRound(card) === round))
      : isCompleted(registration));
    const latest = progress.at(-1);
    const status: SgtLeaderboardEntry["status"] = done ? "finished"
      : options.inPlay && latest && !latest.completed && latest.played > 0 && /^in progress$/i.test(String(registration.status ?? "")) ? "live"
        : progress.some((card) => card.played) || byRound.size !== ordered.length ? "incomplete" : "waiting";
    const scoreValues = ordered.map((card, index) => progress[index].played === 0 ? null
      : stableford ? sgtNumber(sgtFirst(card, ["stableford_points", "points"])) : sgtScore(card, mode));
    const toParValues = ordered.map((card, index) => progress[index].played === 0 || stableford ? null : sgtToPar(card, mode));
    const sum = (values: (number | null)[]) => values.length && values.every((value) => value !== null) ? values.reduce<number>((total, value) => total + (value ?? 0), 0) : null;
    return {
      key,
      playerRef: sgtPlayerRef(playerCards[0]),
      name: sgtPlayerName(registrationsByKey.get(key) ?? ordered.at(-1) ?? playerCards[0]),
      position: 0,
      tied: false,
      total: ordered.length === byRound.size ? sum(scoreValues) : null,
      toPar: ordered.length === byRound.size ? sum(toParValues) : null,
      holesPlayed: progress.reduce((total, card) => total + card.played, 0),
      holeCount: expected * (expectedRounds && expectedRounds > 0 ? Math.max(expectedRounds, ordered.length) : ordered.length),
      roundsCompleted,
      currentRound: sgtCardRound(ordered.at(-1) ?? {}),
      status,
      thru: done ? "F" : latest?.completed ? `${latest.played}/${expected}` : String(latest?.played || "—"),
      cards: ordered,
    };
  });

  entries.sort((a, b) => {
    const primaryA = stableford ? a.total : a.toPar ?? a.total;
    const primaryB = stableford ? b.total : b.toPar ?? b.total;
    if (primaryA === null && primaryB === null) return a.name.localeCompare(b.name);
    if (primaryA === null) return 1;
    if (primaryB === null) return -1;
    return (
      (stableford ? primaryB - primaryA : primaryA - primaryB) ||
      b.holesPlayed - a.holesPlayed ||
      a.name.localeCompare(b.name)
    );
  });

  for (const [index, entry] of entries.entries()) {
    const value = stableford ? entry.total : entry.toPar ?? entry.total;
    const previous = entries[index - 1];
    const previousValue = previous
      ? stableford
        ? previous.total
        : previous.toPar ?? previous.total
      : null;
    entry.position = index > 0 && value !== null && value === previousValue
      ? previous.position
      : index + 1;
  }
  const positionCounts = new Map<number, number>();
  for (const entry of entries)
    positionCounts.set(entry.position, (positionCounts.get(entry.position) ?? 0) + 1);
  for (const entry of entries) entry.tied = (positionCounts.get(entry.position) ?? 0) > 1;
  return entries;
}

export function buildSgtStatCategories(value: unknown): SgtStatCategory[] {
  const source = sgtRow(value);
  const categories: SgtStatCategory[] = [];
  for (const [key, rawRows] of Object.entries(source)) {
    const rows = sgtExtractRows(rawRows, ["stats", "results", "leaders", "rows"]);
    if (!rows.length) continue;
    const definition = STAT_DEFINITIONS[key];
    if (!Object.hasOwn(STAT_DEFINITIONS, key) || !definition) continue;
    const entries = rows
      .map((entry): SgtStatEntry | null => {
        const statValue = definition.valueKeys.map((candidate) => sgtNumber(entry[candidate])).find((value) => value !== null) ?? null;
        if (statValue === null || (!definition.signed && statValue < 0) || (definition.unit === "%" && statValue > 100)) return null;
        return {
          name: sgtPlayerName(entry),
          playerRef: sgtPlayerRef(entry),
          value: statValue,
          average: sgtNumber(
            sgtFirst(entry, ["tourAverage", "tour_average", "field_average"]),
          ),
        };
      })
      .filter((entry): entry is SgtStatEntry => entry !== null)
      .toSorted((a, b) =>
        definition.lowerIsBetter ? a.value - b.value : b.value - a.value,
      );
    if (!entries.length) continue;
    categories.push({
      key,
      label: definition.label,
      shortLabel: definition.shortLabel,
      description: definition.description,
      unit: definition.unit,
      precision: definition.precision,
      signed: definition.signed,
      entries,
    });
  }
  return categories.toSorted((a, b) => a.label.localeCompare(b.label));
}

export function formatSgtToPar(value: number | null) {
  if (value === null) return "—";
  if (value === 0) return "E";
  return value > 0 ? `+${value}` : String(value);
}

export function formatSgtStatValue(
  value: number,
  category: Pick<SgtStatCategory, "precision" | "signed" | "unit">,
) {
  const unit = category.unit.trim().toLowerCase();
  const metresPerUnit = unit === "ft" ? 0.3048 : unit === "yd" ? 0.9144 : unit === "in" ? 0.0254 : null;
  if (metresPerUnit !== null) {
    if (!Number.isFinite(value) || value < 0) return "—";
    const centimetres = Math.round(value * metresPerUnit * 100);
    if (centimetres < 100) return centimetres === 0 && value > 0 ? "<1 cm" : `${centimetres} cm`;
    return `${(centimetres / 100).toLocaleString("en-AU", { maximumFractionDigits: 2 })} m`;
  }
  const formatted = value.toLocaleString("en-AU", {
    minimumFractionDigits: category.precision,
    maximumFractionDigits: category.precision,
    signDisplay: category.signed ? "exceptZero" : "auto",
  });
  return `${formatted}${category.unit}`;
}
