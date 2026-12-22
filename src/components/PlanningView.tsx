import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Menu,
  PieChart,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { PlanStatus, Playlist, StudyPlanItem } from '../types/player';
import { generateId, toLocalDateKey } from '../utils/format';
import { ProSelect } from './ProSelect';

interface PlanningViewProps {
  playlists: Playlist[];
  studyPlan: StudyPlanItem[];
  onAddPlanItems: (items: StudyPlanItem[]) => void;
  onUpdateStatus: (id: string, status: PlanStatus) => void;
  onRescheduleMissedToToday?: () => void;
  onDeletePlanItem: (id: string) => void;
  onOpenVideo: (playlistId: string, videoId: string) => void;
  onGoHome: () => void;
  onOpenQuickMenu: () => void;
}

const STATUS_META: Record<PlanStatus, { label: string; color: string; hex: string; icon: React.ReactNode }> = {
  completed: { label: 'Completed', color: 'var(--success)', hex: '#22c55e', icon: <CheckCircle2 size={14} /> },
  in_progress: { label: 'In Progress', color: 'var(--accent)', hex: '#6366f1', icon: <Clock size={14} /> },
  scheduled: { label: 'Scheduled', color: 'var(--purple)', hex: '#a855f7', icon: <Circle size={14} /> },
  missed: { label: 'Missed', color: 'var(--danger)', hex: '#ef4444', icon: <XCircle size={14} /> },
};

