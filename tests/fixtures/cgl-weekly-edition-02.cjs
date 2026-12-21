// Synthetic SGT feed for the offline email preview. No account or delivery data.
module.exports = function edition02(weekly, summer) {
  const now = Date.parse("2026-12-21T02:00:00Z");
  const synced_at = new Date(now - 60_000).toISOString();
  const members = Array.from({ length: 25 }, (_, i) => ({
    player_ref: "p_" + String(i).padStart(24, "X"), user_name: "Golfer " + (i + 1),
  }));
  const scores = [
    [-1, 0,0,0,0,0,0,0,0, 1,1,1,1,1,1, 2,2,2],
    [-1, 0,0,0,0,0, 1,1,1,1,1,1, 2,2,2,2, 3,3],
    [0,0,0,0,0, 1,1,1,1,1,1, 2,2,2, 3,3,3,3],
  ];
  const card = (i) => {
    const gross = scores[i].map(delta => 4 + delta);
    const allowance = [20,18,15][i];
    const net = gross.map((strokes,h) => strokes - Math.floor(allowance/18) - Number(h < allowance%18));
    const sum = holes => holes.reduce((a,b) => a+b, 0);
    return {
      ...members[0], activeHole: 19, total_gross: sum(gross), total_net: sum(net),
      toPar_gross: sum(gross)-72, toPar_net: sum(net)-72,
      ...Object.fromEntries(gross.flatMap((g,h) => [
        [`hole${h+1}_gross`, g], [`hole${h+1}_net`, net[h]], [`h${h+1}_Par`, 4],
      ])),
    };
  };
  const board = (key, value, average, rank, sample, ahead, behind) =>
    members.slice(0,sample).map((player,i) => ({
      ...player, [key]: i === 0 ? value : i < rank ? ahead : behind, tourAverage: average,
    }));
  const tour = {
    sgt_tour_id: summer.CGL_SUMMER_SWING_TOUR_ID, start_date: "2026-12-07", end_date: "2027-01-24",
    synced_at, members, stats: {
      drivingAccuracy: board("fir_percent",53.9,37.7,4,25,60,33.74),
      girAccuracy: board("GIR",8.3,25.8,16,25,40,4.08),
      puttsPerRound: board("putts_per_round",26,31.5,1,25,25,31.73),
      girProx: board("girProx",6.58/0.3048,7.83/0.3048,7,22,18,29.04),
      sandSave: board("sand_save_percent",33.3,26.9,12,24,40,14.36),
    },
  };
  const tournaments = summer.CGL_SUMMER_SWING_ROUND_IDS.map((id,i) => ({
    sgt_tournament_id: id, sgt_tour_id: tour.sgt_tour_id, synced_at,
    course_name: "Sample Course " + (i+1), start_date: tour.start_date, end_date: tour.end_date,
    status: "In Progress", number_holes: 18,
    scorecards: i < 2 ? [card(i)] : id === summer.CGL_SUMMER_SWING_BONUS_ID ? [card(2)] : [],
  }));
  const snapshot = weekly.buildWeeklySnapshot({ tours: [tour], tournaments }, now, weekly.weeklyOptions(null));
  return weekly.weeklyPlayerReport(snapshot, members[0].player_ref);
};
