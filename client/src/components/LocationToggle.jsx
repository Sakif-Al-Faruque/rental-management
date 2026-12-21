import { LOCATIONS } from '../utils.js';

// value: a location, or '' for every location. Clicking the selected one turns the filter off.
export default function LocationToggle({ value, onChange }) {
  return (
    <div className="segmented" role="group" aria-label="Location">
      {LOCATIONS.map(([id, label]) => (
        <button
          key={id}
          className={value === id ? 'active' : ''}
          aria-pressed={value === id}
          title={value === id ? 'Click again to show every location' : `Show only ${label}`}
          onClick={() => onChange(value === id ? '' : id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
