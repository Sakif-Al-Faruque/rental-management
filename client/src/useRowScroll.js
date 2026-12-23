import { useLayoutEffect, useRef } from 'react';

/**
 * A table that shows at most `max` rows at a time; the rest scroll inside its box, with the headings and the
 * total row staying in view (see .row-scroll in styles.css). Put the returned ref on the box around the table,
 * or on a list (ul), whose items count as the rows.
 */
export function useRowScroll(max) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const list = el.tagName === 'UL';
      const rows = [...el.querySelectorAll(list ? ':scope > li' : ':scope > table > tbody > tr')];
      if (rows.length <= max) {
        el.style.maxHeight = '';
        return;
      }
      const part = (selector) => (list ? 0 : el.querySelector(`:scope > table > ${selector}`)?.offsetHeight ?? 0);
      // A list's items have gaps between them: measure from the top of the first to the bottom of the last shown
      const shown = list ? rows[max - 1].getBoundingClientRect().bottom - rows[0].getBoundingClientRect().top : rows.slice(0, max).reduce((s, r) => s + r.offsetHeight, 0);
      el.style.maxHeight = `${part('thead') + part('tfoot') + shown + 2}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }); // after every render, as the rows change with the filters
  return box;
}
