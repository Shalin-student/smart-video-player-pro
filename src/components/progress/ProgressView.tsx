import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  ListVideo,
  Pencil,
  Play,
  RotateCcw,
  Target,
  Zap,
} from 'lucide-react';
import { averageSpeed, computeCourseEtaAndTimeSaved } from '../../lib/lectureIntelligence';
import { extractPlaylistDailyStats, getPlaylistTimelineMeta } from '../../lib/playlistAnalytics';
import { calculateStreaks, STREAK_MIN_SECONDS } from '../../lib/storage';
import { Badge, hardMoments, studyBadges, studyTrend, TIER_NAMES, TrendRange, weekdayMeans } from '../../lib/studyStats';
import '../../styles/progress.css';
import { PlayerAppState } from '../../types/player';
import { formatDurationHuman, formatTime } from '../../utils/format';
import { count } from '../dates';
import { PageHead } from '../PageHead';
import { Select } from '../Select';
import { BarChart } from './BarChart';
import { StoragePanel } from './StoragePanel';
import { StudyCalendar } from './StudyCalendar';

interface ProgressViewProps {
  state: PlayerAppState;
  /** A playlist ID, or 'all' */
  scope: string;
  onScope: (id: string) => void;
  onGoal: (minutes: number) => void;
  onOpenVideo: (playlistId: string, videoId: string, time: number) => void;
  onClearNotes: () => void;
  onClearHistory: () => void;
  onClearCopies: () => Promise<void>;
  onReset: () => Promise<boolean>;
  onGoHome: () => void;
  onOpenQuickMenu: () => void;
  backup: React.ReactNode;
}

const RANGES: [TrendRange, string][] = [
  ['days', '14 days'],
  ['weeks', '12 weeks'],
  ['months', '12 months'],
];
const MANY_PLAYLISTS = 8;

