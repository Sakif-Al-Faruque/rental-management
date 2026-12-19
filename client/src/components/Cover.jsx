import { useEffect, useRef } from 'react';
import useNow, { greeting, longDate } from '../useNow.js';

const SLIDE_MS = 350;

// Colours of the scene (see .cover[data-phase] in styles.css)
function phaseOf(hour) {
  if (hour >= 5 && hour < 7) return 'dawn';
  if (hour >= 7 && hour < 17) return 'day';
  if (hour >= 17 && hour < 19) return 'dusk';
  return 'night';
}

// Sun from 6:00 to 18:00, moon from 18:00 to 6:00. Each rises on the left, is highest halfway and sets on the right.
function skyPosition(now) {
  const hour = now.getHours() + now.getMinutes() / 60;
  const isDay = hour >= 6 && hour < 18;
  const passed = (isDay ? hour - 6 : (hour + 6) % 24) / 12; // 0 = rising, 1 = setting
  return { isDay, left: 12 + 76 * passed, top: 8 + 14 * (1 - 4 * passed * (1 - passed)) };
}

function Sun() {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Sun">
      <circle cx="50" cy="50" r="46" fill="#ffd43b" opacity="0.22" />
      <g stroke="#ffd43b" strokeWidth="5" strokeLinecap="round">
        {Array.from({ length: 12 }, (_, i) => (
          <line key={i} x1="50" y1="14" x2="50" y2="6" transform={`rotate(${i * 30} 50 50)`} />
        ))}
      </g>
      <circle cx="50" cy="50" r="27" fill="#ffd43b" />
      <circle cx="50" cy="50" r="21" fill="#ffe066" />
    </svg>
  );
}

function Moon() {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Moon">
      <circle cx="50" cy="50" r="46" fill="#f1f3ff" opacity="0.12" />
      <path d="M62 18 A34 34 0 1 0 82 66 A28 28 0 0 1 62 18 Z" fill="#f4f1d8" />
      <circle cx="40" cy="48" r="4.5" fill="#d9d5b3" />
      <circle cx="50" cy="68" r="5.5" fill="#d9d5b3" />
      <circle cx="33" cy="64" r="3" fill="#d9d5b3" />
    </svg>
  );
}

// [left %, top %, size px], fixed so the stars don't jump around
const STARS = [
  [5, 9, 2], [11, 26, 3], [17, 14, 2], [22, 38, 2], [27, 6, 3], [33, 21, 2], [38, 11, 2], [44, 4, 3], [49, 24, 2], [55, 13, 2],
  [60, 5, 2], [65, 29, 3], [70, 16, 2], [75, 8, 2], [80, 34, 2], [84, 19, 3], [89, 6, 2], [93, 27, 2], [96, 13, 2], [8, 44, 2],
];

function Cloud({ className }) {
  return (
    <svg className={`cloud ${className}`} viewBox="0 0 200 80" aria-hidden="true">
      <path d="M30 70 a24 24 0 0 1 4 -47 a36 36 0 0 1 66 -6 a28 28 0 0 1 46 14 a20 20 0 0 1 14 39 Z" />
    </svg>
  );
}

// Rows of windows; about a third stay dark at night
function Windows({ x, y, cols, rows }) {
  return Array.from({ length: cols * rows }, (_, i) => (
    <rect
      key={i}
      className={(i * 7 + cols) % 3 === 0 ? 'window off' : 'window'}
      x={x + (i % cols) * 26}
      y={y + Math.floor(i / cols) * 32}
      width="14"
      height="18"
      rx="2"
    />
  ));
}

const Tree = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect className="trunk" x="-4" y="-26" width="8" height="28" />
    <circle className="leaves" cx="0" cy="-46" r="26" />
    <circle className="leaves" cx="-17" cy="-32" r="17" />
    <circle className="leaves" cx="17" cy="-32" r="17" />
  </g>
);

