
import type {SgtRow} from "../../lib/cgl-sgt-live";
import {CGL_SUMMER_SWING_ROUND_IDS as ids,CGL_SUMMER_SWING_TOUR_ID as tour} from "../../lib/cgl-summer-swing";

export const at="2026-12-19T06:15:00.000Z";
export const players=["CGS_Butters","CGS_Wombat","River / Long Player Name Example","Sandy","Hollis","Avery","Jules"];
export const ref=(i:number)=>"p_"+String(i+1).padStart(24,"0");
const par=[5,4,4,4,3,4,3,4,4,4,5,4,3,5,4,3,4,4];
const gross=[[8,6,5,4,4,7,3,5,6,6,5,3,6,5,6,3,5,6],[7,5,6,6,3,5,3,7,5,5,8,4,3,7,10,4,6,6]];
const nett=[[7,5,4,4,3,6,2,4,5,5,5,3,5,5,5,3,4,5],[6,4,5,5,2,4,2,5,4,4,7,3,2,6,9,3,5,4]];
const scores=[[-9,1,9],[-4,-4,9,-3],[3,1,-3,2,-1],[-2,0,-3,3,2,1],[0,1,2],[-1,4,1,2],[3,5,3,4,2]];
const courses=["Windaroo Lakes","Royal Queensland","Barnbougle Dunes","Pebble Creek","Kenai Fjords","Kapalua","DPC Pebble"];
export const fixtureEvents:SgtRow[]=ids.map((id,i)=>({
  sgt_tour_id:tour,sgt_tournament_id:id,name:courses[i],course_name:courses[i],number_rounds:1,number_holes:18,
  status:"open",start_date:"2026-12-07",end_date:"2027-01-24",synced_at:at,
  score_check:{state:"unchanged",fetched:at},
  scorecards:players.flatMap((name,p)=>{
    const target=scores[p][i];
    if(target===undefined)return [];
    const holes=par.map((v,j)=>{
      const base=v+Number(!i && !j);
      const net=base+(j<Math.abs(target)?Math.sign(target):0);
      return {hole:j+1,par:base,gross:i===2 && p<2 ?gross[p][j]:net+Number(j<12-p),net:i===2 && p<2?nett[p][j]:net};
    });
    return [{player_ref:ref(p),card_ref:"c_"+String(i*10+p+1).padStart(24,"0"), user_name:name, status:"finished",round:1,
      toPar_net:holes.reduce((s,h)=>s+h.net-h.par,0),toPar_gross:holes.reduce((s,h)=>s+h.gross-h.par,0),
      completed_at:"2026-12-18T06:05:00Z",holes,total_gross:holes.reduce((s,h)=>s+h.gross,0),total_net:holes.reduce((s,h)=>s+h.net,0)}];
  }),
}));
