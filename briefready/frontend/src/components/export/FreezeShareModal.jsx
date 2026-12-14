import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Lock,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimestamp } from '../../utils/exportBrief';
import { copyToClipboard } from '../../utils/shareLinks';

const EXPIRY_OPTIONS = [
  { label: '24 hours', hours: 24 },
  { label: '7 days (Recommended)', hours: 168 },
  { label: '14 days', hours: 336 },
  { label: '30 days (Max)', hours: 720 },
];

/**
 * Freeze Requirements & Capability-Tokenized Read-Only Share Modal:
 * 1. Explicit confirmation step explaining baseline freezing before calling POST /api/briefs/{id}/freeze.
 * 2. Displays frozen status, timestamp, and SHA-256 baseline_hash once frozen.
 * 3. Generates/revokes expiring read-only share links (POST /api/briefs/{id}/shares, DELETE /api/shares/{token}).
 */
export function FreezeShareModal({
  open,
  brief,
  frozenSnapshot,
  justFrozen = false,
  shareLinks = [],
  loadingShares = false,
  freezing = false,
  creatingShare = false,
  revokingToken = null,
  error = null,
  onClose,
  onFreeze,
  onCreateShare,
  onRevokeShare,
  onNotify,
}) {
  const [expiresInHours, setExpiresInHours] = useState(168);
  const [copiedHash, setCopiedHash] = useState(false);
  const [copiedToken, setCopiedToken] = useState(null);

  if (!open || !brief) return null;

  const workingVersion = brief.version || 1;
  const isCurrentVersionFrozen =
    Boolean(frozenSnapshot) && frozenSnapshot.brief_version === workingVersion;

  const handleCopyHash = async () => {
    if (!frozenSnapshot?.baseline_hash) return;
    await copyToClipboard(frozenSnapshot.baseline_hash);
    setCopiedHash(true);
    onNotify?.('Copied SHA-256 integrity hash');
    setTimeout(() => setCopiedHash(false), 1800);
  };

  const handleCopyShareUrl = async (share) => {
    const fullUrl = `${window.location.origin}${share.share_path}`;
    await copyToClipboard(fullUrl);
    setCopiedToken(share.token);
    onNotify?.('Copied read-only share link');
    setTimeout(() => setCopiedToken(null), 1800);
  };

  return (
    <div
      className="no-print fixed inset-0 z-[100] bg-light-on-background/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Freeze requirements and share read-only baseline"
    >
      <div
        className="w-full max-w-[620px] max-h-[90vh] overflow-y-auto bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-2xl border border-light-outline dark:border-dark-outline rounded-2xl shadow-2xl p-5 sm:p-6 flex flex-col gap-5 fade-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-light-outline dark:border-dark-outline">
          <div className="flex items-start gap-3">
            <span
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                isCurrentVersionFrozen
                  ? 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight'
                  : 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-primary dark:text-dark-primary'
              }`}
            >
              {isCurrentVersionFrozen ? (
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Lock className="w-5 h-5" aria-hidden="true" />
              )}
            </span>
            <div>
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                {isCurrentVersionFrozen
                  ? `Requirements Frozen (v${workingVersion})`
                  : 'Freeze Requirements as Project Baseline'}
              </h2>
              <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {isCurrentVersionFrozen
                  ? 'Verified baseline snapshot locked with SHA-256 checksum.'
                  : 'Create an immutable baseline snapshot before quoting or handing off.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close freeze requirements dialog"
            onClick={onClose}
            className="liquid-glass w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {justFrozen && isCurrentVersionFrozen && (
          <div
            role="status"
            className="rounded-lg border border-confirmed-text/35 bg-confirmed-tint/70 dark:bg-dark-surface-muted p-3 flex items-center gap-2.5 text-label-sm font-semibold text-confirmed dark:text-confirmed-highlight fade-slide-up"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Baseline frozen for v{workingVersion}. You can now share a read-only link below.
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-missing/40 bg-missing-tint/70 dark:bg-dark-surface-muted p-3 flex items-start gap-2 text-label-sm text-missing-text dark:text-missing-highlight"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error.message || 'Could not complete freeze or share action.'}</span>
          </div>
        )}

        {brief.id === 'demo' && (
          <div role="status" className="rounded-lg border border-light-outline dark:border-dark-outline p-3 text-body-md">
            Demo share links work only in this browser.
            Analyze a real client message to create a public
            link that another person can open.
          </div>
        )}

        {/* Step 1: Confirmation & Freeze Snapshot */}
        <section className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-paper dark:bg-dark-paper p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
              <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                1. Baseline Snapshot
              </h3>
            </div>
            <span className="font-mono text-mono-sm px-2.5 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Working version: v{workingVersion}
            </span>
          </div>

          {!isCurrentVersionFrozen && (
            <div className="flex flex-col gap-3">
              <div className="rounded-lg bg-light-surface-muted/60 dark:bg-dark-surface-muted/60 p-3.5 text-body-md text-light-on-surface dark:text-dark-on-surface space-y-1.5">
                <p className="font-semibold text-label-lg">
                  Confirm freezing v{workingVersion} as your baseline
                </p>
                <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
                  {frozenSnapshot
                    ? `Your previous frozen snapshot was captured at v${frozenSnapshot.brief_version}. Freezing v${workingVersion} saves an updated immutable snapshot with a new SHA-256 integrity hash.`
                    : `Freezing records an immutable snapshot of v${workingVersion} (normalised client message, verified quotes, structured brief, checklist, and open questions) as the project's baseline. Future edits remain possible without changing this baseline. Freezing records scope; it does not establish client approval or a signed agreement.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="liquid-glass min-h-[40px] px-4 py-2 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={freezing}
                  onClick={onFreeze}
                  className="liquid-glass-primary min-h-[40px] px-5 py-2 rounded-full text-label-sm font-semibold text-light-on-primary dark:text-dark-on-primary inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {freezing ? (
                    <>
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
                      Freezing baseline...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      Confirm &amp; Freeze v{workingVersion}
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {frozenSnapshot && (
            <div className="rounded-lg border border-confirmed-text/30 bg-confirmed-tint/50 dark:bg-dark-surface-muted p-3.5 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-label-sm">
                <span className="font-semibold text-confirmed dark:text-confirmed-highlight inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  Frozen baseline v{frozenSnapshot.brief_version}
                </span>
                <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {formatTimestamp(frozenSnapshot.frozen_at)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md px-3 py-2">
                <div className="min-w-0">
                  <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted block">
                    SHA-256 baseline checksum
                  </span>
                  <code className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface break-all">
                    {frozenSnapshot.baseline_hash}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={handleCopyHash}
                  className="liquid-glass px-3 py-1.5 rounded-full text-label-sm text-light-primary dark:text-dark-primary shrink-0 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedHash ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedHash ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Step 2: Scoped Read-Only Share Link */}
        <section className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-paper dark:bg-dark-paper p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
              2. Read-Only Share Link
            </h3>
          </div>

          {!frozenSnapshot ? (
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Confirm and freeze the baseline above to generate an expiring read-only link for
              your client or team.
            </p>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <label className="flex-1 flex flex-col gap-1 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                <span>Link expires after</span>
                <select
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(Number(e.target.value))}
                  className="min-h-[40px] px-3 py-1.5 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-body-md text-light-on-surface dark:text-dark-on-surface"
                >
                  {EXPIRY_OPTIONS.map((opt) => (
                    <option key={opt.hours} value={opt.hours}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                disabled={creatingShare || loadingShares}
                onClick={() => onCreateShare?.(frozenSnapshot.freeze_id, expiresInHours)}
                className="liquid-glass-primary min-h-[40px] px-4 py-2 rounded-full text-label-sm text-light-on-primary dark:text-dark-on-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 sm:self-end"
              >
                {creatingShare ? (
                  <>
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4" aria-hidden="true" />
                    Generate share link
                  </>
                )}
              </button>
            </div>
          )}

          {loadingShares && (
            <p role="status" className="text-label-sm">
              Loading active share links...
            </p>
          )}

          {shareLinks.length > 0 && (
            <div className="flex flex-col gap-2 pt-2 border-t border-light-outline dark:border-dark-outline">
              <span className="text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                Active share links ({shareLinks.length})
              </span>
              {shareLinks.map((share) => {
                const fullUrl = `${window.location.origin}${share.share_path}`;
                return (
                  <div
                    key={share.share_id || share.token}
                    className="rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-3 flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-label-sm">
                      <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                        v{share.brief_version} baseline
                      </span>
                      <span className="inline-flex items-center gap-1 text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        Expires {formatTimestamp(share.expires_at)}
                      </span>
                    </div>

                    <code className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface break-all bg-light-surface-muted/60 dark:bg-dark-surface-muted/60 px-2.5 py-1.5 rounded">
                      {share.share_path
                        ? fullUrl
                        : 'Original URL unavailable. Revoke and generate a replacement if needed.'}
                    </code>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!share.share_path || loadingShares}
                            onClick={() => handleCopyShareUrl(share)}
                          className="liquid-glass px-3 py-1 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedToken === share.token ? (
                            <Check className="w-3.5 h-3.5 text-confirmed-text" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedToken === share.token ? 'Copied' : 'Copy link'}
                        </button>
                        {share.share_path ? (
                          <a
                            href={share.share_path}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="liquid-glass px-3 py-1 rounded-full text-label-sm text-light-primary dark:text-dark-primary inline-flex items-center gap-1"
                          >
                            Open <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="px-3 py-1 rounded-full text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            URL unavailable
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={loadingShares || revokingToken !== null}
                        onClick={() => onRevokeShare?.(share)}
                        className="px-3 py-1 rounded-full text-label-sm text-missing-text dark:text-missing-highlight hover:bg-missing-tint/70 dark:hover:bg-dark-surface-muted inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {revokingToken === (share.share_id || share.token) ? 'Revoking...' : 'Revoke'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
