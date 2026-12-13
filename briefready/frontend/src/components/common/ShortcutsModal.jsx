import { X } from 'lucide-react';

/**
 * Glass modal listing keyboard shortcuts across Home, Workspace, and History.
 * Props: open (boolean), onClose (() => void).
 */
export function ShortcutsModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-light-on-background/40 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
    >
      <div
        className="w-full max-w-[460px] bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-2xl border border-light-outline dark:border-dark-outline shadow-2xl rounded-xl p-6 fade-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4 pb-2 border-b border-light-outline dark:border-dark-outline">
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            aria-label="Close keyboard shortcuts"
            onClick={onClose}
            className="liquid-glass w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface dark:text-dark-on-surface cursor-pointer hover:scale-105 active:scale-95 transition-transform"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <ul className="flex flex-col gap-3 text-body-md text-light-on-surface dark:text-dark-on-surface">
          <li className="flex justify-between items-center gap-3">
            <span>Analyze message</span>
            <kbd className="font-mono text-mono-sm px-3 py-1 rounded-sm bg-light-surface-muted dark:bg-dark-surface-muted border border-light-outline dark:border-dark-outline shrink-0">
              Cmd/Ctrl + Enter
            </kbd>
          </li>
          <li className="flex justify-between items-center gap-3">
            <span>Next / previous audit item</span>
            <kbd className="font-mono text-mono-sm px-3 py-1 rounded-sm bg-light-surface-muted dark:bg-dark-surface-muted border border-light-outline dark:border-dark-outline shrink-0">
              J / K
            </kbd>
          </li>
          <li className="flex justify-between items-center gap-3">
            <span>Go to New / Workspace / Insights / History</span>
            <kbd className="font-mono text-mono-sm px-3 py-1 rounded-sm bg-light-surface-muted dark:bg-dark-surface-muted border border-light-outline dark:border-dark-outline shrink-0">
              G then N / W / I / H
            </kbd>
          </li>
          <li className="flex justify-between items-center gap-3">
            <span>Clear selection / close dialog</span>
            <kbd className="font-mono text-mono-sm px-3 py-1 rounded-sm bg-light-surface-muted dark:bg-dark-surface-muted border border-light-outline dark:border-dark-outline shrink-0">
              Esc
            </kbd>
          </li>
        </ul>
      </div>
    </div>
  );
}
