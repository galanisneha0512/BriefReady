/**
 * Spinner and WorkspaceSkeleton loading indicators.
 * Props (Spinner): size ('sm'|'md'|'lg'), label (string).
 */
export function Spinner({ size = 'md', label = 'Loading...' }) {
  const dims = {
    sm: 'w-4 h-4',
    md: 'w-6 h-6',
    lg: 'w-8 h-8',
  };

  return (
    <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
      <svg
        className={`${dims[size] || dims.md} text-light-primary dark:text-dark-primary animate-spin`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      </svg>
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}

/**
 * Split-pane shimmer skeleton matching the two-sided Workspace layout.
 */
export function WorkspaceSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-pulse">
      <div className="lg:col-span-5 bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline rounded-lg p-6 flex flex-col gap-3">
        <div className="skeleton-shimmer h-4 w-1/3 rounded-full" />
        <div className="skeleton-shimmer h-3 w-full rounded-full" />
        <div className="skeleton-shimmer h-3 w-11/12 rounded-full" />
        <div className="skeleton-shimmer h-3 w-4/5 rounded-full" />
        <div className="skeleton-shimmer h-3 w-2/3 rounded-full" />
      </div>
      <div className="lg:col-span-7 flex flex-col gap-3">
        <div className="liquid-glass rounded-xl p-4 flex flex-col gap-2">
          <div className="skeleton-shimmer h-5 w-44 rounded-full" />
          <div className="skeleton-shimmer h-3 w-full rounded-full" />
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 flex flex-col gap-2">
          <div className="skeleton-shimmer h-5 w-1/3 rounded-full" />
          <div className="skeleton-shimmer h-12 w-full rounded-md" />
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 flex flex-col gap-2">
          <div className="skeleton-shimmer h-5 w-1/4 rounded-full" />
          <div className="skeleton-shimmer h-12 w-full rounded-md" />
        </div>
      </div>
    </div>
  );
}
