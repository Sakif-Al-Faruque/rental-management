import { currentMonth, monthLabel, shiftMonth } from '../utils.js';

// Month navigator. Pass yearMode/setYearMode to also offer a whole-year view.
// Children are shown beside the month picker.
export default function PeriodBar({ value, onChange, yearMode = false, setYearMode, children }) {
  const step = yearMode ? 12 : 1;
  const isCurrent = yearMode ? value.slice(0, 4) === currentMonth().slice(0, 4) : value === currentMonth();

  return (
    <div className="month-bar">
      {setYearMode && (
        <div className="segmented">
          <button className={!yearMode ? 'active' : ''} onClick={() => setYearMode(false)}>
            Month
          </button>
          <button className={yearMode ? 'active' : ''} onClick={() => setYearMode(true)}>
            Year
          </button>
        </div>
      )}
      <button className="icon-btn" onClick={() => onChange(shiftMonth(value, -step))} aria-label="Previous">
        ‹
      </button>
      <h2>{yearMode ? value.slice(0, 4) : monthLabel(value)}</h2>
      <button className="icon-btn" onClick={() => onChange(shiftMonth(value, step))} aria-label="Next">
        ›
      </button>
      {!yearMode && <input type="month" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />}
      {children}
      {!isCurrent && (
        <button className="link" onClick={() => onChange(currentMonth())}>
          Today
        </button>
      )}
    </div>
  );
}
