import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import './schedule.css';

const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const addDays = (value, amount) => { const next = new Date(value); next.setDate(next.getDate() + amount); return next; };
const startOfWeek = value => { const day = new Date(value); day.setHours(0, 0, 0, 0); return addDays(day, day.getDay() === 0 ? -6 : 1 - day.getDay()); };
const monthKey = day => dateKey(day).slice(0, 7);
const minutesOf = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clockLabel = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const hourHeight = 68;
const statuses = [
  ['planned', 'Запланирован'],
  ['completed', 'Проведён'],
];

function arrangeLessons(items) {
  const groups = [];
  let group = { items: [], laneEnds: [], end: -1 };
  for (const item of items.sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (item.start >= group.end) {
      group = { items: [], laneEnds: [], end: -1 };
      groups.push(group);
    }
    const freeLane = group.laneEnds.findIndex(end => end <= item.start);
    const lane = freeLane < 0 ? group.laneEnds.length : freeLane;
    group.laneEnds[lane] = item.end;
    group.end = Math.max(group.end, item.end);
    group.items.push({ ...item, lane });
  }
  return groups.flatMap(({ items: groupItems, laneEnds }) => groupItems.map(item => ({ ...item, lanes: laneEnds.length })));
}

export default function SchedulePage({ students, lessons, studentMap, onAdd, onUpdate, onEdit }) {
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [monthValue, setMonthValue] = useState(() => monthKey(new Date()));
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i)), today = dateKey(new Date());
  const shift = amount => { const next = addDays(week, amount); setWeek(next); setMonthValue(monthKey(next)); };
  const dates = days.map(dateKey);
  const previousDate = dateKey(addDays(week, -1));
  const dayItems = new Map(dates.map(date => [date, []]));
  for (const lesson of lessons) {
    if (!dayItems.has(lesson.date) && lesson.date !== previousDate) continue;
    const student = studentMap[String(lesson.studentId)];
    const start = minutesOf(lesson.time);
    if (!Number.isFinite(start) || start < 0 || start >= 1440) continue;
    const secondSubject = student?.secondSubject && student.secondSubject === lesson.subject;
    const duration = Math.max(1, Number(lesson.duration || (secondSubject ? student.durationSecond : student?.duration)) || 60);
    const end = start + duration;
    const timeLabel = `${lesson.time} – ${clockLabel(end % 1440)}`;
    dayItems.get(lesson.date)?.push({ lesson, student, start, end: Math.min(end, 1440), timeLabel });
    if (end > 1440) {
      const nextDate = dateKey(addDays(new Date(`${lesson.date}T12:00:00`), 1));
      dayItems.get(nextDate)?.push({ lesson, student, start: 0, end: Math.min(end - 1440, 1440), timeLabel });
    }
  }
  const entries = [...dayItems.values()].flat();
  const firstHour = Math.floor(Math.min(9 * 60, ...entries.map(item => item.start)) / 60);
  const lastHour = Math.ceil(Math.max(21 * 60, ...entries.map(item => item.end)) / 60);
  const hours = Array.from({ length: lastHour - firstHour }, (_, i) => firstHour + i);
  const offset = minutes => (minutes - firstHour * 60) * hourHeight / 60;
  const weekLabel = `${week.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} — ${days[6].toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}`;
  return <div className="page-grid lesson-schedule">
    <div className="schedule-toolbar">
      <div className="month-picker"><label htmlFor="schedule-month">Месяц</label><input id="schedule-month" type="month" value={monthValue} onChange={e => { const value = e.target.value; if (value) { setMonthValue(value); setWeek(startOfWeek(new Date(`${value}-01T12:00:00`))); } }}/></div>
      <div className="week-controls"><button type="button" className="ghost week-arrow" aria-label="Предыдущая неделя" onClick={() => shift(-7)}><ChevronLeft size={17}/></button><button type="button" className="ghost current-week" onClick={() => { const next = startOfWeek(new Date()); setWeek(next); setMonthValue(monthKey(new Date())); }}>Текущая неделя</button><button type="button" className="ghost week-arrow" aria-label="Следующая неделя" onClick={() => shift(7)}><ChevronRight size={17}/></button></div>
      <div className="schedule-add-actions"><button type="button" className="primary" onClick={onAdd} disabled={!students.length}><Plus size={17}/> Новый урок</button></div>
    </div>
    <p className="schedule-week-label">{weekLabel}</p>
    {!students.length && <p className="schedule-week-label">Чтобы добавлять уроки, сначала добавь ученика.</p>}
    <div className="schedule-scroll" tabIndex={0} role="region" aria-label="Расписание на неделю по времени">
      <div className="schedule-timeline" style={{ '--hour-height': `${hourHeight}px` }}>
        <div className="schedule-time-axis">
          <div className="timeline-day-head">Время</div>
          {hours.map(hour => <div className="timeline-hour" key={hour}>{clockLabel(hour * 60)}</div>)}
          <div className="timeline-end">{clockLabel(lastHour * 60)}</div>
        </div>
        {days.map(day => {
      const date = dateKey(day), weekend = day.getDay() === 0 || day.getDay() === 6;
      const items = arrangeLessons(dayItems.get(date));
      return <section className={`timeline-day ${weekend ? 'timeline-weekend' : ''} ${date === today ? 'timeline-today' : ''}`} key={date}
        aria-label={day.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}>
        <div className="timeline-day-head"><span>{day.toLocaleDateString('ru-RU', { weekday: 'short' })}</span><strong>{day.getDate()}</strong></div>
        <div className="timeline-track" style={{ height: hours.length * hourHeight }}>
          {items.map(({ lesson, student, start, end, timeLabel, lane, lanes }) => {
            const name = student?.name || 'Удалённый ученик';
            const subject = lesson.subject || student?.subject || '';
            const wasCancelled = lesson.status === 'cancelled';
            const statusName = wasCancelled ? 'Ранее отменён' : statuses.find(([status]) => status === lesson.status)?.[1];
            return <article className={`timeline-lesson timeline-lesson-${lesson.status}`} key={lesson.id}
              style={{ top: offset(start), height: offset(end) - offset(start), '--lane': lane, '--lanes': lanes }}>
              <button type="button" className="timeline-lesson-open" onClick={() => onEdit(lesson)}
                aria-label={`Изменить урок: ${name}, ${timeLabel}`}
                title={[name, timeLabel, subject, lesson.topic].filter(Boolean).join(' · ')}>
                <b>{name}</b>
                <small>{timeLabel}</small>
                <small>{subject}</small>
              </button>
              <label className="timeline-status" title={statusName}>
                <span aria-hidden="true"/>
                <select aria-label={`Статус урока: ${name}, ${lesson.time}`} value={lesson.status}
                  onChange={e => onUpdate(lesson.id, { status: e.target.value })}>
                  {statuses.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                  {wasCancelled && <option value="cancelled" disabled>{statusName}</option>}
                </select>
              </label>
            </article>;
          })}
        </div>
      </section>;
        })}
      </div>
    </div>
    <div className="timeline-legend" aria-label="Статусы уроков">
      {statuses.map(([value, label]) => <span className={`timeline-lesson-${value}`} key={value}><i aria-hidden="true"/>{label}</span>)}
    </div>
  </div>;
}
