import React, { useState } from 'react';
import { timeAxis, TrendBar } from '../../lib/studyStats';
import { formatDurationHuman } from '../../utils/format';

interface BarChartProps {
  bars: TrendBar[];
  label: string;
  /** Text above the bars as long as no bar is chosen. */
  summary: React.ReactNode;
  /** A dashed line across all bars. */
  line?: { name: string; seconds: number };
}

const text = (seconds: number) => (seconds > 0 ? formatDurationHuman(seconds) : '0');

/** Study time as bars. Point at a bar, tap it or use the Tab key to read its value. */
export const BarChart: React.FC<BarChartProps> = ({ bars, label, summary, line }) => {
  const [chosen, setChosen] = useState<string | null>(null);
  const bar = bars.find((b) => b.key === chosen);
  const { max, ticks } = timeAxis(Math.max(...bars.map((b) => b.seconds), line?.seconds ?? 0, 600));
  const height = (seconds: number) => `${(seconds / max) * 100}%`;
  return (
    <div className="chart" role="group" aria-label={label} onPointerLeave={() => setChosen(null)}>
      <p className="readout" aria-live="polite">
        {bar ? (
          <>
            {bar.title}: <b>{text(bar.seconds)}</b>
          </>
        ) : (
          summary
        )}
      </p>
      <div className="chart-plot">
        {ticks.map((tick) => (
          <span key={tick} className="chart-tick num" style={{ bottom: height(tick) }}>
            {text(tick)}
          </span>
        ))}
        {line && line.seconds > 0 && (
          <span className="chart-line" style={{ bottom: height(line.seconds) }}>
            <span>
              {line.name} {text(line.seconds)}
            </span>
          </span>
        )}
        <div className={`chart-bars ${bars.length > 7 ? 'is-dense' : ''}`}>
          {bars.map((b) => (
            <button
              key={b.key}
              type="button"
              className={b.key === chosen ? 'is-chosen' : ''}
              aria-label={`${b.title}: ${text(b.seconds)}`}
              onPointerEnter={() => setChosen(b.key)}
              onFocus={() => setChosen(b.key)}
              onClick={() => setChosen(b.key)}
              onBlur={() => setChosen(null)}
            >
              <span className="chart-bar" style={{ height: b.seconds > 0 ? `max(3px, ${height(b.seconds)})` : 0 }} />
              <span className="chart-label">{b.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