export const PlanningView: React.FC<PlanningViewProps> = ({
  playlists,
  studyPlan,
  onAddPlanItems,
  onUpdateStatus,
  onRescheduleMissedToToday,
  onDeletePlanItem,
  onOpenVideo,
  onGoHome,
  onOpenQuickMenu,
}) => {
  const todayKey = toLocalDateKey();
  const [cursorDate, setCursorDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState(playlists[0]?.id ?? '');
  const activePl = playlists.find((p) => p.id === selectedPlaylistId) ?? playlists[0];
  const [selectedVideoIds, setSelectedVideoIds] = useState<string[]>(() =>
    activePl?.videos[0]?.id ? [activePl.videos[0].id] : []
  );
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!playlists.some((p) => p.id === selectedPlaylistId) && playlists[0]) {
      setSelectedPlaylistId(playlists[0].id);
      setSelectedVideoIds(playlists[0].videos[0]?.id ? [playlists[0].videos[0].id] : []);
    }
  }, [playlists, selectedPlaylistId]);

  const realStudyPlan = useMemo(() => {
    const playlistMap = new Map(playlists.map((p) => [p.id, p]));
    return studyPlan
      .map((item) => {
        const pl = playlistMap.get(item.playlistId);
        const vid = pl?.videos.find((v) => v.id === item.videoId);
        if (!pl || !vid) return null;
        let effectiveStatus: PlanStatus = item.status;
        if (vid.completed) {
          effectiveStatus = 'completed';
        } else if (item.status === 'scheduled' && item.date < todayKey) {
          effectiveStatus = 'missed';
        } else if (item.status === 'scheduled' && vid.lastPosition > 5 && item.date === todayKey) {
          effectiveStatus = 'in_progress';
        }
        return {
          ...item,
          playlistName: pl.name,
          videoTitle: vid.title,
          status: effectiveStatus,
        };
      })
      .filter((x): x is StudyPlanItem => x !== null);
  }, [studyPlan, playlists, todayKey]);

  const planKpis = useMemo(() => {
    const total = realStudyPlan.length;
    const completed = realStudyPlan.filter((i) => i.status === 'completed').length;
    const inProgress = realStudyPlan.filter((i) => i.status === 'in_progress').length;
    const missed = realStudyPlan.filter((i) => i.status === 'missed').length;
    const scheduled = realStudyPlan.filter((i) => i.status === 'scheduled').length;
    const upcoming = realStudyPlan.filter((i) => i.date >= todayKey && i.status !== 'completed' && i.status !== 'missed').length;
    const resolved = completed + missed;
    const successRate =
      resolved > 0 ? Math.round((completed / resolved) * 100) : total > 0 ? Math.round((completed / total) * 100) : 0;
    const missedRate = total > 0 ? Math.round((missed / total) * 100) : 0;
    return { total, completed, inProgress, scheduled, missed, upcoming, successRate, missedRate };
  }, [realStudyPlan, todayKey]);

  // SVG Donut Breakdown for Plan Execution
  const donutR = 54;
  const donutC = 2 * Math.PI * donutR;
  const donutSegments = useMemo(() => {
    const total = Math.max(1, planKpis.total);
    const items: { key: PlanStatus; label: string; count: number; color: string }[] = [
      { key: 'completed', label: 'Completed', count: planKpis.completed, color: '#22c55e' },
      { key: 'in_progress', label: 'In Progress', count: planKpis.inProgress, color: '#6366f1' },
      { key: 'scheduled', label: 'Scheduled', count: planKpis.scheduled, color: '#a855f7' },
      { key: 'missed', label: 'Missed', count: planKpis.missed, color: '#ef4444' },
    ];
    let offset = 0;
    return items.map((it) => {
      const frac = planKpis.total > 0 ? it.count / total : 0;
      const seg = { ...it, frac, startFrac: offset };
      offset += frac;
      return seg;
    });
  }, [planKpis]);

  // Weekly Planned vs Completed Breakdown for Displayed Month
  const weeklyLoad = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const weeks = [
      { label: 'Wk 1', done: 0, planned: 0, missed: 0 },
      { label: 'Wk 2', done: 0, planned: 0, missed: 0 },
      { label: 'Wk 3', done: 0, planned: 0, missed: 0 },
      { label: 'Wk 4', done: 0, planned: 0, missed: 0 },
      { label: 'Wk 5', done: 0, planned: 0, missed: 0 },
    ];
    const ym = `${year}-${String(month + 1).padStart(2, '0')}`;
    realStudyPlan.forEach((it) => {
      if (!it.date.startsWith(ym)) return;
      const day = parseInt(it.date.slice(8, 10), 10);
      if (Number.isNaN(day) || day < 1 || day > daysInMonth) return;
      const wIdx = Math.min(4, Math.floor((day - 1) / 7));
      if (it.status === 'completed') weeks[wIdx].done += 1;
      else if (it.status === 'missed') weeks[wIdx].missed += 1;
      else weeks[wIdx].planned += 1;
    });
    const maxW = Math.max(2, ...weeks.map((w) => w.done + w.planned + w.missed));
    return { weeks, maxW };
  }, [cursorDate, realStudyPlan]);

  const calendarDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: { key: string; day: number | null }[] = [];
    for (let i = 0; i < firstDay; i++) cells.push({ key: `pad-${i}`, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const key = toLocalDateKey(new Date(year, month, d));
      cells.push({ key, day: d });
    }
    return cells;
  }, [cursorDate]);

  const itemsByDate = useMemo(() => {
    const map: Record<string, StudyPlanItem[]> = {};
    realStudyPlan.forEach((item) => {
      if (!map[item.date]) map[item.date] = [];
      map[item.date].push(item);
    });
    return map;
  }, [realStudyPlan]);

  const selectedItems = itemsByDate[selectedDate] ?? [];

  const handleSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const pl = playlists.find((p) => p.id === selectedPlaylistId) ?? playlists[0];
    if (!pl || selectedVideoIds.length === 0) return;

    const alreadyScheduled = new Set(
      realStudyPlan.filter((p) => p.date === selectedDate).map((p) => `${p.playlistId}::${p.videoId}`)
    );

    const newItems: StudyPlanItem[] = selectedVideoIds
      .map((vidId) => pl.videos.find((v) => v.id === vidId))
      .filter((v): v is NonNullable<typeof v> => Boolean(v))
      .filter((v) => !alreadyScheduled.has(`${pl.id}::${v.id}`))
      .map((vid) => ({
        id: generateId('plan'),
        date: selectedDate,
        playlistId: pl.id,
        videoId: vid.id,
        videoTitle: vid.title,
        playlistName: pl.name,
        status: vid.completed ? 'completed' : 'scheduled',
        note: note.trim() || undefined,
      }));

    if (newItems.length > 0) {
      onAddPlanItems(newItems);
      setNote('');
    }
  };

  const toggleVideoPick = (vidId: string) => {
    setSelectedVideoIds((prev) =>
      prev.includes(vidId) ? prev.filter((id) => id !== vidId) : [...prev, vidId]
    );
  };

  return (
    <div className="sp-subpage">
      <header className="sp-subpage-banner">
        <div className="sp-subpage-banner-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <button className="sp-btn-white tactile-press" onClick={onGoHome}>
              <ArrowLeft size={15} /> HOME
            </button>
            <div>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, color: '#ffffff' }}>VIDEO PLANNING</h1>
              <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.88)', marginTop: 2 }}>
                Plan study blocks, monitor execution charts, and stay ahead of every exam goal.
              </div>
            </div>
          </div>
          <button className="sp-btn-square-white tactile-press" onClick={onOpenQuickMenu} title="Open Quick Menu" aria-label="Open menu">
            <Menu size={17} />
          </button>
        </div>
      </header>

      <div className="page-container">
        {/* 1. PRO KPI ROW */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14, marginBottom: 18 }}>
          <div className="sp-kpi-card pastel-mint">
            <div className="sp-kpi-label">SUCCESS RATE</div>
            <div className="sp-kpi-val">{planKpis.successRate}%</div>
          </div>
          <div className="sp-kpi-card pastel-blush">
            <div className="sp-kpi-label">MISSED RATE</div>
            <div className="sp-kpi-val">{planKpis.missedRate}%</div>
          </div>
          <div className="sp-kpi-card pastel-yellow">
            <div className="sp-kpi-label">UPCOMING TASKS</div>
            <div className="sp-kpi-val">{planKpis.upcoming}</div>
          </div>
          <div className="sp-kpi-card pastel-lavender">
            <div className="sp-kpi-label">COMPLETED</div>
            <div className="sp-kpi-val">
              {planKpis.completed} <span style={{ fontSize: 14, opacity: 0.7 }}>/ {planKpis.total}</span>
            </div>
          </div>
        </div>

        {/* 2. PRO PLANNING VISUALS: EXECUTION DONUT + WEEKLY LOAD CHART */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, marginBottom: 18 }}>
          {/* Schedule Execution Donut */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div className="card-title" style={{ margin: 0 }}>
                <PieChart size={16} color="var(--accent)" /> Plan Execution Breakdown
              </div>
              {planKpis.missed > 0 && onRescheduleMissedToToday && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ height: 28, fontSize: 11, color: 'var(--accent)' }}
                  onClick={onRescheduleMissedToToday}
                  title="Move all missed lessons to today"
                >
                  <RefreshCw size={12} /> Move Missed → Today
                </button>
              )}
            </div>
            <div className="pro-donut-layout">
              <div className="pro-donut-ring-wrap" style={{ width: 138, height: 138 }}>
                <svg width="138" height="138" viewBox="0 0 138 138" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="69" cy="69" r={donutR} fill="none" stroke="var(--bg-subtle)" strokeWidth="16" />
                  {donutSegments
                    .filter((s) => s.frac > 0)
                    .map((seg) => (
                      <circle
                        key={seg.key}
                        cx="69"
                        cy="69"
                        r={donutR}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="16"
                        strokeDasharray={`${Math.max(2, seg.frac * donutC - 2)} ${donutC}`}
                        strokeDashoffset={-seg.startFrac * donutC}
                      />
                    ))}
                </svg>
                <div className="pro-donut-center">
                  <span className="pro-donut-center-val" style={{ fontSize: 20 }}>{planKpis.successRate}%</span>
                  <span className="pro-donut-center-sub">EXECUTION</span>
                </div>
              </div>
              <div className="pro-donut-legend">
                {donutSegments.map((seg) => (
                  <div key={seg.key} className="pro-donut-row">
                    <span className="pro-donut-swatch" style={{ background: seg.color }} />
                    <span className="pro-donut-name" style={{ flex: 1 }}>{seg.label}</span>
                    <span className="pro-donut-share">{seg.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Monthly Weekly Velocity Stacked Bar Chart */}
          <div className="card">
            <div className="card-title" style={{ marginBottom: 12 }}>
              <BarChart3 size={16} color="var(--teal)" /> Monthly Schedule Load ({cursorDate.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })})
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, height: 132, alignItems: 'end', paddingTop: 10 }}>
              {weeklyLoad.weeks.map((wk) => {
                const tot = wk.done + wk.planned + wk.missed;
                const hDone = Math.round((wk.done / weeklyLoad.maxW) * 96);
                const hPlan = Math.round((wk.planned / weeklyLoad.maxW) * 96);
                const hMiss = Math.round((wk.missed / weeklyLoad.maxW) * 96);
                return (
                  <div key={wk.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                    <span style={{ fontSize: 10.5, fontFamily: 'monospace', fontWeight: 700, color: 'var(--text-muted)' }}>
                      {tot > 0 ? tot : ''}
                    </span>
                    <div
                      style={{
                        width: '100%',
                        maxWidth: 38,
                        height: Math.max(8, hDone + hPlan + hMiss),
                        borderRadius: '7px 7px 3px 3px',
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column-reverse',
                        background: 'var(--bg-subtle)',
                      }}
                      title={`${wk.label}: ${wk.done} done, ${wk.planned} scheduled, ${wk.missed} missed`}
                    >
                      {wk.done > 0 && <div style={{ height: hDone, background: '#22c55e' }} />}
                      {wk.planned > 0 && <div style={{ height: hPlan, background: '#6366f1' }} />}
                      {wk.missed > 0 && <div style={{ height: hMiss, background: '#ef4444' }} />}
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>{wk.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. INTERACTIVE CALENDAR + AGENDA & BULK SCHEDULER */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(300px, 0.9fr)', gap: 18, alignItems: 'start' }}>
          {/* Calendar Card */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <button
                className="icon-btn"
                onClick={() => setCursorDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
              >
                <ChevronLeft size={16} />
              </button>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-bright)' }}>
                {cursorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </div>
              <button
                className="icon-btn"
                onClick={() => setCursorDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, marginBottom: 8 }}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} style={{ textAlign: 'center', fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', paddingBottom: 4 }}>
                  {d}
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
              {calendarDays.map((cell) => {
                if (!cell.day) return <div key={cell.key} />;
                const items = itemsByDate[cell.key] ?? [];
                const isSelected = cell.key === selectedDate;
                const isToday = cell.key === todayKey;
                const doneCount = items.filter((i) => i.status === 'completed').length;

                return (
                  <button
                    key={cell.key}
                    onClick={() => setSelectedDate(cell.key)}
                    className="pro-cal-cell"
                    style={{
                      minHeight: 78,
                      padding: 8,
                      borderRadius: 10,
                      border: '1.5px solid',
                      borderColor: isSelected ? 'var(--accent)' : isToday ? 'var(--teal)' : 'var(--border-subtle)',
                      background: isSelected ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                      <span
                        style={{
                          fontSize: 12.5,
                          fontWeight: isToday || isSelected ? 800 : 600,
                          color: isToday ? 'var(--teal)' : 'var(--text-bright)',
                        }}
                      >
                        {cell.day}
                      </span>
                      {items.length > 0 && (
                        <span style={{ fontSize: 9.5, fontWeight: 800, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          {doneCount}/{items.length}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {items.map((it) => (
                        <span
                          key={it.id}
                          title={`${it.videoTitle} (${STATUS_META[it.status].label})`}
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 99,
                            background: STATUS_META[it.status].hex,
                          }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Day Agenda + Bulk Schedule Form */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card">
              <div className="card-title" style={{ marginBottom: 12 }}>
                <CalendarIcon size={16} color="var(--accent)" /> Agenda · {selectedDate}
              </div>

              {selectedItems.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '14px 0' }}>
                  No lessons scheduled for this date. Add one below!
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedItems.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        padding: 11,
                        borderRadius: 10,
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-bright)' }}>{item.videoTitle}</span>
                        <button
                          onClick={() => onDeletePlanItem(item.id)}
                          style={{ background: 'none', border: 'none', color: 'var(--text-faint)', cursor: 'pointer' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{item.playlistName}</div>
                      {item.note && <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>{item.note}</div>}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                        <button
                          type="button"
                          onClick={() => {
                            const cycle: PlanStatus[] = ['scheduled', 'in_progress', 'completed', 'missed'];
                            const next = cycle[(cycle.indexOf(item.status) + 1) % cycle.length];
                            onUpdateStatus(item.id, next);
                          }}
                          title="Click to cycle status"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            background: 'var(--bg-canvas)',
                            border: '1px solid var(--border-strong)',
                            borderRadius: 7,
                            padding: '4px 9px',
                            fontSize: 11.5,
                            color: STATUS_META[item.status].color,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {STATUS_META[item.status].icon}
                          <span>{STATUS_META[item.status].label}</span>
                        </button>
                        <button
                          className="btn-primary"
                          style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                          onClick={() => onOpenVideo(item.playlistId, item.videoId)}
                        >
                          <Play size={12} /> Watch
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form className="card" onSubmit={handleSchedule} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="card-title" style={{ margin: 0 }}>
                <Plus size={16} color="var(--teal)" /> Bulk Schedule on {selectedDate}
              </div>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-bright)', textTransform: 'uppercase' }}>
                Select Playlist
              </span>
              <ProSelect
                value={selectedPlaylistId}
                onChange={(nextId) => {
                  setSelectedPlaylistId(nextId);
                  const nextPl = playlists.find((p) => p.id === nextId);
                  setSelectedVideoIds(nextPl?.videos[0]?.id ? [nextPl.videos[0].id] : []);
                }}
                ariaLabel="Select Playlist to Schedule"
                placeholder="No playlists yet"
                disabled={playlists.length === 0}
                options={playlists.map((pl) => ({
                  value: pl.id,
                  label: pl.name,
                  badge: `${pl.videos.length}`,
                }))}
              />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-bright)', textTransform: 'uppercase' }}>
                  Select Lessons ({selectedVideoIds.length})
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setSelectedVideoIds((activePl?.videos ?? []).map((v) => v.id))}
                    style={{ background: 'none', border: 'none', fontSize: 11.5, fontWeight: 800, color: 'var(--accent)', textDecoration: 'underline', cursor: 'pointer' }}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedVideoIds([])}
                    style={{ background: 'none', border: 'none', fontSize: 11.5, fontWeight: 800, color: 'var(--text-muted)', textDecoration: 'underline', cursor: 'pointer' }}
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div
                style={{
                  maxHeight: 155,
                  overflowY: 'auto',
                  border: '1.5px solid var(--border-subtle)',
                  borderRadius: 10,
                  background: 'var(--bg-subtle)',
                  padding: 6,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                {(activePl?.videos ?? []).map((v) => {
                  const checked = selectedVideoIds.includes(v.id);
                  return (
                    <label
                      key={v.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: checked ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: 12,
                        fontWeight: checked ? 700 : 500,
                        color: 'var(--text-bright)',
                        cursor: 'pointer',
                      }}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggleVideoPick(v.id)} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.title}</span>
                    </label>
                  );
                })}
              </div>

              <input
                className="input-field"
                placeholder="Study note or goal (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <button type="submit" className="btn-primary" style={{ height: 36 }} disabled={selectedVideoIds.length === 0}>
                <Plus size={14} /> Schedule ({selectedVideoIds.length}) Lesson{selectedVideoIds.length === 1 ? '' : 's'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
