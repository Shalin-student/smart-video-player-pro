import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Flame,
  HardDrive,
  Layers,
  Menu,
  PieChart,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { Bookmark, DailyWatchStats, PlayerAppState, Playlist } from '../types/player';
import { calculateStreaks } from '../lib/storage';
import { computeCourseEtaAndTimeSaved } from '../lib/lectureIntelligence';
import {
  extractPlaylistDailyStats,
  getPlaylistTimelineMeta,
  parseLocalDateKey,
} from '../lib/playlistAnalytics';
import { countStoredDirectoryHandles } from '../lib/fsHandles';
import { getBrowserStorageEstimate } from '../lib/idbStore';
import {
  clearMediaVault,
  countStoredFileHandles,
  getMediaVaultStats,
} from '../lib/mediaVault';
import { formatBytes, formatDurationHuman, toLocalDateKey } from '../utils/format';
import { ProSelect } from './ProSelect';

interface AnalyticsViewProps {
  state: PlayerAppState;
  playlists: Playlist[];
  bookmarks: Bookmark[];
  dailyStats: Record<string, DailyWatchStats>;
  dailyGoalMinutes: number;
  selectedPlaylistId?: string;
  onSelectPlaylistId?: (playlistId: string) => void;
  onChangeDailyGoal: (mins: number) => void;
  onClearBookmarks: () => void;
  onClearWatchHistory: () => void;
  onClearCachedVideos: () => Promise<void>;
  onLoadSampleHistory: () => void;
  onResetAllData: () => Promise<boolean>;
  onGoHome: () => void;
  onOpenQuickMenu: () => void;
  backupSection?: React.ReactNode;
}

