'use client';

import { useRef, useState } from 'react';
import type { ContributionDay } from 'app/lib/github-contributions';

const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

export function GitHubCalendar({ days }: { days: ContributionDay[] }) {
  const [period, setPeriod] = useState<6 | 12>(6);
  const [active, setActive] = useState<string | null>(null);
  const [focused, setFocused] = useState(days[days.length - 1].date);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const end = new Date(`${days[days.length - 1].date}T00:00:00Z`);
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - 6);
  const visible = period === 6 ? days.filter(day => day.date > start.toISOString().slice(0, 10)) : days;
  const offset = new Date(`${visible[0].date}T00:00:00Z`).getUTCDay();
  const columns = Math.ceil((offset + visible.length) / 7);
  const total = visible.reduce((sum, day) => sum + day.count, 0);
  const selected = visible.find(day => day.date === active);
  const tabStop = visible.some(day => day.date === focused) ? focused : visible[visible.length - 1].date;

  return (
    <>
      <div className="github-calendar-toolbar">
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          <strong className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">{total.toLocaleString('en-GB')}</strong>
          {' '}contributions
        </p>
        <div className="github-period" role="group" aria-label="Contribution period">
          {([6, 12] as const).map(value => (
            <button key={value} type="button" aria-pressed={period === value} onClick={() => { setPeriod(value); setActive(null); }}>
              {value === 6 ? '6 months' : 'Year'}
            </button>
          ))}
        </div>
      </div>
      <div className="github-calendar-scroll" role="region" aria-label="Daily contributions. Use arrow keys to explore days." onMouseLeave={() => setActive(null)}>
        <div className="github-calendar-grid" style={{ gridTemplateColumns: `28px repeat(${columns}, minmax(14px, 1fr))` }}>
          {['Mon', 'Wed', 'Fri'].map((label, index) => <span key={label} className="github-weekday" style={{ gridRow: 3 + index * 2 }}>{label}</span>)}
          {visible.map((day, index) => {
            const date = new Date(`${day.date}T00:00:00Z`);
            const column = Math.floor((offset + index) / 7);
            const row = date.getUTCDay();
            const label = `${day.count} ${day.count === 1 ? 'contribution' : 'contributions'} on ${dateFormat.format(date)}`;
            return (
              <div key={day.date} className="github-day-wrapper" style={{ gridColumn: column + 2, gridRow: row + 2 }}>
                {(index === 0 || (date.getUTCDate() <= 7 && row === 0)) && column < columns - 1 ? (
                  <span className="github-month" style={{ top: `calc(-${row + 1} * 20px)` }}>{monthFormat.format(date)}</span>
                ) : null}
                <button
                  ref={node => { if (node) buttons.current.set(day.date, node); else buttons.current.delete(day.date); }}
                  type="button" className={`github-day github-level-${day.level}`}
                  aria-label={label} aria-describedby={active === day.date ? 'github-day-detail' : undefined}
                  tabIndex={day.date === tabStop ? 0 : -1}
                  data-active={active === day.date || undefined}
                  onMouseEnter={() => setActive(day.date)}
                  onFocus={() => { setFocused(day.date); setActive(day.date); }}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive(day.date)}
                  onKeyDown={event => {
                    if (event.key === 'Escape') { setActive(null); return; }
                    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[event.key];
                    if (step === undefined) return;
                    event.preventDefault();
                    const next = visible[Math.max(0, Math.min(visible.length - 1, index + step))];
                    buttons.current.get(next.date)?.focus();
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="github-calendar-footer">
        <p id="github-day-detail" role="status" className="github-day-detail">
          {selected ? <><strong>{selected.count} {selected.count === 1 ? 'contribution' : 'contributions'}</strong><span> on {dateFormat.format(new Date(`${selected.date}T00:00:00Z`))}</span></> : 'Hover or select a day'}
        </p>
        <div className="github-legend" aria-label="Colour intensity: less to more activity">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map(level => <span key={level} className={`github-legend-cell github-level-${level}`} />)}
          <span>More</span>
        </div>
      </div>
    </>
  );
}
