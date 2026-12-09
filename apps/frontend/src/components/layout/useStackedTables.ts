import { useEffect } from 'react';

const MAX_STACKED_COLUMNS = 7;

/**
 * Phones are too narrow for multi-column tables. This labels every cell with
 * its column header so the CSS in index.css can render each row as a card
 * below the `sm` breakpoint. Wide matrices (more than 7 columns, e.g. reports)
 * and tables without a header row keep horizontal scrolling instead.
 */
function labelTables(root: ParentNode) {
  root.querySelectorAll('table').forEach((table) => {
    const headers = Array.from(table.querySelectorAll('thead th'));
    if (
      headers.length === 0 ||
      headers.length > MAX_STACKED_COLUMNS ||
      table.hasAttribute('data-no-stack')
    ) {
      return;
    }
    table.classList.add('stack-mobile');
    const labels = headers.map((h) => (h.textContent ?? '').trim());
    table.querySelectorAll('tbody tr').forEach((row) => {
      Array.from(row.children).forEach((cell, i) => {
        const td = cell as HTMLElement;
        const label = labels[i];
        const empty = !td.textContent?.trim() && !td.querySelector('*');
        if (empty) {
          td.dataset.empty = 'true';
        } else if (
          label &&
          !td.hasAttribute('colspan') &&
          td.dataset.label !== label
        ) {
          td.dataset.label = label;
        }
      });
    });
  });
}

export function useStackedTables() {
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => labelTables(document));
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);
}
