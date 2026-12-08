import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy, Download, History, Printer, Share2 } from 'lucide-react';
import { buildBriefMarkdown, downloadBriefMarkdown } from '../../utils/exportBrief';
import {
  buildClientFollowUpMessage,
  buildMailtoUrl,
  buildWhatsAppUrl,
  copyToClipboard,
} from '../../utils/shareLinks';

/**
 * Glass workspace toolbar capsule: Copy brief, Export .md, Save PDF, Share dropdown, Revisions trigger.
 * Responsive across desktop (single pill strip) and mobile (wrapped rounded-2xl action bar).
 * Props: brief (Brief), onOpenRevisions (() => void), onNotify ((msg: string) => void).
 */
export function ExportBar({ brief, onOpenRevisions, onNotify }) {
  const [shareOpen, setShareOpen] = useState(false);
  const shareRef = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (shareRef.current && !shareRef.current.contains(e.target)) {
        setShareOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setShareOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const followUpText = buildClientFollowUpMessage(brief);
  const revisionCount = brief?.revisions?.length || 0;

  return (
    <div className="liquid-glass rounded-2xl sm:rounded-full p-1.5 sm:p-1 flex flex-wrap items-center justify-start sm:justify-end gap-1 relative z-40 w-full lg:w-auto">
      <button
        type="button"
        onClick={async () => {
          await copyToClipboard(buildBriefMarkdown(brief));
          onNotify?.('Copied brief as Markdown');
        }}
        className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface/60 dark:hover:bg-dark-surface/60 min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
      >
        <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Copy brief
      </button>

      <div className="hidden sm:block w-px h-5 bg-light-outline dark:bg-dark-outline" />

      <button
        type="button"
        onClick={() => {
          downloadBriefMarkdown(brief);
          onNotify?.('Downloaded .md brief');
        }}
        className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface/60 dark:hover:bg-dark-surface/60 min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Export .md
      </button>

      <div className="hidden sm:block w-px h-5 bg-light-outline dark:bg-dark-outline" />

      <button
        type="button"
        onClick={() => window.print()}
        className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface/60 dark:hover:bg-dark-surface/60 min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        title="Print or Save as PDF"
      >
        <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Save PDF
      </button>

      <div className="hidden sm:block w-px h-5 bg-light-outline dark:bg-dark-outline" />

      <div className="relative" ref={shareRef}>
        <button
          type="button"
          aria-expanded={shareOpen}
          onClick={() => setShareOpen((prev) => !prev)}
          className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface/60 dark:hover:bg-dark-surface/60 min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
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
          <div className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-52 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline shadow-xl rounded-lg p-1 z-50 flex flex-col gap-1 fade-slide-up">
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
          </div>
        )}
      </div>

      <div className="hidden sm:block w-px h-5 bg-light-outline dark:bg-dark-outline" />

      <button
        type="button"
        onClick={onOpenRevisions}
        className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface/60 dark:hover:bg-dark-surface/60 min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
      >
        <History className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Revisions ({revisionCount})
      </button>
    </div>
  );
}
