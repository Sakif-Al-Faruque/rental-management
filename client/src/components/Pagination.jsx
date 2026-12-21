// Previous/next buttons under a table. page counts from 0. Shows nothing when everything fits on one page.
export default function Pagination({ page, pageSize, total, onChange }) {
  const pages = Math.ceil(total / pageSize);
  if (pages < 2) return null;
  return (
    <nav className="pagination" aria-label="Pages">
      <span className="muted small" role="status">
        {page * pageSize + 1}–{Math.min(total, (page + 1) * pageSize)} of {total}
      </span>
      <button className="btn btn-small" disabled={page === 0} onClick={() => onChange(page - 1)}>
        ‹ Previous
      </button>
      <span className="small nowrap">
        Page {page + 1} of {pages}
      </span>
      <button className="btn btn-small" disabled={page === pages - 1} onClick={() => onChange(page + 1)}>
        Next ›
      </button>
    </nav>
  );
}
