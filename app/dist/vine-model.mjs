export const VINE_CYCLE_DAYS=21;

export function vineDateKey(date=new Date(),timeZone) {
  const dateString=(year,month,day)=>String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
  if(timeZone===undefined)return dateString(date.getFullYear(),date.getMonth()+1,date.getDate());
  const parts=new Intl.DateTimeFormat('en',{
    year:'numeric',month:'2-digit',day:'2-digit',timeZone
  }).formatToParts(date);
  const part=type=>parts.find(item=>item.type===type).value;
  return dateString(part('year'),part('month'),part('day'));
}

export function validCalendarDate(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const stamp=Date.parse(value+'T12:00:00Z');
  return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value;
}

export function normalizeVineTimestamp(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return undefined;
  if(!validCalendarDate(value.slice(0,10)))return undefined;
  const stamp=Date.parse(value);
  if(Number.isFinite(stamp))return new Date(stamp).toISOString();
}

export function earliestVineActivation(...values) {
  return values.map(normalizeVineTimestamp).filter(Boolean).sort()[0];
}

function eligibleActivities(history,activatedAt) {
  const byId=new Map();
  for(const row of history) {
    if(row?.vineEligible!==true||typeof row.id!=='string'||!row.id||row.stopped===true||row.status==='stopped')continue;
    const completedAt=normalizeVineTimestamp(row.completedAt);
    if(!completedAt||completedAt<activatedAt||!validCalendarDate(row.completedDate))continue;
    const previous=byId.get(row.id);
    const date=row.completedDate;
    if(!previous||completedAt<previous.completedAt||(completedAt===previous.completedAt&&date<previous.date)) {
      byId.set(row.id,{id:row.id,date,completedAt});
    }
  }
  return [...byId.values()].sort((a,b)=>a.completedAt.localeCompare(b.completedAt)||a.id.localeCompare(b.id));
}

export function vineProgress(history,activatedAt) {
  const activation=normalizeVineTimestamp(activatedAt);
  const byDate=new Map();
  if(activation)for(const {id,date} of eligibleActivities(history,activation)) {
    if(!byDate.has(date))byDate.set(date,[]);
    byDate.get(date).push(id);
  }
  const branches=[{branch:1,stage:0,extraLeaves:{}}],blooms=[];
  const days=[...byDate.keys()].sort().map((date,index)=>{
    const branch=Math.floor(index/VINE_CYCLE_DAYS)+1;
    const stage=index%VINE_CYCLE_DAYS+1;
    const activityIds=byDate.get(date);
    const extraLeaves=Math.min(2,activityIds.length-1);
    const active=branches[branch-1]??{branch,stage,extraLeaves:{}};
    active.stage=stage;
    if(extraLeaves)active.extraLeaves[stage]=extraLeaves;
    branches[branch-1]=active;
    if(stage===VINE_CYCLE_DAYS)blooms.push({branch,date});
    return {date,branch,stage,activityIds,extraLeaves};
  });
  const {branch,stage}=branches.at(-1);
  return {totalDays:days.length,branch,stage,days,branches,blooms};
}

export function vineTransition(before,after,row) {
  if(!row?.id||before.days.some(day=>day.activityIds.includes(row.id)))return null;
  const day=after.days.find(day=>day.activityIds.includes(row.id));
  if(!day)return null;
  if(after.totalDays>before.totalDays) {
    const {branch,stage}=after;
    const milestone=stage===14?'first-flower':stage===VINE_CYCLE_DAYS?'full-bloom':null;
    return {mode:'growth',branch,stage,extraLeaf:0,milestone};
  }
  const {branch,stage,extraLeaves:extraLeaf}=day;
  const previous=before.days.find(item=>item.date===day.date);
  if(!previous||!extraLeaf)return null;
  const mode=day.activityIds.length>3?'sway':'leaf';
  return {mode,branch,stage,extraLeaf,milestone:null};
}
