import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calendar, Check, ChevronLeft, ChevronRight, ListVideo, Play, Plus, Trash2 } from 'lucide-react';
import { averageSpeed } from '../lib/lectureIntelligence';
import { parseLocalDateKey } from '../lib/playlistAnalytics';
import { currentPlan, neededPerDay, planItem, spreadDays, unplannedLectures } from '../lib/studyPlan';
import '../styles/planner.css';
import { DailyWatchStats, Playlist, StudyPlanItem } from '../types/player';
import { formatDurationHuman, toLocalDateKey } from '../utils/format';
import { count } from './dates';
import { PageHead } from './PageHead';
import { Select } from './Select';

interface PlanningViewProps {
  playlists: Playlist[];
  studyPlan: StudyPlanItem[];
  dailyStats: Record<string, DailyWatchStats>;
  onAdd: (items: StudyPlanItem[]) => void;
  onMove: (dates: Map<string, string>) => void;
  onDelete: (ids: string[]) => void;
  onToggleDone: (videoId: string) => void;
  onOpenVideo: (playlistId: string, videoId: string) => void;
  onGoHome: () => void;
  onOpenQuickMenu: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EVERY_DAY = WEEKDAYS.map(() => true);
const dayName = (key: string) => parseLocalDateKey(key).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export const PlanningView: React.FC<PlanningViewProps> = (p) => {
  const { playlists } = p;
  const today = toLocalDateKey();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [day, setDay] = useState(today);
  const [playlistId, setPlaylistId] = useState('');
  const playlist = playlists.find((pl) => pl.id === playlistId) ?? playlists[0];

  const plan = useMemo(() => currentPlan(p.studyPlan, playlists, today), [p.studyPlan, playlists, today]);
  const byDay = useMemo(() => {
    const days = new Map<string, StudyPlanItem[]>();
    for (const item of plan) days.set(item.date, [...(days.get(item.date) ?? []), item]);
    return days;
  }, [plan]);
  const agenda = byDay.get(day) ?? [];
  const missed = plan.filter((item) => item.status === 'missed');
  const ofToday = byDay.get(today) ?? [];
  const doneToday = ofToday.filter((item) => item.status === 'completed').length;
  const upcoming = plan.filter((item) => item.date > today && item.status !== 'completed').length;
  const kept = plan.filter((item) => item.date <= today && item.status === 'completed').length;

  const move = (by: number) => setMonth((date) => new Date(date.getFullYear(), date.getMonth() + by, 1));
  const blank = month.getDay();
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();

  return (
    <div className="planner">
      <PageHead title="Study plan" about="Which lecture you watch on which day" onGoHome={p.onGoHome} onOpenQuickMenu={p.onOpenQuickMenu} />
      <div className="page-body">
        <div className="plan-facts">
          <span className="chip is-yellow">{ofToday.length === 0 ? 'Nothing planned today' : `Today: ${doneToday} of ${ofToday.length} done`}</span>
          <span className="chip">{upcoming} coming up</span>
          <span className="chip is-mint">{kept} finished so far</span>
        </div>
        {missed.length > 0 && (
          <div className="problem">
            <AlertTriangle size={17} />
            <div>
              {count(missed.length, 'lecture')} from the last days {missed.length === 1 ? 'is' : 'are'} not finished.
            </div>
            <div className="plan-missed">
              <button type="button" className="btn is-small" onClick={() => p.onMove(new Map(missed.map((item) => [item.id, today])))}>
                Do {missed.length === 1 ? 'it' : 'all'} today
              </button>
              {missed.length > 1 && (
                <button
                  type="button"
                  className="btn is-small"
                  onClick={() => {
                    const days = spreadDays(missed.length, { start: today, perDay: 2, weekdays: EVERY_DAY });
                    p.onMove(new Map(missed.map((item, i) => [item.id, days[i]])));
                  }}
                >
                  Two a day from today
                </button>
              )}
              <button type="button" className="btn is-small" onClick={() => p.onDelete(missed.map((item) => item.id))}>
                Remove
              </button>
            </div>
          </div>
        )}

        <div className="plan-two">
          <section className="card card-pad">
            <div className="month-nav">
              <button type="button" className="btn is-icon is-small" aria-label="Previous month" onClick={() => move(-1)}>
                <ChevronLeft size={18} />
              </button>
              <strong>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
              <button type="button" className="btn is-icon is-small" aria-label="Next month" onClick={() => move(1)}>
                <ChevronRight size={18} />
              </button>
            </div>
            <div className="month">
              {WEEKDAYS.map((name) => (
                <span key={name} className="month-name">
                  {name}
                </span>
              ))}
              {Array.from({ length: blank }, (_, i) => (
                <span key={i} />
              ))}
              {Array.from({ length }, (_, i) => {
                const key = toLocalDateKey(new Date(month.getFullYear(), month.getMonth(), i + 1));
                const items = byDay.get(key) ?? [];
                const done = items.filter((item) => item.status === 'completed').length;
                const state = items.length === 0 ? '' : done === items.length ? 'is-done' : key < today ? 'is-missed' : 'is-planned';
                return (
                  <button
                    key={key}
                    type="button"
                    className={`plan-day ${state} ${key === today ? 'is-today' : ''}`}
                    aria-pressed={key === day}
                    aria-label={`${dayName(key)}: ${items.length === 0 ? 'nothing planned' : `${done} of ${items.length} done`}`}
                    onClick={() => setDay(key)}
                  >
                    <b>{i + 1}</b>
                    {items.length > 0 && (
                      <small className="num">
                        {done}/{items.length}
                      </small>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="card card-pad agenda" aria-label="Lectures of this day">
            <h2 className="card-title">
              <Calendar size={20} /> {day === today ? 'Today' : dayName(day)}
            </h2>
            {agenda.length === 0 && <p>Nothing is planned for this day.</p>}
            {agenda.map((item) => {
              const done = item.status === 'completed';
              return (
                <article key={item.id} className={done ? 'is-done' : ''}>
                  <button
                    type="button"
                    className="agenda-check"
                    aria-pressed={done}
                    aria-label={done ? 'Not finished' : 'Finished'}
                    onClick={() => p.onToggleDone(item.videoId)}
                  >
                    {done && <Check size={17} strokeWidth={3.5} />}
                  </button>
                  <div>
                    <b>{item.videoTitle}</b>
                    <small>
                      {item.playlistName}
                      {item.status === 'in_progress' && ' · started'}
                      {item.status === 'missed' && ' · not finished'}
                    </small>
                    {item.note && <p>{item.note}</p>}
                    <div className="agenda-tools">
                      <button type="button" className="btn is-small is-yellow" onClick={() => p.onOpenVideo(item.playlistId, item.videoId)}>
                        <Play size={14} fill="currentColor" /> Watch
                      </button>
                      <input
                        type="date"
                        className="field"
                        value={item.date}
                        min={today}
                        aria-label="Move to another day"
                        title="Move to another day"
                        onChange={(event) => event.target.value && p.onMove(new Map([[item.id, event.target.value]]))}
                      />
                      <button type="button" className="btn is-small is-icon" aria-label="Remove from the plan" onClick={() => p.onDelete([item.id])}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          {playlist ? (
            <>
              <PlaylistPlan key={`plan-${playlist.id}`} {...p} playlist={playlist} plan={plan} today={today} onPlaylist={setPlaylistId} />
              <PickLectures key={`pick-${playlist.id}`} {...p} playlist={playlist} plan={plan} day={day} onPlaylist={setPlaylistId} />
            </>
          ) : (
            <p className="card card-pad">Add a playlist first. Then you can plan its lectures here.</p>
          )}
        </div>
      </div>
    </div>
  );
};

type PartProps = PlanningViewProps & { playlist: Playlist; plan: StudyPlanItem[]; onPlaylist: (id: string) => void };

const PlaylistField: React.FC<PartProps> = ({ playlists, playlist, onPlaylist }) => (
  <Select
    label="Playlist"
    value={playlist.id}
    onChange={onPlaylist}
    options={playlists.map((pl) => ({ value: pl.id, label: pl.name, badge: String(pl.videos.length) }))}
  />
);

/** Spreads all open lectures of a playlist over the next days. */
const PlaylistPlan: React.FC<PartProps & { today: string }> = (p) => {
  const { playlist, plan, today } = p;
  const open = useMemo(() => unplannedLectures(playlist, plan, today), [playlist, plan, today]);
  const planned = plan.filter((item) => item.playlistId === playlist.id && item.date >= today && item.status !== 'completed');
  const [start, setStart] = useState(today);
  const [goal, setGoal] = useState<'count' | 'date'>('count');
  const [perDayText, setPerDayText] = useState('2');
  const [end, setEnd] = useState('');
  const [weekdays, setWeekdays] = useState(EVERY_DAY);

  const from = start || today;
  const perDay = goal === 'count' ? Math.max(0, Math.round(Number(perDayText))) : end >= from ? neededPerDay(open.length, from, end, weekdays) : 0;
  const days = perDay > 0 ? spreadDays(open.length, { start: from, perDay, weekdays }) : [];
  const last = days[days.length - 1];
  const speed = averageSpeed(Object.values(p.dailyStats));
  const known = open.filter((video) => video.duration > 0);
  const hours = known.length > 0 ? ((known.reduce((sum, video) => sum + video.duration, 0) / known.length) * perDay) / speed : 0;

  return (
    <section className="card card-pad plan-form">
      <h2 className="card-title">
        <ListVideo size={20} /> Plan a whole playlist
      </h2>
      <PlaylistField {...p} />
      {open.length === 0 ? (
        <p>{planned.length > 0 ? 'All open lectures of this playlist are in your plan.' : 'All lectures of this playlist are finished.'}</p>
      ) : (
        <>
          <div className="segment is-full" role="tablist">
            <button type="button" role="tab" aria-selected={goal === 'count'} onClick={() => setGoal('count')}>
              Lectures a day
            </button>
            <button type="button" role="tab" aria-selected={goal === 'date'} onClick={() => setGoal('date')}>
              Finish by a date
            </button>
          </div>
          <div className="plan-fields">
            <label className="field-label">
              Start on
              <input type="date" className="field" value={start} min={today} onChange={(event) => setStart(event.target.value)} />
            </label>
            {goal === 'count' ? (
              <label className="field-label">
                Lectures a day
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  className="field"
                  value={perDayText}
                  onChange={(event) => setPerDayText(event.target.value)}
                />
              </label>
            ) : (
              <label className="field-label">
                Finish by
                <input type="date" className="field" value={end} min={from} onChange={(event) => setEnd(event.target.value)} />
              </label>
            )}
          </div>
          <div className="plan-weekdays" role="group" aria-label="Study days">
            {WEEKDAYS.map((name, i) => (
              <button
                key={name}
                type="button"
                className="chip"
                aria-pressed={weekdays[i]}
                onClick={() => setWeekdays(weekdays.map((on, at) => (at === i ? !on : on)))}
              >
                {name}
              </button>
            ))}
          </div>
          <p aria-live="polite">
            {last ? (
              <>
                <b>{count(open.length, 'lecture')}</b>, {perDay} a day{hours > 0 && ` (about ${formatDurationHuman(hours)})`}. Done on{' '}
                <b>{dayName(last)}</b>.
              </>
            ) : goal === 'date' && !end ? (
              'Choose the day on which you want to be done.'
            ) : (
              'Choose at least one study day and one lecture a day.'
            )}
          </p>
          <button
            type="button"
            className="btn is-yellow"
            disabled={!last}
            onClick={() => p.onAdd(open.map((video, i) => planItem(playlist, video, days[i])))}
          >
            <Plus size={16} /> Add to my plan
          </button>
        </>
      )}
      {planned.length > 0 && (
        <button type="button" className="btn is-small" onClick={() => p.onDelete(planned.map((item) => item.id))}>
          <Trash2 size={15} /> Remove {count(planned.length, 'planned lecture')}
        </button>
      )}
    </section>
  );
};

/** Single lectures for the chosen day. */
const PickLectures: React.FC<PartProps & { day: string }> = (p) => {
  const { playlist, plan, day } = p;
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const there = new Set(plan.filter((item) => item.date === day).map((item) => item.videoId));
  const open = playlist.videos.filter((video) => !video.completed);
  const chosen = open.filter((video) => picked.includes(video.id) && !there.has(video.id));
  return (
    <form
      className="card card-pad plan-form"
      onSubmit={(event) => {
        event.preventDefault();
        p.onAdd(chosen.map((video) => planItem(playlist, video, day, note)));
        setPicked([]);
        setNote('');
      }}
    >
      <h2 className="card-title">
        <Plus size={20} /> Add lectures on {parseLocalDateKey(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
      </h2>
      <PlaylistField {...p} />
      {open.length === 0 && <p>All lectures of this playlist are finished.</p>}
      <div className="plan-list" data-own-scroll>
        {open.map((video) => (
          <label key={video.id}>
            <input
              type="checkbox"
              disabled={there.has(video.id)}
              checked={there.has(video.id) || picked.includes(video.id)}
              onChange={() => setPicked((ids) => (ids.includes(video.id) ? ids.filter((id) => id !== video.id) : [...ids, video.id]))}
            />
            <span className="is-cut">{video.title}</span>
          </label>
        ))}
      </div>
      <input className="field" value={note} placeholder="Note (optional)" aria-label="Note" onChange={(event) => setNote(event.target.value)} />
      <button type="submit" className="btn is-yellow" disabled={chosen.length === 0}>
        <Plus size={16} /> Add {chosen.length > 0 && count(chosen.length, 'lecture')}
      </button>
    </form>
  );
};
