import {dayNumber} from "./dailyClock.js";

export const SEASON = "Ladder 2";
const today = () => dayNumber();
export function streak(record, day = today()) {
  return [day,day-1].includes(record?.day) ? record.count : 0;
}
export function advance(record, day = today()) {
  if (record?.day === day) return record;
  const count = streak(record, day) + 1;
  return {day,count,best:Math.max(count,record?.best || 0)};
}

export function updateCareer(p, kind, reached, crown, pairs) {
  p.seasons ||= {};
  p.play = advance(p.play);
  const season = p.seasons[SEASON] ||= {};
  const m = season[kind] ||= {runs:0, best:0, total:0, crowns:0};
  m.runs++;
  m.total += reached;
  m.best = Math.max(m.best, reached);
  if (crown) m.crowns++;
  season.pairs = Math.max(season.pairs || 0,pairs);
  season.recent = [{kind,reached,day:new Date().toISOString().slice(0,10)},...(season.recent||[])].slice(0,8);
}