export const ProgressView: React.FC<ProgressViewProps> = (p) => {
  const { state } = p;
  const { playlists, settings } = state;
  const playlist = playlists.find((pl) => pl.id === p.scope) ?? null;
  const [range, setRange] = useState<TrendRange>('days');
  const [allRows, setAllRows] = useState(false);

  const shown = useMemo(() => (playlist ? [playlist] : playlists), [playlist, playlists]);
  const stats = useMemo(() => (playlist ? extractPlaylistDailyStats(playlist.id, state.dailyStats) : state.dailyStats), [playlist, state.dailyStats]);
  const timeline = useMemo(() => (playlist ? getPlaylistTimelineMeta(playlist, stats) : null), [playlist, stats]);
  const streaks = useMemo(() => calculateStreaks(stats), [stats]);
  const course = useMemo(() => computeCourseEtaAndTimeSaved(shown, stats), [shown, stats]);
  const moments = useMemo(() => hardMoments(shown), [shown]);

  const days = Object.values(stats);
  const studySeconds = timeline?.effectiveWatchSeconds ?? days.reduce((sum, day) => sum + day.seconds, 0);
  const videos = shown.flatMap((pl) => pl.videos);
  const finished = videos.filter((v) => v.completed).length;
  const percent = videos.length > 0 ? Math.round((finished / videos.length) * 100) : 0;
  const goal = settings.dailyGoalMinutes;
  const today = Math.floor(streaks.todaySeconds / 60);
  const missing = Math.ceil((STREAK_MIN_SECONDS - streaks.todaySeconds) / 60);
  const speed = averageSpeed(days);

  const badges = useMemo(() => {
    const mine = <T extends { playlistId: string }>(list: T[]) => (playlist ? list.filter((item) => item.playlistId === playlist.id) : list).length;
    return studyBadges({
      bestStreak: streaks.best,
      studySeconds,
      finishedLectures: finished,
      goalDays: Object.values(stats).filter((day) => day.seconds >= goal * 60).length,
      notes: mine(state.bookmarks) + mine(state.pdfQueue) + mine(state.flashcards),
      savedSeconds: course.timeSavedSeconds,
      studyDays: Object.values(stats).filter((day) => day.seconds > 0).length,
      coursePercent: percent,
    });
  }, [
    playlist,
    stats,
    streaks.best,
    studySeconds,
    finished,
    goal,
    state.bookmarks,
    state.pdfQueue,
    state.flashcards,
    course.timeSavedSeconds,
    percent,
  ]);

  const trend = useMemo(() => studyTrend(stats, range), [stats, range]);
  const weekdays = useMemo(() => weekdayMeans(stats), [stats]);
  const trendTotal = trend.reduce((sum, bar) => sum + bar.seconds, 0);
  const bestWeekday = weekdays.reduce((best, bar) => (bar.seconds > best.seconds ? bar : best));
  const rows = allRows ? playlists : playlists.slice(0, MANY_PLAYLISTS);

  return (
    <div className="progress">
      <PageHead
        title="My progress"
        about="Your study time, streaks and finished lectures"
        onGoHome={p.onGoHome}
        onOpenQuickMenu={p.onOpenQuickMenu}
      />
      <div className="page-body">
        {playlists.length > 0 && (
          <div className="scope" data-testid="progress-scope">
            <Select
              label="Playlist"
              value={playlist?.id ?? 'all'}
              onChange={p.onScope}
              options={[
                { value: 'all', label: 'All playlists', badge: String(playlists.length) },
                ...playlists.map((pl) => ({ value: pl.id, label: pl.name })),
              ]}
            />
            {timeline && (
              <p>
                Added on {timeline.startedDateLabel}. You studied on <b>{timeline.activeDaysSinceStart}</b> of{' '}
                <b>{count(timeline.daysSinceStart, 'day')}</b> since then ({timeline.consistencyPct}%).
                {timeline.hasLegacyUntrackedTime && ' Older study time has no dates, so it is only in the total.'}
              </p>
            )}
          </div>
        )}

        <div className="stats">
          <div className="stat card is-yellow">
            <h2>
              <Clock size={17} /> Study time
            </h2>
            <strong data-testid="study-time">{formatDurationHuman(studySeconds)}</strong>
            <p>
              {speed.toFixed(2)}× on average, <b>{formatDurationHuman(course.timeSavedSeconds)}</b> saved
            </p>
          </div>
          <div className="stat card is-mint">
            <h2>
              <CheckCircle2 size={17} /> Finished
            </h2>
            <strong data-testid="finished-percent">{percent}%</strong>
            <p>
              {finished} of {count(videos.length, 'lecture')}.{' '}
              {course.estimatedDays === null
                ? 'Study 30 minutes to see a finish date.'
                : course.estimatedDays === 0
                  ? 'All done!'
                  : `Done around ${course.targetDateLabel} at your pace.`}
            </p>
          </div>
          <div className="stat card is-lavender">
            <h2>
              <Flame size={17} /> Streak
            </h2>
            <strong data-testid="streak">{count(streaks.current, 'day')}</strong>
            <p>
              Best: {count(streaks.best, 'day')}. {streaks.todayQualified ? 'Today counts!' : `${missing} more minutes and today counts.`}
            </p>
          </div>
          <div className="stat card is-pink">
            <h2>
              <Target size={17} /> Today
            </h2>
            <strong>
              {today} <small>of {goal} min</small>
            </strong>
            <span className="meter">
              <span style={{ width: `${Math.min(100, (today / Math.max(1, goal)) * 100)}%` }} />
            </span>
            <GoalField goal={goal} onGoal={p.onGoal} />
          </div>
        </div>

        <div className="progress-two">
          <section className="card card-pad">
            <div className="card-bar">
              <h2 className="card-title">
                <BarChart3 size={20} /> Study time
              </h2>
              <div className="segment" role="tablist" aria-label="Range">
                {RANGES.map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={range === id} onClick={() => setRange(id)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <BarChart
              bars={trend}
              label="Study time"
              summary={
                <>
                  <b>{formatDurationHuman(trendTotal)}</b> in the last {RANGES.find(([id]) => id === range)?.[1]}
                </>
              }
              line={range === 'days' ? { name: 'Goal', seconds: goal * 60 } : undefined}
            />
          </section>
          <section className="card card-pad">
            <h2 className="card-title">
              <Calendar size={20} /> Your week
            </h2>
            <BarChart
              bars={weekdays}
              label="Study time for each day of the week"
              summary={
                bestWeekday.seconds > 0 ? <>You study most on {bestWeekday.title.replace(', on average', 's')}</> : 'Average of the last 12 weeks'
              }
            />
          </section>
        </div>

        <StudyCalendar stats={stats} startKey={timeline?.startDateKey ?? null} />

        <div className="progress-two is-even">
          {playlists.length > 0 && (
            <section className="card card-pad">
              <h2 className="card-title">
                <ListVideo size={20} /> Playlists
              </h2>
              <div className="course-rows">
                {rows.map((pl) => {
                  const done = pl.videos.filter((v) => v.completed).length;
                  const time = pl.videos.reduce((sum, v) => sum + v.watchTime, 0);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      aria-pressed={pl.id === playlist?.id}
                      onClick={() => p.onScope(pl.id === playlist?.id ? 'all' : pl.id)}
                    >
                      <b className="is-cut">{pl.name}</b>
                      <span className="num">{formatDurationHuman(time)}</span>
                      <span className="meter">
                        <span style={{ width: `${pl.videos.length > 0 ? (done / pl.videos.length) * 100 : 0}%` }} />
                      </span>
                      <span className="num">
                        {done}/{pl.videos.length}
                      </span>
                    </button>
                  );
                })}
              </div>
              {playlists.length > MANY_PLAYLISTS && (
                <button type="button" className="btn is-small" onClick={() => setAllRows(!allRows)}>
                  {allRows ? 'Show fewer' : `Show all ${playlists.length}`}
                </button>
              )}
            </section>
          )}
          <section className="card card-pad">
            <h2 className="card-title">
              <RotateCcw size={20} /> Parts you played again
            </h2>
            {moments.length === 0 && <p>When you jump back in a lecture, the difficult parts are listed here, so you can revise them.</p>}
            <div className="moment-rows">
              {moments.map((moment) => (
                <button key={moment.videoId} type="button" onClick={() => p.onOpenVideo(moment.playlistId, moment.videoId, moment.time)}>
                  <Play size={14} fill="currentColor" />
                  <b className="is-cut">{moment.title}</b>
                  <span className="num">{formatTime(moment.time)}</span>
                  <span className="chip num">{moment.times}×</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <section className="card card-pad">
          <div className="card-bar">
            <h2 className="card-title">
              <Award size={20} /> Badges
            </h2>
            <span className="chip">
              {badges.filter((badge) => badge.tier > 0).length} of {badges.length}
            </span>
          </div>
          <div className="badges">
            {badges.map((badge) => (
              <BadgeRow key={badge.id} badge={badge} />
            ))}
          </div>
        </section>

        <div className="progress-two is-even">
          {p.backup}
          <StoragePanel
            state={state}
            onClearNotes={p.onClearNotes}
            onClearHistory={p.onClearHistory}
            onClearCopies={p.onClearCopies}
            onReset={p.onReset}
          />
        </div>
      </div>
    </div>
  );
};

const GoalField: React.FC<{ goal: number; onGoal: (minutes: number) => void }> = ({ goal, onGoal }) => {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null)
    return (
      <button type="button" className="chip" data-testid="change-goal" onClick={() => setDraft(String(goal))}>
        <Pencil size={13} /> Change goal
      </button>
    );
  const save = () => {
    const minutes = Math.round(Number(draft));
    if (minutes >= 1) onGoal(minutes);
    setDraft(null);
  };
  return (
    <form
      className="goal-form"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <input
        className="field"
        type="number"
        inputMode="numeric"
        min={1}
        autoFocus
        value={draft}
        aria-label="Daily goal in minutes"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === 'Escape' && setDraft(null)}
      />
      minutes
    </form>
  );
};

const ICONS: Record<Badge['id'], React.ReactNode> = {
  streak: <Flame size={20} />,
  hours: <Clock size={20} />,
  finished: <CheckCircle2 size={20} />,
  goal: <Target size={20} />,
  notes: <BookOpen size={20} />,
  saved: <Zap size={20} />,
  days: <Calendar size={20} />,
  course: <Crown size={20} />,
};

const BadgeRow: React.FC<{ badge: Badge }> = ({ badge }) => (
  <div className={`badge tier-${badge.tier}`}>
    <span className="badge-icon">{ICONS[badge.id]}</span>
    <div>
      <b>{badge.title}</b>
      <span className="badge-tier">{TIER_NAMES[badge.tier]}</span>
      <p>{badge.about}</p>
      <span className="meter">
        <span style={{ width: `${badge.percent}%` }} />
      </span>
      <small className="num">
        {badge.now}
        {badge.next && ` of ${badge.next}`}
      </small>
    </div>
  </div>
);
