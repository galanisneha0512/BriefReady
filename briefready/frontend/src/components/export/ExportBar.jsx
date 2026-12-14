import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  Download,
  Lock,
  Printer,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { buildBriefMarkdown, downloadBriefMarkdown } from '../../utils/exportBrief';
import {
  buildClientFollowUpMessage,
  buildMailtoUrl,
  buildWhatsAppUrl,
  copyToClipboard,
} from '../../utils/shareLinks';

/**
 * Responsive Workspace Action Toolbar:
 * Compact single capsule (`Export ▾`, `Share ▾`, `Revisions`) paired with
 * the primary `Freeze Requirements` / `Frozen` action pill.
 */
export function ExportBar({
  brief,
  isFrozen = false,
  showFreezeButton = true,
  onOpenFreezeShare,
  onNotify,
}) {
  const [exportOpen, setExportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const toolbarRef = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target)) {
        setExportOpen(false);
        setShareOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setExportOpen(false);
        setShareOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const followUpText = buildClientFollowUpMessage(brief);
  const version = brief?.version || 1;

  const pillBtnBase =
    'h-9 px-2.5 sm:px-3 rounded-full text-label-sm font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface/80 dark:hover:bg-dark-surface/80 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors';

  return (
    <div
      ref={toolbarRef}
      className="flex flex-col-reverse sm:flex-row sm:flex-wrap lg:flex-nowrap items-stretch sm:items-center justify-start lg:justify-end gap-2 relative z-40 w-full lg:w-auto"
    >
      {/* Compact Actions Capsule */}
      <div className="liquid-glass rounded-full p-1 flex items-center justify-around sm:justify-start gap-0.5 w-full sm:w-auto shrink-0">
        {/* Export Dropdown (Copy brief, Export .md, Save PDF) */}
        <div className="relative">
          <button
            type="button"
            aria-expanded={exportOpen}
            onClick={() => {
              setShareOpen(false);
              setExportOpen((prev) => !prev);
            }}
            className={pillBtnBase}
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Export</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-micro ${
                exportOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {exportOpen && (
            <div className="absolute left-0 mt-2 w-52 max-w-[calc(100vw-2.5rem)] bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline shadow-xl rounded-lg p-1.5 z-[60] flex flex-col gap-1 fade-slide-up">
              <button
                type="button"
                onClick={async () => {
                  setExportOpen(false);
                  await copyToClipboard(buildBriefMarkdown(brief));
                  onNotify?.('Copied brief as Markdown');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Copy brief (Markdown)
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  downloadBriefMarkdown(brief);
                  onNotify?.('Downloaded .md brief');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Download .md file
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  window.print();
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-2 cursor-pointer"
                title="Print or Save as PDF"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Print / Save PDF
              </button>
            </div>
          )}
        </div>

        <div className="w-px h-5 bg-light-outline dark:bg-dark-outline shrink-0" />

        {/* Share Dropdown */}
        <div className="relative">
          <button
            type="button"
            aria-expanded={shareOpen}
            onClick={() => {
              setExportOpen(false);
              setShareOpen((prev) => !prev);
            }}
            className={pillBtnBase}
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Share</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-micro ${
                shareOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {shareOpen && (
            <div className="absolute left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-0 mt-2 w-56 max-w-[calc(100vw-2.5rem)] bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline shadow-xl rounded-lg p-1.5 z-[60] flex flex-col gap-1 fade-slide-up">
              <a
                href={buildWhatsAppUrl(followUpText)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setShareOpen(false);
                  onNotify?.('Opening WhatsApp draft');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint text-label-sm text-light-on-surface dark:text-dark-on-surface"
              >
                WhatsApp questions
              </a>
              <a
                href={buildMailtoUrl(brief, followUpText)}
                onClick={() => {
                  setShareOpen(false);
                  onNotify?.('Opening email draft');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint text-label-sm text-light-on-surface dark:text-dark-on-surface"
              >
                Email questions
              </a>
              <button
                type="button"
                onClick={async () => {
                  setShareOpen(false);
                  await copyToClipboard(window.location.href);
                  onNotify?.('Copied workspace URL');
                }}
                className="text-left px-3 py-2 rounded-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer"
              >
                Copy workspace link
              </button>
              {onOpenFreezeShare && (
                <>
                  <div className="h-px bg-light-outline dark:bg-dark-outline my-0.5" />
                  <button
                    type="button"
                    onClick={() => {
                      setShareOpen(false);
                      onOpenFreezeShare();
                    }}
                    className="text-left px-3 py-2 rounded-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint text-label-sm font-semibold text-light-primary dark:text-dark-primary cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {isFrozen ? 'Manage frozen share link' : 'Freeze & read-only link'}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Clearly Distinguishable Freeze Requirements Action / Status Pill */}
      {showFreezeButton && onOpenFreezeShare && (
        <button
          type="button"
          onClick={onOpenFreezeShare}
          className={`h-10 px-3.5 rounded-full text-label-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 w-full sm:w-auto cursor-pointer transition-all hover:scale-[1.02] active:scale-95 ${
            isFrozen
              ? 'bg-confirmed-tint dark:bg-dark-surface-muted border border-confirmed-text/40 text-confirmed dark:text-confirmed-highlight shadow-sm'
              : 'liquid-glass border border-light-primary/35 dark:border-dark-primary/35 text-light-primary dark:text-dark-primary'
          }`}
          title={
            isFrozen
              ? `Requirements frozen for v${version} — click to inspect hash & share link`
              : `Freeze v${version} requirements as immutable project baseline`
          }
        >
          {isFrozen ? (
            <>
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Frozen &middot; v{version}</span>
            </>
          ) : (
            <>
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Freeze Requirements</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
