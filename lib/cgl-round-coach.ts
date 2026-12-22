import type { Card, Hole } from "./cgl-performance";

// Leave the target hole out of the distance metric. Its score must not influence
// which golfers are used to estimate what a similar player scored there.
function benchmark(holes: Hole[], peers: Card[], target: number) {
  const neighbours = peers.map(peer => ({
    distance: peer.holes.reduce((sum, h, i) => i === target ? sum :
      sum + Math.min(4, Math.abs(h.gross - holes[i].gross)) ** 2, 0),
    score: peer.holes[target].gross,
  })).sort((a,b) => a.distance - b.distance);
  if (neighbours.length < 3) return null;
  const radius = neighbours[Math.min(5, neighbours.length) - 1].distance;
  const group = neighbours.filter(n => n.distance <= radius);
  return group.reduce((sum,n) => sum + n.score, 0) / group.length;
}

export function roundCoach(card: Card, field: Card[]) {
  const holes = card.holes;
  if (holes.length !== 18 || holes.some((h,i) => h.hole !== i+1)) return null;
  const peers = field.filter(p => p.ref !== card.ref && p.tour === card.tour && p.event === card.event &&
    p.round === card.round && p.holes.length === holes.length &&
    p.holes.every((h,i) => h.par === holes[i].par && h.hole === holes[i].hole));
  const opportunities = holes.map((h,i) => {
    const expected = benchmark(holes, peers, i);
    return { ...h, expected, gap: h.gross - (expected ?? h.par) };
  });
  const focus = opportunities.filter(h => h.gross > h.par).sort((a,b) => b.gap - a.gap)[0];
  const heading = peers.length >= 3 ? "AI coaching" : "Practice plan";
  if (!focus) {
    const pars = holes.filter(h => h.gross === h.par);
    const type = pars[0]?.par ?? holes[0].par;
    return { heading, focus: "Every hole at par or better",
      evidence: "You kept bogeys off the card across all 18 holes.",
      drill: "Replay a par " + type + " three times. Pick the widest safe landing area, then aim for the middle of the green.",
      goal: "Keep the next nine bogey-free before chasing another birdie." };
  }
  const {hole, par, gross, expected, gap} = focus;
  const doubles = holes.filter(h => h.gross >= h.par + 2).length;
  const drill = par === 3
    ? "Hit five shots to the centre of a par 3 green. Start with the carry distance, then change clubs if two finish short."
    : par === 5
      ? "Play a par 5 twice as a three-shot hole. Pick your favourite wedge distance and work backwards to a safe lay-up."
      : "Replay a par 4 three times. Try a shorter club off the tee once and compare the approach you leave yourself.";
  return {heading, focus: "Hole " + hole + " | Par " + par,
    evidence: "You scored " + gross + " gross here." + (expected !== null && gap >= 0.5
      ? " Players with similar scores on the other 17 holes averaged " + expected.toFixed(1) + " on this hole."
      : " Try to turn that into a " + (gross - 1) + " next time."),
    drill, goal: doubles
      ? "Next round: " + (doubles === 1 ? "keep double bogeys or worse off the card." : "limit doubles or worse to " + (doubles-1) + ", down from " + doubles + ".")
      : "Next round: make par or better on one more hole than the " + holes.filter(h => h.gross <= h.par).length + " you managed here."};
}