// Hills with apartments, shops and a house. The middle stays visible on narrow screens.
function Landscape() {
  return (
    <svg className="landscape" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <path className="hill-far" d="M0 190 Q180 70 380 160 T760 120 T1120 150 T1440 90 V420 H0 Z" />
      <path className="hill-mid" d="M0 260 Q240 160 520 235 T1000 210 T1440 220 V420 H0 Z" />

      <rect className="wall-a" x="500" y="110" width="126" height="230" rx="4" />
      <Windows x={519} y={130} cols={4} rows={5} />
      <rect className="wall-b" x="642" y="160" width="100" height="180" rx="4" />
      <Windows x={659} y={180} cols={3} rows={4} />

      {/* Shop with an awning */}
      <rect className="wall-c" x="760" y="252" width="132" height="88" rx="3" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={i} className={i % 2 ? 'awning light' : 'awning'} d={`M${754 + i * 24} 246 h24 v18 a12 10 0 0 1 -24 0 Z`} />
      ))}
      <rect className="window" x="774" y="288" width="58" height="34" rx="2" />
      <rect className="door" x="846" y="286" width="28" height="54" rx="2" />

      {/* House */}
      <path className="roof" d="M908 262 L968 212 L1028 262 Z" />
      <rect className="wall-b" x="920" y="262" width="96" height="78" />
      <rect className="window" x="934" y="280" width="20" height="20" rx="2" />
      <rect className="door" x="974" y="292" width="24" height="48" rx="2" />

      <rect className="wall-c" x="200" y="200" width="100" height="150" rx="4" />
      <Windows x={217} y={218} cols={3} rows={3} />
      <rect className="wall-a" x="1180" y="180" width="100" height="170" rx="4" />
      <Windows x={1197} y={198} cols={3} rows={3} />

      <Tree x={455} y={345} s={1.1} />
      <Tree x={1070} y={345} s={1.2} />
      <Tree x={350} y={352} s={0.9} />
      <Tree x={1330} y={350} s={1.2} />
      <Tree x={120} y={352} s={1.2} />
      <path className="ground" d="M0 340 Q360 318 720 336 T1440 332 V420 H0 Z" />
    </svg>
  );
}

/**
 * A full-screen scene over the dashboard, like a phone's lock screen.
 * Drag it up to open; clicking the handle, scrolling down or the keyboard work too.
 */
export default function Cover({ user, onOpen }) {
  const now = useNow();
  const ref = useRef(null);
  const drag = useRef(null); // { y, time, moved }
  const closing = useRef(false);
  const { isDay, left, top } = skyPosition(now);
  const phase = phaseOf(now.getHours());

  useEffect(() => {
    window.scrollTo(0, 0);
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  // Moved directly instead of through state, so dragging stays smooth
  const move = (y, animate) => {
    ref.current.style.transition = animate ? `transform ${SLIDE_MS}ms ease` : 'none';
    ref.current.style.transform = `translateY(${y})`;
  };

  function open() {
    if (closing.current) return;
    closing.current = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return onOpen();
    move('-100%', true);
    setTimeout(onOpen, SLIDE_MS);
  }

  function onPointerDown(e) {
    if (e.button !== 0 || closing.current) return;
    drag.current = { y: e.clientY, time: e.timeStamp, moved: false };
  }

  function onPointerMove(e) {
    const d = drag.current;
    if (!d || closing.current) return;
    const up = Math.min(0, e.clientY - d.y);
    if (!d.moved && up > -6) return; // still a click
    if (!d.moved) {
      d.moved = true;
      ref.current.setPointerCapture(e.pointerId); // keep following outside the window
    }
    move(`${up}px`, false);
  }

  function onPointerUp(e) {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved || closing.current) return;
    const up = d.y - e.clientY;
    const flick = up > 40 && up / (e.timeStamp - d.time) > 0.6; // px per ms
    if (up > window.innerHeight * 0.2 || flick) open();
    else move('0', true);
  }

  function onPointerCancel() {
    if (drag.current?.moved && !closing.current) move('0', true);
    drag.current = null;
  }

  return (
    <div
      ref={ref}
      className="cover"
      data-phase={phase}
      role="dialog"
      aria-label="Cover"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onWheel={(e) => e.deltaY > 0 && open()}
      onKeyDown={(e) => ['ArrowUp', 'Escape'].includes(e.key) && open()}
    >
      {phase === 'night' ? (
        STARS.map(([x, y, size]) => (
          <span key={x} className="star" style={{ left: `${x}%`, top: `${y}%`, width: size, height: size }} />
        ))
      ) : (
        <>
          <Cloud className="one" />
          <Cloud className="two" />
        </>
      )}
      <div className="sky-body" style={{ left: `${left}%`, top: `${top}%` }}>
        {isDay ? <Sun /> : <Moon />}
      </div>

      <div className="cover-text">
        <time className="cover-time">{now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
        <p>{longDate(now)}</p>
        <p className="cover-greeting">
          {greeting(now)}, {user.username}
        </p>
      </div>

      <Landscape />
      <button className="cover-handle" onClick={open} autoFocus>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 15 L12 8 L19 15" />
        </svg>
        Drag up to open the dashboard
      </button>
    </div>
  );
}