const DONUT_PALETTE = ['#6366f1', '#14b8a6', '#f59e0b', '#ec4899', '#38bdf8', '#a855f7', '#22c55e'];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  state,
  playlists,
  bookmarks,
  dailyStats,
  dailyGoalMinutes,
  selectedPlaylistId = 'all',
  onSelectPlaylistId,
  onChangeDailyGoal,
  onClearBookmarks,
  onClearWatchHistory,
  onClearCachedVideos,
  onLoadSampleHistory,
  onResetAllData,
  onGoHome,
  onOpenQuickMenu,
  backupSection,
}) => {
  const [internalScopeId, setInternalScopeId] = useState<string>(selectedPlaylistId);
  useEffect(() => {
    setInternalScopeId(selectedPlaylistId);
  }, [selectedPlaylistId]);

  const effectiveScopeId = useMemo(() => {
    if (internalScopeId === 'all') return 'all';
    return playlists.some((p) => p.id === internalScopeId) ? internalScopeId : 'all';
  }, [internalScopeId, playlists]);

  const handleSelectScope = (nextId: string) => {
    setInternalScopeId(nextId);
    onSelectPlaylistId?.(nextId);
    setHoveredCell(null);
    setHoveredMonthPoint(null);
  };

  const selectedPlaylist = useMemo(
    () => (effectiveScopeId === 'all' ? null : playlists.find((p) => p.id === effectiveScopeId) ?? null),
    [effectiveScopeId, playlists]
  );

  const scopedPlaylists = useMemo(
    () => (selectedPlaylist ? [selectedPlaylist] : playlists),
    [selectedPlaylist, playlists]
  );

  const scopedDailyStats = useMemo(
    () => (selectedPlaylist ? extractPlaylistDailyStats(selectedPlaylist.id, dailyStats) : dailyStats),
    [selectedPlaylist, dailyStats]
  );

  const scopedBookmarks = useMemo(
    () => (selectedPlaylist ? bookmarks.filter((b) => b.playlistId === selectedPlaylist.id) : bookmarks),
    [selectedPlaylist, bookmarks]
  );

  const playlistTimelineMeta = useMemo(
    () => (selectedPlaylist ? getPlaylistTimelineMeta(selectedPlaylist, scopedDailyStats) : null),
    [selectedPlaylist, scopedDailyStats]
  );

  // Quick summary chips for every playlist in the top Personal Playlist Scope Selector
  const playlistScopeCards = useMemo(() => {
    return playlists.map((pl, idx) => {
      const plStats = extractPlaylistDailyStats(pl.id, dailyStats);
      const plStreaks = calculateStreaks(plStats);
      const plMeta = getPlaylistTimelineMeta(pl, plStats);
      const done = pl.videos.filter((v) => v.completed).length;
      const total = pl.videos.length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      return {
        id: pl.id,
        name: pl.name,
        color: pl.accentColor || DONUT_PALETTE[idx % DONUT_PALETTE.length],
        done,
        total,
        pct,
        streak: plStreaks.current,
        startedDateLabel: plMeta.startedDateLabel,
        daysSinceStart: plMeta.daysSinceStart,
        consistencyPct: plMeta.consistencyPct,
      };
    });
  }, [playlists, dailyStats]);

  const [heatmapMode, setHeatmapMode] = useState<'monthly' | 'yearly'>('monthly');
  const [monthCursor, setMonthCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [hoveredCell, setHoveredCell] = useState<{
    date: string;
    label: string;
    seconds: number;
    completed: number;
    sessions: number;
    isPreStart?: boolean;
    isStartDay?: boolean;
  } | null>(null);
  const [hoveredDonutIdx, setHoveredDonutIdx] = useState<number | null>(null);
  const [hoveredMonthPoint, setHoveredMonthPoint] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [linkedFolderCount, setLinkedFolderCount] = useState(0);
  const [linkedFileHandleCount, setLinkedFileHandleCount] = useState(0);
  const [storageEstimate, setStorageEstimate] = useState<{ usage: number; quota: number } | null>(null);
  const [vaultStats, setVaultStats] = useState<{ count: number; totalBytes: number; persistent: boolean }>({
    count: 0,
    totalBytes: 0,
    persistent: false,
  });
  const [confirmAction, setConfirmAction] = useState<'bookmarks' | 'history' | 'vault' | 'reset' | null>(null);

  const refreshStorage = () => {
    countStoredDirectoryHandles().then(setLinkedFolderCount).catch(() => {});
    countStoredFileHandles().then(setLinkedFileHandleCount).catch(() => {});
    getBrowserStorageEstimate().then(setStorageEstimate).catch(() => {});
    getMediaVaultStats().then(setVaultStats).catch(() => {});
  };

  useEffect(() => {
    refreshStorage();
  }, [playlists.length, bookmarks.length, state.pdfQueue.length]);

  const streaks = useMemo(() => calculateStreaks(scopedDailyStats), [scopedDailyStats]);
  const courseEta = useMemo(
    () => computeCourseEtaAndTimeSaved(scopedPlaylists, scopedDailyStats),
    [scopedPlaylists, scopedDailyStats]
  );

  const totals = useMemo(() => {
    const allVideos = scopedPlaylists.flatMap((p) => p.videos);
    const dailySeconds = Object.values(scopedDailyStats).reduce((s, d) => s + d.seconds, 0);
    const totalSeconds = playlistTimelineMeta
      ? playlistTimelineMeta.effectiveWatchSeconds
      : dailySeconds;
    const completed = allVideos.filter((v) => v.completed).length;
    const totalVideos = allVideos.length;
    const rate = totalVideos > 0 ? Math.round((completed / totalVideos) * 100) : 0;
    const speedSum = Object.values(scopedDailyStats).reduce((s, d) => s + (d.speedSum || 0), 0);
    const speedSamples = Object.values(scopedDailyStats).reduce((s, d) => s + (d.speedSamples || 0), 0);
    const avgSpeed = speedSamples > 0 ? speedSum / speedSamples : 1.0;
    const totalCourseSeconds = allVideos.reduce((s, v) => s + (v.duration || 0), 0);
    return { totalSeconds, dailySeconds, completed, totalVideos, rate, avgSpeed, totalCourseSeconds };
  }, [scopedPlaylists, scopedDailyStats, playlistTimelineMeta]);

  const globalRate = useMemo(() => {
    const allVids = playlists.flatMap((p) => p.videos);
    const done = allVids.filter((v) => v.completed).length;
    return allVids.length > 0 ? Math.round((done / allVids.length) * 100) : 0;
  }, [playlists]);

  // 1. YEARLY 365-DAY HEATMAP (Scoped to Global OR Selected Playlist with Pre-Start Awareness!)
  const { heatmapWeeks, monthLabels, activeDaysCount, yearSeconds } = useMemo(() => {
    const today = new Date();
    const start = new Date(today);
    start.setDate(today.getDate() - 364);
    start.setDate(start.getDate() - start.getDay());
    const startKey = playlistTimelineMeta?.startDateKey ?? null;

    const weeks: {
      date: string;
      label: string;
      seconds: number;
      completed: number;
      sessions: number;
      level: number;
      isFuture: boolean;
      isPreStart: boolean;
      isStartDay: boolean;
    }[][] = [];
    const months: { label: string; col: number }[] = [];
    let lastMonth = -1;
    let activeDays = 0;
    let totalSec = 0;

    const cursor = new Date(start);
    let col = 0;
    while (cursor <= today) {
      const week: typeof weeks[number] = [];
      let weekMonth = -1;
      for (let d = 0; d < 7; d++) {
        const key = toLocalDateKey(cursor);
        const isFuture = cursor > today;
        const isPreStart = Boolean(startKey && !isFuture && key < startKey);
        const isStartDay = Boolean(startKey && key === startKey);
        const stat = scopedDailyStats[key];
        const seconds = isFuture || isPreStart ? 0 : stat?.seconds ?? 0;
        const completed = isFuture || isPreStart ? 0 : stat?.videosCompleted ?? 0;
        const sessions = isFuture || isPreStart ? 0 : stat?.sessions ?? 0;
        if (!isFuture && !isPreStart && seconds > 0) {
          activeDays += 1;
          totalSec += seconds;
        }
        const level =
          seconds === 0 ? 0 : seconds < 900 ? 1 : seconds < 1800 ? 2 : seconds < 3600 ? 3 : 4;
        if (d === 0) weekMonth = cursor.getMonth();
        const label = cursor.toLocaleDateString(undefined, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        week.push({ date: key, label, seconds, completed, sessions, level, isFuture, isPreStart, isStartDay });
        cursor.setDate(cursor.getDate() + 1);
      }
      if (weekMonth !== lastMonth && col > 0) {
        months.push({
          label: new Date(start.getFullYear(), weekMonth, 1).toLocaleDateString(undefined, { month: 'short' }),
          col,
        });
        lastMonth = weekMonth;
      } else if (col === 0) {
        lastMonth = weekMonth;
      }
      weeks.push(week);
      col += 1;
    }
    return { heatmapWeeks: weeks, monthLabels: months, activeDaysCount: activeDays, yearSeconds: totalSec };
  }, [scopedDailyStats, playlistTimelineMeta?.startDateKey]);

  // 2. MONTHLY CALENDAR HEATMAP (Scoped to Global OR Selected Playlist with START & Pre-Start markers!)
  const monthlyHeatmap = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayKey = toLocalDateKey();
    const startKey = playlistTimelineMeta?.startDateKey ?? null;

    const cells: {
      key: string;
      day: number | null;
      label: string;
      seconds: number;
      completed: number;
      sessions: number;
      level: number;
      isToday: boolean;
      isFuture: boolean;
      isPreStart: boolean;
      isStartDay: boolean;
    }[] = [];

    for (let i = 0; i < firstDow; i++) {
      cells.push({
        key: `pad-${i}`,
        day: null,
        label: '',
        seconds: 0,
        completed: 0,
        sessions: 0,
        level: 0,
        isToday: false,
        isFuture: false,
        isPreStart: false,
        isStartDay: false,
      });
    }

    let monthSeconds = 0;
    let monthActiveDays = 0;
    let peakSeconds = 0;
    let peakDay = '-';

    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, month, d);
      const key = toLocalDateKey(dt);
      const isFuture = key > todayKey;
      const isPreStart = Boolean(startKey && !isFuture && key < startKey);
      const isStartDay = Boolean(startKey && key === startKey);
      const stat = scopedDailyStats[key];
      const seconds = isFuture || isPreStart ? 0 : stat?.seconds ?? 0;
      const completed = isFuture || isPreStart ? 0 : stat?.videosCompleted ?? 0;
      const sessions = isFuture || isPreStart ? 0 : stat?.sessions ?? 0;
      if (seconds > 0) {
        monthSeconds += seconds;
        monthActiveDays += 1;
        if (seconds > peakSeconds) {
          peakSeconds = seconds;
          peakDay = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        }
      }
      const level =
        seconds === 0 ? 0 : seconds < 900 ? 1 : seconds < 1800 ? 2 : seconds < 3600 ? 3 : 4;
      cells.push({
        key,
        day: d,
        label: dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
        seconds,
        completed,
        sessions,
        level,
        isToday: key === todayKey,
        isFuture,
        isPreStart,
        isStartDay,
      });
    }

    return {
      title: monthCursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      cells,
      monthSeconds,
      monthActiveDays,
      avgActiveSec: monthActiveDays > 0 ? Math.round(monthSeconds / monthActiveDays) : 0,
      peakDay,
      peakSeconds,
    };
  }, [monthCursor, scopedDailyStats, playlistTimelineMeta?.startDateKey]);

  // 3. DONUT CHART: Watch Time & Mastery Distribution Across Playlists
  const playlistDonut = useMemo(() => {
    const raw = playlists.map((pl, idx) => {
      const watchSec = pl.videos.reduce((s, v) => s + (v.watchTime || 0), 0);
      const totalDur = pl.videos.reduce((s, v) => s + (v.duration || 0), 0);
      const done = pl.videos.filter((v) => v.completed).length;
      const total = pl.videos.length;
      return {
        id: pl.id,
        name: pl.name,
        watchSec,
        totalDur,
        done,
        total,
        pctDone: total > 0 ? Math.round((done / total) * 100) : 0,
        color: pl.accentColor || DONUT_PALETTE[idx % DONUT_PALETTE.length],
      };
    });

    const sumWatch = raw.reduce((s, x) => s + x.watchSec, 0);
    const basis = sumWatch > 0 ? 'watch' : 'videos';
    const totalBasis =
      basis === 'watch'
        ? sumWatch
        : raw.reduce((s, x) => s + Math.max(1, x.total), 0);

    let offset = 0;
    const segments = raw
      .map((item) => {
        const val = basis === 'watch' ? item.watchSec : Math.max(1, item.total);
        const frac = totalBasis > 0 ? val / totalBasis : 0;
        const seg = { ...item, frac, startFrac: offset };
        offset += frac;
        return seg;
      })
      .filter((s) => s.frac > 0);

    return { segments, basis, sumWatch };
  }, [playlists]);

  // 4. 6-MONTH WATCH TIME TREND AREA CHART + DAY-OF-WEEK FOCUS DISTRIBUTION (Scoped to Global OR Selected Playlist)
  const sixMonthTrend = useMemo(() => {
    const now = new Date();
    const buckets: { key: string; label: string; minutes: number; sessions: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      let secs = 0;
      let sess = 0;
      Object.values(scopedDailyStats).forEach((st) => {
        if (st.date.startsWith(ym)) {
          secs += st.seconds;
          sess += st.sessions || 0;
        }
      });
      buckets.push({
        key: ym,
        label: d.toLocaleDateString(undefined, { month: 'short' }),
        minutes: Math.round(secs / 60),
        sessions: sess,
      });
    }
    return buckets;
  }, [scopedDailyStats]);

  const weekdayDist = useMemo(() => {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const mins = Array(7).fill(0) as number[];
    Object.values(scopedDailyStats).forEach((st) => {
      const dt = new Date(`${st.date}T00:00:00`);
      if (!Number.isNaN(dt.getTime())) {
        mins[dt.getDay()] += Math.round(st.seconds / 60);
      }
    });
    const maxM = Math.max(1, ...mins);
    return names.map((label, idx) => ({
      label,
      minutes: mins[idx],
      pct: Math.round((mins[idx] / maxM) * 100),
    }));
  }, [scopedDailyStats]);

  // 5. STORAGE BREAKDOWN: Separates Actual Browser Storage Used vs Linked Original Videos on Disk (Requirement 13)
  const storageBreakdown = useMemo(() => {
    const sizeOf = (val: unknown) => new Blob([JSON.stringify(val)]).size;
    const plBytes = sizeOf(state.playlists);
    const bmBytes = sizeOf(state.bookmarks);
    const pdfBytes = sizeOf(state.pdfQueue);
    const statsBytes = sizeOf(state.dailyStats);
    const planBytes = sizeOf(state.studyPlan);
    const stateTotal = plBytes + bmBytes + pdfBytes + statsBytes + planBytes;
    const totalUsed = storageEstimate?.usage ?? stateTotal + vaultStats.totalBytes;
    const quota = storageEstimate?.quota ?? 100 * 1024 * 1024;

    const localVideos = state.playlists.flatMap((p) => p.videos).filter((v) => v.sourceType === 'local');
    const linkedOriginalBytes = localVideos.reduce((acc, v) => acc + (v.fileSize || 0), 0);

    return {
      totalUsed,
      quota,
      pct: Math.min(100, (totalUsed / Math.max(1, quota)) * 100),
      linkedLocalCount: localVideos.length,
      linkedOriginalBytes,
      items: [
        { label: 'Playlists & Progress', bytes: plBytes, color: '#14b8a6' },
        { label: 'Visual Bookmarks', bytes: bmBytes, color: '#f59e0b' },
        { label: `PDF Queue (${state.pdfQueue.length})`, bytes: pdfBytes, color: '#ec4899' },
        { label: 'Watch History & Plan', bytes: statsBytes + planBytes, color: '#38bdf8' },
        {
          label: `Cached Video Copies (${vaultStats.count})`,
          bytes: vaultStats.totalBytes,
          color: vaultStats.totalBytes > 0 ? '#ef4444' : '#6366f1',
        },
      ],
    };
  }, [state.playlists, state.bookmarks, state.pdfQueue, state.dailyStats, state.studyPlan, storageEstimate, vaultStats]);

  const todayMinutes = Math.round(streaks.todaySeconds / 60);
  const goalPct = Math.min(100, Math.round((todayMinutes / Math.max(1, dailyGoalMinutes)) * 100));

  const achievements = [
    { title: 'Privacy Pioneer', desc: '100% local learning vault active', unlocked: true },
    { title: 'Deep Focus Streak', desc: 'Maintain a 3+ day learning streak', unlocked: streaks.best >= 3 },
    { title: 'Visual Note Taker', desc: 'Capture 3+ timestamped bookmarks', unlocked: scopedBookmarks.length >= 3 },
    { title: 'Course Finisher', desc: 'Complete at least 1 lesson', unlocked: totals.completed >= 1 },
    { title: 'Marathon Learner', desc: 'Accumulate 5+ hours of study', unlocked: totals.totalSeconds >= 5 * 3600 },
  ];

  // SVG Donut math
  const donutR = 64;
  const donutC = 2 * Math.PI * donutR;

  // SVG 6-Month Area Chart geometry
  const chartW = 460;
  const chartH = 156;
  const padX = 28;
  const padY = 18;
  const maxTrendMin = Math.max(60, ...sixMonthTrend.map((b) => b.minutes));
  const trendPoints = sixMonthTrend.map((b, i) => {
    const x = padX + (i / Math.max(1, sixMonthTrend.length - 1)) * (chartW - padX * 2);
    const y = chartH - padY - (b.minutes / maxTrendMin) * (chartH - padY * 2 - 10);
    return { ...b, x, y };
  });
  const linePath = trendPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    trendPoints.length > 0
      ? `${linePath} L ${trendPoints[trendPoints.length - 1].x.toFixed(1)} ${(chartH - padY).toFixed(1)} L ${trendPoints[0].x.toFixed(1)} ${(chartH - padY).toFixed(1)} Z`
      : '';

  return (
    <div className="sp-subpage">
      {/* Clean Banner — Backup & Restore lives inside Storage & Local Video Vault below */}
      <header className="sp-subpage-banner">
        <div className="sp-subpage-banner-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <button className="sp-btn-white tactile-press" onClick={onGoHome}>
              <ArrowLeft size={15} /> HOME
            </button>
            <div>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, color: '#ffffff', letterSpacing: '-0.02em' }}>
                SEE MY PROGRESS
              </h1>
              <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.88)', marginTop: 2 }}>
                Watch time intelligence, monthly &amp; yearly heatmaps, course mastery, and local vault storage.
              </div>
            </div>
          </div>
          <button
            className="sp-btn-square-white tactile-press"
            onClick={onOpenQuickMenu}
            title="Open Quick Menu"
            aria-label="Open menu"
          >
            <Menu size={17} />
          </button>
        </div>
      </header>

      <div className="page-container">
        {statusMsg && (
          <div className="card" style={{ marginBottom: 14, padding: 12, borderColor: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 700 }}>
            {statusMsg}
          </div>
        )}

        {/* 0. PERSONAL PLAYLIST SCOPE TRACKER — Switch seamlessly between Global & Any Individual Playlist! */}
        {playlists.length > 0 && (
          <div className="card sp-analytics-scope-card" data-testid="analytics-scope-bar" style={{ marginBottom: 18 }}>
            <div className="sp-scope-header">
              <div>
                <div className="card-title" style={{ margin: 0 }}>
                  <Layers size={16} color="var(--accent)" />
                  {selectedPlaylist ? `Personal Tracker · ${selectedPlaylist.name}` : 'Personal Tracker · All Playlists'}
                </div>
                <div style={{ fontSize: 12.2, color: 'var(--text-muted)', marginTop: 3 }}>
                  {selectedPlaylist && playlistTimelineMeta ? (
                    <>
                      Added <strong>{playlistTimelineMeta.startedDateLabel}</strong> (Day{' '}
                      <strong>{playlistTimelineMeta.daysSinceStart}</strong>) ·{' '}
                      <strong>{playlistTimelineMeta.consistencyPct}%</strong> consistency since start (
                      {playlistTimelineMeta.activeDaysSinceStart}/{playlistTimelineMeta.daysSinceStart} days)
                    </>
                  ) : (
                    <>
                      Inspect overall progress across all <strong>{playlists.length}</strong> playlists, or click any playlist below for its own personal progress, monthly &amp; yearly heatmaps, and ETA from the day it was added.
                    </>
                  )}
                </div>
              </div>

              {playlists.length >= 4 && (
                <div style={{ minWidth: 220 }}>
                  <ProSelect
                    size="sm"
                    value={effectiveScopeId}
                    onChange={handleSelectScope}
                    ariaLabel="Filter progress by playlist"
                    options={[
                      { value: 'all', label: `All Playlists (${playlists.length})`, badge: `${globalRate}%` },
                      ...playlistScopeCards.map((c) => ({
                        value: c.id,
                        label: c.name,
                        badge: `${c.pct}%`,
                      })),
                    ]}
                  />
                </div>
              )}
            </div>

            <div className="sp-scope-pills" role="tablist" aria-label="Playlist Progress Scope">
              <button
                type="button"
                role="tab"
                aria-selected={effectiveScopeId === 'all'}
                data-testid="scope-pill-all"
                className={`sp-scope-pill ${effectiveScopeId === 'all' ? 'active' : ''}`}
                onClick={() => handleSelectScope('all')}
              >
                <span className="sp-scope-dot" style={{ background: 'var(--accent)' }} />
                <span className="sp-scope-pill-name">All Playlists</span>
                <span className="sp-scope-pill-pct">{globalRate}%</span>
              </button>

              {playlistScopeCards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  role="tab"
                  aria-selected={effectiveScopeId === card.id}
                  data-testid={`scope-pill-${card.id}`}
                  className={`sp-scope-pill ${effectiveScopeId === card.id ? 'active' : ''}`}
                  onClick={() => handleSelectScope(card.id)}
                  title={`${card.name} — Started ${card.startedDateLabel} · ${card.done}/${card.total} done (${card.pct}%)`}
                >
                  <span className="sp-scope-dot" style={{ background: card.color }} />
                  <span className="sp-scope-pill-name">{card.name}</span>
                  <span className="sp-scope-pill-pct">{card.pct}%</span>
                  {card.streak > 0 && (
                    <span className="sp-scope-pill-streak">🔥{card.streak}d</span>
                  )}
                </button>
              ))}
            </div>

            {selectedPlaylist && playlistTimelineMeta && (
              <div className="sp-scope-meta-strip" data-testid="playlist-timeline-meta">
                <div className="sp-scope-meta-items">
                  <span className="sp-scope-meta-badge">
                    <Sparkles size={12} /> Started <strong>{playlistTimelineMeta.startedDateLabel}</strong>
                  </span>
                  <span className="sp-scope-meta-badge">
                    Day <strong>{playlistTimelineMeta.daysSinceStart}</strong> of this playlist
                  </span>
                  <span className="sp-scope-meta-badge">
                    Consistency <strong>{playlistTimelineMeta.consistencyPct}%</strong> ({playlistTimelineMeta.activeDaysSinceStart}/{playlistTimelineMeta.daysSinceStart}d)
                  </span>
                  <span className="sp-scope-meta-badge">
                    Remaining <strong>{Math.max(0, totals.totalVideos - totals.completed)}</strong>{' '}
                    {totals.totalVideos - totals.completed === 1 ? 'lesson' : 'lessons'}
                    {courseEta.remainingSeconds > 0 ? ` (${formatDurationHuman(courseEta.remainingSeconds)})` : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 28, fontSize: 11.5 }}
                    onClick={() => {
                      const d = parseLocalDateKey(playlistTimelineMeta.startDateKey);
                      setMonthCursor(new Date(d.getFullYear(), d.getMonth(), 1));
                      setHeatmapMode('monthly');
                    }}
                  >
                    <Calendar size={12} /> Jump to Start Month
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 28, fontSize: 11.5 }}
                    onClick={() => handleSelectScope('all')}
                  >
                    All Playlists
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 1. PRO KPI ROW */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 20 }}>
          <div className="sp-kpi-card pastel-white">
            <div className="sp-kpi-top">
              <span className="sp-kpi-label">{selectedPlaylist ? 'PLAYLIST WATCH TIME' : 'TOTAL WATCH TIME'}</span>
              <span className="sp-kpi-icon blue"><Clock size={16} /></span>
            </div>
            <div className="sp-kpi-val" data-testid="kpi-watch-time">{formatDurationHuman(totals.totalSeconds)}</div>
            <div className="sp-kpi-sub">
              Avg {totals.avgSpeed.toFixed(2)}× · Saved {formatDurationHuman(courseEta.timeSavedSeconds)}
            </div>
          </div>

          <div className="sp-kpi-card pastel-mint">
            <div className="sp-kpi-top">
              <span className="sp-kpi-label">{selectedPlaylist ? 'PLAYLIST MASTERY & ETA' : 'COURSE MASTERY & ETA'}</span>
              <span className="sp-kpi-icon"><CheckCircle2 size={16} /></span>
            </div>
            <div className="sp-kpi-val" data-testid="kpi-mastery-rate">{totals.rate}%</div>
            <div className="sp-kpi-sub">
              {totals.completed}/{totals.totalVideos} lessons · ETA: {courseEta.targetDateLabel}
            </div>
          </div>

          <div className="sp-kpi-card pastel-yellow">
            <div className="sp-kpi-top">
              <span className="sp-kpi-label">{selectedPlaylist ? 'PLAYLIST STREAK' : 'CONSISTENCY STREAK'}</span>
              <span className="sp-kpi-icon"><Flame size={16} /></span>
            </div>
            <div className="sp-kpi-val" data-testid="kpi-streak">{streaks.current} days</div>
            <div className="sp-kpi-sub">
              {playlistTimelineMeta ? (
                <>Best: {streaks.best}d · {playlistTimelineMeta.consistencyPct}% since {playlistTimelineMeta.startedDateLabel}</>
              ) : (
                <>Best: {streaks.best}d · {activeDaysCount} active days/yr</>
              )}
            </div>
          </div>

          <div className="sp-kpi-card pastel-lavender">
            <div className="sp-kpi-top" style={{ alignItems: 'center' }}>
              <span className="sp-kpi-label">{selectedPlaylist ? 'TODAY ON PLAYLIST' : 'DAILY GOAL'}</span>
              <div style={{ width: 108 }}>
                <ProSelect
                  size="sm"
                  value={String(dailyGoalMinutes)}
                  onChange={(v) => onChangeDailyGoal(Number(v))}
                  ariaLabel="Daily Goal Minutes"
                  options={[15, 30, 45, 60, 90, 120].map((m) => ({
                    value: String(m),
                    label: `${m}m/day`,
                  }))}
                />
              </div>
            </div>
            <div className="sp-kpi-val" style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
              {todayMinutes}m <span style={{ fontSize: 13.5, fontWeight: 700, opacity: 0.7 }}>/ {dailyGoalMinutes}m ({goalPct}%)</span>
            </div>
            <div className="mini-progress" style={{ height: 7, marginTop: 10 }}>
              <div className="mini-progress-fill done" style={{ width: `${goalPct}%` }} />
            </div>
          </div>
        </div>

        {/* 2. INTERACTIVE HEATMAP STUDIO (MONTHLY + YEARLY SWITCHER — PERSONAL PER PLAYLIST & GLOBAL) */}
        <div className="card gh-heatmap-card" style={{ marginBottom: 20 }}>
          <div className="gh-heatmap-head">
            <div>
              <div className="card-title" style={{ margin: 0 }}>
                <Calendar size={16} color="var(--teal)" />{' '}
                {selectedPlaylist ? `${selectedPlaylist.name} — Activity Heatmap` : 'Study Activity Heatmap'}
              </div>
              <div className="gh-heatmap-sub">
                {heatmapMode === 'monthly' ? (
                  <>
                    <strong>{monthlyHeatmap.monthActiveDays}</strong> active days in {monthlyHeatmap.title} ·{' '}
                    <strong>{formatDurationHuman(monthlyHeatmap.monthSeconds)}</strong> watched · Peak:{' '}
                    <strong>{monthlyHeatmap.peakDay}</strong>
                  </>
                ) : selectedPlaylist && playlistTimelineMeta ? (
                  <>
                    Started <strong>{playlistTimelineMeta.startedDateLabel}</strong> (Day{' '}
                    <strong>{playlistTimelineMeta.daysSinceStart}</strong>) ·{' '}
                    <strong>{playlistTimelineMeta.activeDaysSinceStart}</strong> active{' '}
                    {playlistTimelineMeta.activeDaysSinceStart === 1 ? 'day' : 'days'} (
                    <strong>{playlistTimelineMeta.consistencyPct}%</strong> consistency) ·{' '}
                    <strong>{formatDurationHuman(yearSeconds)}</strong> tracked · Best streak:{' '}
                    <strong>{streaks.best}d</strong>
                  </>
                ) : (
                  <>
                    <strong>{activeDaysCount}</strong> active days in the last 365 days ·{' '}
                    <strong>{formatDurationHuman(yearSeconds)}</strong> watched · Best streak:{' '}
                    <strong>{streaks.best}d</strong>
                  </>
                )}
              </div>
              {playlistTimelineMeta?.hasLegacyUntrackedTime && (
                <div style={{ fontSize: 11.5, color: 'var(--accent-ink)', marginTop: 4, fontWeight: 600 }}>
                  Per-playlist daily log tracks every session automatically from today forward; earlier total watch time ({formatDurationHuman(playlistTimelineMeta.videoWatchSeconds)}) is preserved above.
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div className="pro-seg-control" role="tablist" aria-label="Heatmap Range">
                <button
                  type="button"
                  role="tab"
                  aria-selected={heatmapMode === 'monthly'}
                  className={`pro-seg-btn ${heatmapMode === 'monthly' ? 'active' : ''}`}
                  onClick={() => setHeatmapMode('monthly')}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={heatmapMode === 'yearly'}
                  className={`pro-seg-btn ${heatmapMode === 'yearly' ? 'active' : ''}`}
                  onClick={() => setHeatmapMode('yearly')}
                >
                  Yearly (365d)
                </button>
              </div>
              {totals.totalSeconds === 0 && (
                <button className="icon-btn" style={{ height: 30, fontSize: 11.5 }} onClick={onLoadSampleHistory}>
                  Load Sample History
                </button>
              )}
            </div>
          </div>

          {heatmapMode === 'monthly' ? (
            <div className="pro-month-heatmap">
              <div className="pro-month-nav">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setMonthCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
                  aria-label="Previous month"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="pro-month-title">{monthlyHeatmap.title}</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setMonthCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
                  aria-label="Next month"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <div className="pro-month-weekdays">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>

              <div className="pro-month-grid">
                {monthlyHeatmap.cells.map((cell) =>
                  cell.day === null ? (
                    <div key={cell.key} className="pro-month-cell is-empty" />
                  ) : (
                    <div
                      key={cell.key}
                      className={`pro-month-cell level-${cell.level} ${cell.isToday ? 'is-today' : ''} ${
                        cell.isFuture ? 'is-future' : ''
                      } ${cell.isPreStart ? 'is-prestart' : ''} ${cell.isStartDay ? 'is-start-day' : ''}`}
                      onMouseEnter={() =>
                        !cell.isFuture &&
                        setHoveredCell({
                          date: cell.key,
                          label: cell.label,
                          seconds: cell.seconds,
                          completed: cell.completed,
                          sessions: cell.sessions,
                          isPreStart: cell.isPreStart,
                          isStartDay: cell.isStartDay,
                        })
                      }
                      onMouseLeave={() => setHoveredCell(null)}
                      title={
                        cell.isPreStart
                          ? `${cell.label}: Before this playlist was added`
                          : `${cell.label}: ${cell.seconds > 0 ? formatDurationHuman(cell.seconds) : 'No study'}${cell.isStartDay ? ' (Playlist Added)' : ''}`
                      }
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                        <span className="pro-month-daynum">{cell.day}</span>
                        {cell.isStartDay && <span className="pro-month-start-tag">START</span>}
                      </div>
                      <span className="pro-month-mins">
                        {cell.isPreStart
                          ? ''
                          : cell.seconds > 0
                          ? formatDurationHuman(cell.seconds)
                          : cell.isFuture
                          ? ''
                          : '—'}
                      </span>
                      {cell.completed > 0 && (
                        <span className="pro-month-done">✓{cell.completed}</span>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          ) : (
            <div className="gh-heatmap-scroll">
              <div className="gh-heatmap-shell">
                <div className="gh-months-row" aria-hidden="true">
                  {heatmapWeeks.map((_, wi) => {
                    const match = monthLabels.find((m) => m.col === wi);
                    return (
                      <span key={wi} className="gh-month-cell">
                        {match ? match.label : ''}
                      </span>
                    );
                  })}
                </div>
                <div className="gh-grid-with-days">
                  <div className="gh-days-col" aria-hidden="true">
                    <span />
                    <span>Mon</span>
                    <span />
                    <span>Wed</span>
                    <span />
                    <span>Fri</span>
                    <span />
                  </div>
                  <div className="gh-weeks-grid" role="img" aria-label="Yearly 365-day study heatmap">
                    {heatmapWeeks.map((week, wi) => (
                      <div key={wi} className="gh-week-col">
                        {week.map((cell) => (
                          <div
                            key={cell.date}
                            className={`gh-cell level-${cell.level} ${cell.isFuture ? 'is-future' : ''} ${
                              cell.isPreStart ? 'is-prestart' : ''
                            } ${cell.isStartDay ? 'is-start-day' : ''}`}
                            title={
                              cell.isPreStart
                                ? `${cell.label}: Before this playlist was added`
                                : `${cell.label}: ${cell.seconds > 0 ? formatDurationHuman(cell.seconds) : '0m'}${cell.isStartDay ? ' · Playlist Started' : ''}`
                            }
                            onMouseEnter={() =>
                              !cell.isFuture &&
                              setHoveredCell({
                                date: cell.date,
                                label: cell.label,
                                seconds: cell.seconds,
                                completed: cell.completed,
                                sessions: cell.sessions,
                                isPreStart: cell.isPreStart,
                                isStartDay: cell.isStartDay,
                              })
                            }
                            onMouseLeave={() => setHoveredCell(null)}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="gh-heatmap-footer">
            <div className="gh-tooltip-inline" role="status" aria-live="polite">
              {hoveredCell ? (
                hoveredCell.isPreStart ? (
                  <>
                    <strong>{hoveredCell.label}</strong> · Before this playlist was added
                  </>
                ) : (
                  <>
                    <strong>{hoveredCell.label}</strong>
                    {hoveredCell.isStartDay ? ' (Start Day)' : ''} ·{' '}
                    {hoveredCell.seconds > 0 ? formatDurationHuman(hoveredCell.seconds) : 'No study'}
                    {hoveredCell.completed > 0 ? ` · ${hoveredCell.completed} done` : ''}
                  </>
                )
              ) : selectedPlaylist ? (
                `Hover any day to inspect ${selectedPlaylist.name} study minutes & completed lessons`
              ) : (
                'Hover any day to inspect exact study minutes & completed lessons'
              )}
            </div>
            <div className="gh-legend">
              {selectedPlaylist && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginRight: 8 }}>
                  <span className="gh-cell is-prestart" aria-hidden="true" />
                  <span>Before added</span>
                </span>
              )}
              <span>Less</span>
              {[0, 1, 2, 3, 4].map((lvl) => (
                <span key={lvl} className={`gh-cell level-${lvl}`} aria-hidden="true" />
              ))}
              <span>More</span>
            </div>
          </div>
        </div>

        {/* 3. PRO CHARTS ROW: PLAYLIST DONUT CHART + 6-MONTH VELOCITY AREA CHART & WEEKDAY FOCUS */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16, marginBottom: 20 }}>
          {/* Donut Chart: Watch Time & Library Share */}
          <div className="card">
            <div className="card-title" style={{ marginBottom: 14 }}>
              <PieChart size={16} color="var(--accent)" /> Course Watch-Time Distribution
            </div>
            {playlistDonut.segments.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 12px', color: 'var(--text-muted)', fontSize: 13 }}>
                Add playlists and start watching to visualize your course breakdown.
              </div>
            ) : (
              <div className="pro-donut-layout">
                <div className="pro-donut-ring-wrap">
                  <svg width="164" height="164" viewBox="0 0 164 164" style={{ transform: 'rotate(-90deg)' }}>
                    <circle cx="82" cy="82" r={donutR} fill="none" stroke="var(--bg-subtle)" strokeWidth="20" />
                    {playlistDonut.segments.map((seg, i) => {
                      const dash = Math.max(2, seg.frac * donutC - 2.5);
                      const isHovered = hoveredDonutIdx === i;
                      return (
                        <circle
                          key={seg.id}
                          cx="82"
                          cy="82"
                          r={donutR}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth={isHovered ? 24 : 20}
                          strokeDasharray={`${dash} ${donutC}`}
                          strokeDashoffset={-seg.startFrac * donutC}
                          style={{ transition: 'stroke-width 0.18s ease', cursor: 'pointer' }}
                          onClick={() => handleSelectScope(effectiveScopeId === seg.id ? 'all' : seg.id)}
                          onMouseEnter={() => setHoveredDonutIdx(i)}
                          onMouseLeave={() => setHoveredDonutIdx(null)}
                        />
                      );
                    })}
                  </svg>
                  <div className="pro-donut-center">
                    <span className="pro-donut-center-val">
                      {hoveredDonutIdx !== null && playlistDonut.segments[hoveredDonutIdx]
                        ? `${Math.round(playlistDonut.segments[hoveredDonutIdx].frac * 100)}%`
                        : `${totals.rate}%`}
                    </span>
                    <span className="pro-donut-center-sub">
                      {hoveredDonutIdx !== null && playlistDonut.segments[hoveredDonutIdx]
                        ? playlistDonut.segments[hoveredDonutIdx].name.slice(0, 14)
                        : 'OVERALL'}
                    </span>
                  </div>
                </div>

                <div className="pro-donut-legend">
                  {playlistDonut.segments.slice(0, 6).map((seg, i) => (
                    <div
                      key={seg.id}
                      className={`pro-donut-row ${hoveredDonutIdx === i || effectiveScopeId === seg.id ? 'is-active' : ''}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => handleSelectScope(effectiveScopeId === seg.id ? 'all' : seg.id)}
                      onMouseEnter={() => setHoveredDonutIdx(i)}
                      onMouseLeave={() => setHoveredDonutIdx(null)}
                      title="Click to inspect this playlist's personal progress & heatmaps"
                    >
                      <span className="pro-donut-swatch" style={{ background: seg.color }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="pro-donut-name">
                          {seg.name}
                          {effectiveScopeId === seg.id && (
                            <span style={{ marginLeft: 6, fontSize: 9.5, fontWeight: 900, color: 'var(--accent-ink)' }}>
                              ● VIEWING
                            </span>
                          )}
                        </div>
                        <div className="pro-donut-meta">
                          {seg.done}/{seg.total} done ({seg.pctDone}%) · {formatDurationHuman(seg.watchSec)} watched
                        </div>
                      </div>
                      <span className="pro-donut-share">{Math.round(seg.frac * 100)}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 6-Month Watch Trend Area Chart + Weekday Focus Strip */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="card-title" style={{ margin: 0 }}>
                <TrendingUp size={16} color="var(--teal)" />{' '}
                {selectedPlaylist ? `6-Month Velocity · ${selectedPlaylist.name}` : '6-Month Watch Velocity'}
              </div>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                {hoveredMonthPoint !== null && sixMonthTrend[hoveredMonthPoint]
                  ? `${sixMonthTrend[hoveredMonthPoint].label}: ${sixMonthTrend[hoveredMonthPoint].minutes}m`
                  : `Total: ${formatDurationHuman(totals.totalSeconds)}`}
              </span>
            </div>

            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="pro-area-svg" role="img" aria-label="6-Month watch time trend chart">
              <defs>
                <linearGradient id="svpAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.42" />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75, 1].map((g) => {
                const gy = chartH - padY - g * (chartH - padY * 2 - 10);
                return (
                  <line
                    key={g}
                    x1={padX}
                    x2={chartW - padX}
                    y1={gy}
                    y2={gy}
                    stroke="var(--border-subtle)"
                    strokeDasharray="3 4"
                    strokeWidth="1"
                  />
                );
              })}
              {areaPath && <path d={areaPath} fill="url(#svpAreaGrad)" />}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {trendPoints.map((pt, idx) => (
                <g
                  key={pt.key}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredMonthPoint(idx)}
                  onMouseLeave={() => setHoveredMonthPoint(null)}
                >
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredMonthPoint === idx ? 6 : 4.2}
                    fill="var(--bg-surface)"
                    stroke="var(--accent)"
                    strokeWidth="2.5"
                  />
                  <text
                    x={pt.x}
                    y={chartH - 3}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontWeight="700"
                    fill="var(--text-muted)"
                  >
                    {pt.label}
                  </text>
                  {pt.minutes > 0 && (
                    <text
                      x={pt.x}
                      y={pt.y - 9}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="800"
                      fill="var(--text-bright)"
                    >
                      {pt.minutes}m
                    </text>
                  )}
                </g>
              ))}
            </svg>

            {/* Day-of-Week Focus Peak Strip */}
            <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                Focus Peak by Day of Week
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
                {weekdayDist.map((d) => (
                  <div key={d.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <div
                      style={{
                        width: '100%',
                        height: 36,
                        borderRadius: 6,
                        background: 'var(--bg-subtle)',
                        display: 'flex',
                        alignItems: 'flex-end',
                        overflow: 'hidden',
                        padding: 2,
                      }}
                      title={`${d.label}: ${d.minutes}m total`}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: `${Math.max(10, d.pct)}%`,
                          borderRadius: 4,
                          background: d.pct >= 80 ? 'var(--teal)' : 'var(--accent)',
                          opacity: d.minutes > 0 ? 0.92 : 0.2,
                          transition: 'height 0.25s ease',
                        }}
                      />
                    </div>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)' }}>{d.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 4. STORAGE VAULT & MILESTONES ROW */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(280px, 1fr)', gap: 16 }}>
          {/* Direct Folder Playback & Browser Storage Panel (Separates Browser Storage vs Linked Original Disk Size!) */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <div className="card-title" style={{ margin: 0 }}>
                <HardDrive size={16} color="var(--accent)" /> Storage &amp; Direct Folder Playback
              </div>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11,
                  fontWeight: 800,
                  padding: '3px 9px',
                  borderRadius: 99,
                  background: vaultStats.totalBytes === 0 ? 'var(--success-soft)' : 'var(--bg-subtle)',
                  color: vaultStats.totalBytes === 0 ? 'var(--success)' : 'var(--text-muted)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <ShieldCheck size={12} />
                Direct Folder Mode · {linkedFolderCount} Folder{linkedFolderCount === 1 ? '' : 's'} · {linkedFileHandleCount} Handle{linkedFileHandleCount === 1 ? '' : 's'}
              </span>
            </div>

            {/* Distinct Side-by-Side Comparison: Actual Browser Storage Used vs Linked Original Videos on Disk */}
            <div
              data-testid="storage-separation-summary"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: 10,
                marginBottom: 12,
              }}
            >
              <div
                data-testid="actual-browser-storage-card"
                style={{
                  padding: '11px 13px',
                  borderRadius: 11,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  borderLeft: '4px solid var(--accent)',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Actual Browser Storage Used
                </div>
                <div style={{ fontSize: 18, fontWeight: 900, fontFamily: 'monospace', color: 'var(--text-bright)', marginTop: 3 }}>
                  {formatBytes(storageBreakdown.totalUsed) || '0 B'}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  Quota: {formatBytes(storageBreakdown.quota)} ({storageBreakdown.pct.toFixed(2)}%) · Metadata, handles &amp; notes
                </div>
              </div>

              <div
                data-testid="linked-original-videos-card"
                style={{
                  padding: '11px 13px',
                  borderRadius: 11,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  borderLeft: '4px solid #14b8a6',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Linked Original Videos on Disk
                </div>
                <div style={{ fontSize: 18, fontWeight: 900, fontFamily: 'monospace', color: 'var(--text-bright)', marginTop: 3 }}>
                  {formatBytes(storageBreakdown.linkedOriginalBytes) || '0 B'}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  {storageBreakdown.linkedLocalCount} linked local {storageBreakdown.linkedLocalCount === 1 ? 'video' : 'videos'} ·{' '}
                  <strong style={{ color: vaultStats.totalBytes === 0 ? 'var(--success)' : 'var(--warning)' }}>
                    {vaultStats.totalBytes === 0
                      ? '0 B duplicated in browser'
                      : `${formatBytes(vaultStats.totalBytes)} legacy cache`}
                  </strong>
                </div>
              </div>
            </div>

            <div className="mini-progress" style={{ height: 8, marginBottom: 14 }}>
              <div className="mini-progress-fill" style={{ width: `${Math.max(1.5, storageBreakdown.pct)}%` }} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
              {storageBreakdown.items.map((row) => (
                <div
                  key={row.label}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderLeft: `3.5px solid ${row.color}`,
                  }}
                >
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>{row.label}</div>
                  <div style={{ fontSize: 15, fontWeight: 800, fontFamily: 'monospace', color: 'var(--text-bright)', marginTop: 2 }}>
                    {formatBytes(row.bytes) || '0 B'}
                  </div>
                </div>
              ))}
            </div>

            {backupSection}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {confirmAction ? (
                <>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--danger)' }}>
                    Confirm{' '}
                    {confirmAction === 'bookmarks'
                      ? 'clearing all bookmarks'
                      : confirmAction === 'history'
                      ? 'clearing watch history'
                      : confirmAction === 'vault'
                      ? 'cleaning cached video copies (preserves all folder/file handles, playlists & study progress)'
                      : 'resetting all data'}
                    ?
                    {confirmAction === 'reset'
                      ? ' Download a backup first if you may need this data.'
                      : ''}
                  </span>
                  <button
                    className="btn-primary"
                    style={{ height: 32, background: 'var(--danger)', color: '#ffffff', border: 'none' }}
                    onClick={async () => {
                      let ok = true;
                      if (confirmAction === 'bookmarks') onClearBookmarks();
                      if (confirmAction === 'history') onClearWatchHistory();
                      if (confirmAction === 'vault') {
                        await onClearCachedVideos();
                        refreshStorage();
                      }
                      if (confirmAction === 'reset') {
                        ok = await onResetAllData();
                        if (ok) {
                          await clearMediaVault();
                          refreshStorage();
                        }
                      }
                      setConfirmAction(null);
                      if (ok) {
                        setStatusMsg('Storage action completed cleanly.');
                        setTimeout(() => setStatusMsg(null), 2600);
                      }
                    }}
                  >
                    Yes, Proceed
                  </button>
                  <button className="btn-secondary" style={{ height: 32 }} onClick={() => setConfirmAction(null)}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button className="btn-secondary" style={{ height: 32, fontSize: 12 }} onClick={() => setConfirmAction('bookmarks')}>
                    <Trash2 size={13} /> Clear Notes
                  </button>
                  <button className="btn-secondary" style={{ height: 32, fontSize: 12 }} onClick={() => setConfirmAction('history')}>
                    <Trash2 size={13} /> Clear Watch History
                  </button>
                  <button
                    className="btn-secondary"
                    data-testid="clean-cached-videos-btn"
                    style={{ height: 32, fontSize: 12 }}
                    onClick={() => setConfirmAction('vault')}
                    title="Deletes only duplicate cached video blobs from browser storage while preserving all folder handles, file handles, playlists, and study progress"
                  >
                    <Database size={13} /> Clean Cached Videos{vaultStats.count > 0 ? ` (${formatBytes(vaultStats.totalBytes)})` : ''}
                  </button>
                  <button className="btn-secondary" style={{ height: 32, fontSize: 12 }} onClick={() => setConfirmAction('reset')}>
                    <RotateCcw size={13} /> Reset All Data
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Milestones & Badges */}
          <div className="card">
            <div className="card-title" style={{ marginBottom: 12 }}>
              <Award size={16} color="var(--warning)" /> Milestones &amp; Badges
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {achievements.map((a) => (
                <div
                  key={a.title}
                  style={{
                    padding: '9px 11px',
                    borderRadius: 10,
                    border: '1px solid',
                    borderColor: a.unlocked ? 'rgba(52, 211, 153, 0.45)' : 'var(--border-subtle)',
                    background: a.unlocked ? 'var(--success-soft)' : 'var(--bg-subtle)',
                    opacity: a.unlocked ? 1 : 0.58,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-bright)' }}>{a.title}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{a.desc}</div>
                  </div>
                  <span style={{ fontSize: 10.5, fontWeight: 800, color: a.unlocked ? 'var(--success)' : 'var(--text-faint)' }}>
                    {a.unlocked ? 'UNLOCKED' : 'LOCKED'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
