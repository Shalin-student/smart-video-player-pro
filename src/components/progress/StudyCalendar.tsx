import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { parseLocalDateKey } from '../../lib/playlistAnalytics';
import { DayStats, LEVEL_NAMES, monthDays, StudyDay, yearWeeks } from '../../lib/studyStats';
import { formatDurationHuman } from '../../utils/format';

interface StudyCalendarProps {
  stats: DayStats;
  /** The day on which the playlist was added, or null for all playlists. */
  startKey: string | null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function describe(day: StudyDay): string {
  const date = parseLocalDateKey(day.key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  if (day.before) return `${date}: before this playlist was added`;
  if (day.future) return date;
  const parts = [day.seconds > 0 ? formatDurationHuman(day.seconds) : 'no study'];
  if (day.finished > 0) parts.push(`${day.finished} ${day.finished === 1 ? 'lecture' : 'lectures'} finished`);
  if (day.isStart) parts.push('playlist added');
  return `${date}: ${parts.join(', ')}`;
}

const cellClass = (day: StudyDay) =>
  `heat level-${day.level} ${day.isToday ? 'is-today' : ''} ${day.future ? 'is-future' : ''} ${day.before ? 'is-before' : ''} ${day.isStart ? 'is-start' : ''}`;

export const StudyCalendar: React.FC<StudyCalendarProps> = ({ stats, startKey }) => {
  const [mode, setMode] = useState<'month' | 'year'>('month');
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [chosen, setChosen] = useState<StudyDay | null>(null);
  const days = useMemo(() => monthDays(month.getFullYear(), month.getMonth(), stats, startKey), [month, stats, startKey]);
  const weeks = useMemo(() => (mode === 'year' ? yearWeeks(stats, startKey) : []), [mode, stats, startKey]);
  useEffect(() => setChosen(null), [mode, month, startKey]);

  // The year is wider than a phone: start at the end, where today is
  const scroller = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (mode === 'year' && scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [mode]);

  const shown = (mode === 'month' ? days : weeks.flat()).filter((day): day is StudyDay => day !== null);
  const studied = shown.filter((day) => day.seconds > 0);
  const total = studied.reduce((sum, day) => sum + day.seconds, 0);
  const move = (by: number) => setMonth((date) => new Date(date.getFullYear(), date.getMonth() + by, 1));
  const pick = (day: StudyDay) => ({
    onPointerEnter: () => setChosen(day),
    onClick: () => setChosen(day),
    onFocus: () => setChosen(day),
    'aria-label': describe(day),
  });

  return (
    <section className="card card-pad">
      <div className="card-bar">
        <h2 className="card-title">
          <CalendarDays size={20} /> Study days
        </h2>
        <div className="segment" role="tablist" aria-label="Range">
          <button type="button" role="tab" aria-selected={mode === 'month'} onClick={() => setMode('month')}>
            Month
          </button>
          <button type="button" role="tab" aria-selected={mode === 'year'} onClick={() => setMode('year')}>
            Year
          </button>
        </div>
      </div>

      {mode === 'month' && (
        <div className="month-nav">
          <button type="button" className="btn is-icon is-small" aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft size={18} />
          </button>
          <strong>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
          <button type="button" className="btn is-icon is-small" aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
      )}
      <p className="readout" aria-live="polite">
        {chosen ? (
          describe(chosen)
        ) : (
          <>
            <b>{studied.length}</b> study {studied.length === 1 ? 'day' : 'days'}, <b>{formatDurationHuman(total)}</b>
          </>
        )}
      </p>

      {mode === 'month' ? (
        <div className="month" onPointerLeave={() => setChosen(null)}>
          {WEEKDAYS.map((name) => (
            <span key={name} className="month-name">
              {name}
            </span>
          ))}
          {days.map((day, i) =>
            day ? (
              <button key={day.key} type="button" className={cellClass(day)} disabled={day.future} {...pick(day)}>
                <b>{day.day}</b>
                {day.seconds > 0 && <small>{formatDurationHuman(day.seconds)}</small>}
              </button>
            ) : (
              <span key={i} />
            )
          )}
        </div>
      ) : (
        <div ref={scroller} className="year" onPointerLeave={() => setChosen(null)}>
          {weeks.map((week, i) => {
            const first = week[0].key;
            const newMonth = i > 0 && weeks[i - 1][0].key.slice(0, 7) !== first.slice(0, 7);
            return (
              <div key={first} className="year-week">
                <span>{newMonth ? parseLocalDateKey(first).toLocaleDateString(undefined, { month: 'short' }) : ''}</span>
                {week.map((day) => (
                  <i
                    key={day.key}
                    className={cellClass(day)}
                    title={describe(day)}
                    onPointerEnter={() => setChosen(day)}
                    onClick={() => setChosen(day)}
                  />
                ))}
              </div>
            );
          })}
        </div>
      )}
      <ul className="heat-legend">
        {LEVEL_NAMES.map((name, level) => (
          <li key={name}>
            <i className={`heat level-${level}`} /> {name}
          </li>
        ))}
      </ul>
    </section>
  );
};
