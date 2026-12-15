import {BY_ID, PROGRAM} from './program.mjs';

export const PREP_SECONDS = 5;
export const SIDE_SECONDS = 6;
export const releaseSeconds = item => item.releaseSeconds ?? 3;

export function configuredExercise(exercise, settings) {
  const options = settings.overrides[exercise.id] || {};
  const amount = options.amount ?? exercise.amount;
  const sets = options.sets ?? exercise.sets ?? 1;
  return {...exercise, amount, sets, editedAmount:options.amount !== undefined,
    disabled:options.disabled ?? Boolean(exercise.defaultDisabled)};
}

export function workoutItems(id, settings) {
  return PROGRAM[id].ids.map(key => {
    const item = configuredExercise(BY_ID[key === 'clam' && settings.abduction ? 'abduction' : key],settings);
    const repSeconds = settings.down + settings.up + (item.holdEach || 0);
    const seconds = ({
      reps:item.amount * repSeconds, breaths:item.amount * 9, hold:item.amount, timed:item.amount,
      isometric:item.amount * item.holdEach + (item.amount - 1) * releaseSeconds(item)
    })[item.mode];
    return {...item,seconds};
  }).filter(item => !item.disabled);
}

export function buildPlan(id, settings) {
  const items = workoutItems(id, settings);
  const rest = id === 'morning' ? settings.morningRest : settings.rest;
  const phases = [];
  const add = (kind, seconds, index, set, side = null) => phases.push({kind,seconds,index,set,side});
  for (const [index, item] of items.entries()) {
    const first = item.bilateral ? 'left' : null;
    add('prep',PREP_SECONDS,index,1,first);
    for (let set = 1; set <= item.sets; set++) {
      add('work',item.seconds,index,set,first);
      if (item.bilateral) {
        add('side',SIDE_SECONDS,index,set,'right');
        add('work',item.seconds,index,set,'right');
      }
      if (set < item.sets) add('between',item.stretch ? SIDE_SECONDS : rest,index,set + 1,first);
    }
    if (index < items.length - 1) add('rest',rest,index,item.sets);
  }
  return {items,phases,seconds:phases.reduce((sum,phase) => sum + phase.seconds,0)};
}

export function startSession(id, plan, stamp, date, now) {
  return {
    id, stamp, date, items:plan.items, phases:plan.phases, cursor:0,
    ...(PROGRAM[id].version?{programVersion:PROGRAM[id].version}:{}),
    deadline:now + plan.phases[0].seconds * 1000, paused:null, results:{},
    started:now, pausedMs:0, pauseAt:null, ended:null
  };
}

export function move(session, cursor, now) {
  session.cursor = cursor;
  session.paused = session.paused === null ? null : (session.phases[cursor]?.seconds || 0) * 1000;
  if (cursor >= session.phases.length) {
    session.ended = now;
    return;
  }
  session.deadline = now + session.phases[cursor].seconds * 1000;
}

export function advance(session, now) {
  const current = session.phases[session.cursor];
  const next = session.phases[session.cursor + 1];
  if (current.kind === 'work' && ['rest',undefined].includes(next?.kind)) {
    session.results[session.items[current.index].id] = 'timer';
  }
  move(session,session.cursor + 1,now);
}

export function catchUp(session, now) {
  if (session.paused !== null || session.ended !== null) return false;
  let changed = false;
  while (session.ended === null && session.deadline <= now) {
    advance(session,session.deadline);
    changed = true;
  }
  return changed;
}

export function skipExercise(session, now) {
  const current = session.phases[session.cursor];
  if (current.kind !== 'rest') session.results[session.items[current.index].id] = 'skipped';
  const next = session.phases.findIndex(phase => phase.kind === 'prep' && phase.index === current.index + 1);
  const restIndex = session.phases.findIndex(phase => phase.kind === 'rest' && phase.index === current.index);
  move(session, current.kind === 'rest' ? (next === -1 ? session.phases.length : next) : (restIndex === -1 ? session.phases.length : restIndex),now);
}

export function restartExercise(session, index, now) {
  const target = Math.max(0,index);
  const prep = session.phases.findIndex(phase => phase.kind === 'prep' && phase.index === target);
  delete session.results[session.items[target].id];
  move(session,prep,now);
}

export function togglePause(session, now) {
  if (session.paused === null) {
    session.paused = Math.max(0,session.deadline - now);
    session.pauseAt = now;
  } else {
    session.deadline = now + session.paused;
    session.pausedMs += now - session.pauseAt;
    session.paused = null;
    session.pauseAt = null;
  }
}

export function addTime(session, seconds) {
  if (session.paused !== null) session.paused += seconds * 1000;
  else session.deadline += seconds * 1000;
}

export function restartPhase(session, now) {
  if (session.ended !== null || !session.phases[session.cursor]) return;
  move(session,session.cursor,now);
}
