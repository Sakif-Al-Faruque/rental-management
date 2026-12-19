import { useEffect, useState } from 'react';

// The current time, updated every second
export default function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function greeting(now) {
  const h = now.getHours();
  if (h < 5 || h >= 21) return 'Good night';
  if (h < 12) return 'Good morning';
  return h < 17 ? 'Good afternoon' : 'Good evening';
}

export const longDate = (now) =>
  now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
