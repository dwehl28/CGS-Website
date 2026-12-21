import { formatSgtToPar } from "./cgl-sgt-live";
import { weeklyOrdinal, type WeeklyPlayerReport } from "./cgl-weekly";

type Stat = WeeklyPlayerReport["stats"][number];

const descriptions: Record<string, string> = {
  girAccuracy: "On a par 4, hitting the green in regulation means reaching it in two shots or fewer.",
  girProx: "Your average distance to the pin on greens hit in regulation.",
  sandSave: "The percentage of bunker attempts you saved.",
  scrambling: "How often you made par or better after missing the green in regulation.",
  feetPuttsMade: "The total length of putts you holed, averaged per round.",
};

// Snapshots store field averages as formatSgtStatValue strings. Compare the
// displayed readings, including archived editions, in tenths or centimetres.
type Reading = { unit: "distance" | "percent" | "number"; amount: number | null };
function reading(value?: string): Reading | null {
  if (typeof value !== "string") return null;
  if (value === "<1 cm") return { unit: "distance", amount: null };
  const match = value.match(/^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(%| m| cm)?$/);
  if (!match) return null;
  const [, digits, suffix] = match;
  const unit = suffix === "%" ? "percent" : suffix ? "distance" : "number";
  const scale = suffix === " m" ? 100 : suffix === " cm" ? 1 : 10;
  const amount = Math.round(Number(digits.replace(/,/g, "")) * scale);
  if (!Number.isSafeInteger(amount) || (unit === "percent" && amount > 1000)) return null;
  return { unit, amount };
}

function interpretation(key: string, unit: Reading["unit"], delta: number) {
  if (!delta) return "You matched the field average.";
  const n = Math.abs(delta);
  if (unit === "percent") {
    return `You were ${n / 10} percentage point${n === 10 ? "" : "s"} ${delta > 0 ? "above" : "below"} average.`;
  }
  if (key === "puttsPerRound" && unit === "number") {
    return `You averaged ${n / 10} ${delta < 0 ? "fewer" : "more"} putt${n === 10 ? "" : "s"} per round than the field.`;
  }
  const distance = n < 100 ? n + " cm" : n / 100 + " m";
  if (key === "girProx" && unit === "distance") {
    return `You were ${distance} ${delta < 0 ? "closer to" : "farther from"} the pin on average.`;
  }
  if (key === "feetPuttsMade" && unit === "distance") {
    return `You holed ${distance} ${delta < 0 ? "less" : "more"} in putts per round than the field.`;
  }
}

function statRank({ position, sample, tied }: Stat) {
  if (!position || !Number.isSafeInteger(position) || position < 1) return;
  const ordinal = (tied ? "Tied " : "") + weeklyOrdinal(position);
  if (sample == null) return ordinal;
  if (Number.isSafeInteger(sample) && sample >= position) return ordinal + " of " + sample;
}

function comparison(stat: Stat) {
  const you = reading(stat.value);
  if (!you || !stat.label) return [];
  const field = reading(stat.field);
  const key = stat.key === "greenAccuracy" ? "girAccuracy" : stat.key ?? "";
  return [{
    title: key === "girProx" ? "Distance to the pin" : stat.label,
    value: stat.value, field: field?.unit === you.unit ? stat.field : undefined, rank: statRank(stat),
    explanation: Object.hasOwn(descriptions, key) ? descriptions[key] : undefined,
    meaning: field?.unit === you.unit && field.amount !== null && you.amount !== null
      ? interpretation(key, you.unit, you.amount - field.amount) : undefined,
    change: stat.change && reading(stat.change.replace(/^Last issue: /, "")) ? stat.change : undefined,
  }];
}

const categories = ["Eagle or better", "Birdie", "Par", "Bogey", "Double bogey or worse"];
const toPar = (value: number) => formatSgtToPar(value).replace(/^-/, "−");
const rounds = (count: number) => count + (count === 1 ? " counting round" : " counting rounds");

export function weeklyNumbers({ series, stats, bands }: WeeklyPlayerReport) {
  const scores = (["net", "gross"] as const).flatMap(mode => {
    const entry = series[mode];
    if (!entry?.counting.length || !Number.isFinite(entry.total) || !Number.isFinite(entry.counting[0].value)) return [];
    const count = entry.counting.length;
    return [{ label: mode === "net" ? "Nett" : "Gross", count,
      average: toPar(Math.round(entry.total / count * 10) / 10), best: toPar(entry.counting[0].value) }];
  });
  const basis = scores.length === 2 && scores[0].count === scores[1].count
    ? rounds(scores[0].count) + " for nett and gross"
    : scores.map(score => rounds(score.count) + " for " + score.label.toLowerCase()).join(" and ");
  const comparisons = stats.flatMap(comparison);
  const total = bands?.reduce((sum, count) => sum + count, 0) ?? 0;
  const good = bands ? bands[0] + bands[1] + bands[2] : 0;
  return {
    scores, basis: "Based on " + basis + ".",
    definition: "Gross is your score before the handicap adjustment. Nett is your score after it.",
    comparisons,
    scope: "Only players with a recorded result appear in each ranking. SGT tour stats may include bonus play.",
    scoring: bands && total ? {
      headline: Math.round(100 * good / total) + "% par or better",
      detail: good + " of " + total + (total === 1 ? " hole" : " holes") + " in your counting gross rounds.",
      rows: categories.map((label, i) => ({ label, count: bands[i], width: Math.round(1000 * bands[i] / total) / 10 })),
    } : null,
    empty: scores.length ? "" : "Your scores will appear here once your first counting round is recorded.",
  };
}

export function weeklyNumbersText({ scores, basis, definition, comparisons, scope, scoring, empty }: ReturnType<typeof weeklyNumbers>) {
  return [
    "YOUR GAME IN NUMBERS", "",
    ...(scores.length ? ["Scores to par",
      ...scores.map(row => row.label + ": Average " + row.average + "   Best " + row.best),
      basis, definition, ""] : [empty, ""]),
    ...(comparisons.length ? ["How you compare", scope.replace(". ", ".\n"), "",
      ...comparisons.flatMap(stat => [
        stat.title, "You: " + stat.value,
        ...(stat.field ? ["Field average: " + stat.field] : []),
        ...[stat.meaning, stat.explanation, stat.change].filter(Boolean),
        ...(stat.rank ? ["Your rank: " + stat.rank] : []), "",
      ])] : []),
    ...(scoring ? ["How you scored", scoring.headline, scoring.detail,
      ...scoring.rows.map(row => row.label + ": " + row.count), ""] : []),
  ].join("\n");
}
