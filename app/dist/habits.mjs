import {shift} from './program.mjs';
import {isTraining,isPartial} from './progress.mjs';
import {followingPractice,recommendedPractice,occurred} from './planner.mjs';

export function habitDays(history,today) {
  return Array.from({length:7},(_,i)=>{
    const date=shift(today,i-6);
    const rows=history.filter(row=>row.date===date&&isTraining(row)&&occurred(row));
    return {date,count:rows.filter(row=>!isPartial(row)).length,partial:rows.filter(isPartial).length,
      seconds:rows.reduce((total,row)=>total+(row.seconds??(row.minutes||0)*60),0)};
  });
}
export const nextPractice=followingPractice;
export const todayPractice=recommendedPractice;
export function dayStory(db,today) {
  const rows=db.history.filter(row=>row.date===today&&isTraining(row));
  // New records are prepended, including manual entries without a clock time.
  const latest=rows[0];
  return {rows,latest,seconds:rows.reduce((n,row)=>n+(row.seconds??(row.minutes||0)*60),0),
    completed:rows.filter(row=>!isPartial(row)).length,
    reflection:!!latest&&!db.session};
}
