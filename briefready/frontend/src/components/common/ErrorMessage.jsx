import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from './Button';

/**
 * Standardized API error recovery card supporting 404, 422, 429 rate-limit countdown,
 * 502/503 AI unavailable recovery, and Demo preview fallback.
 * Props: error ({ status, code, message }), onRetry, onBack, onUseDemo.
 */
export function ErrorMessage({ error, onRetry, onBack, onUseDemo }) {
  const isRateLimited = error?.status === 429 || error?.code === 'RATE_LIMITED';
  const isNotFound = error?.status === 404 || error?.code === 'NOT_FOUND';
  const isValidation = error?.status === 422;
  const isAiUnavailable =
    error?.status === 503 ||
    error?.status === 502 ||
    error?.status === 0 ||
    error?.code === 'AI_UNAVAILABLE' ||
    error?.code === 'AI_BAD_RESPONSE' ||
    error?.code === 'NETWORK_ERROR';



  if (!error) return null;

  const title = isRateLimited
    ? 'Too many analysis requests'
    : isNotFound
    ? 'Brief not found'
    : isValidation
    ? 'Check your input'
    : isAiUnavailable
    ? 'Live AI service unavailable right now'
    : 'Could not complete request';

  return (
    <div
      role="alert"
      className="liquid-glass rounded-xl p-6 sm:p-8 flex flex-col gap-4 border-l-4 border-l-missing fade-slide-up"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`px-3 py-1 rounded-full text-label-sm font-mono ${
            isRateLimited
              ? 'bg-unclear-tint text-unclear dark:bg-dark-surface-muted dark:text-unclear-highlight'
              : 'bg-missing-tint text-missing-text dark:bg-dark-surface-muted dark:text-missing-highlight'
          }`}
        >
          {error.status ? `${error.status} \u00b7 ${error.code}` : error.code}
        </span>

        {isRateLimited && (
          <span className="text-label-sm">
            Wait briefly before retrying.
          </span>
        )}
      </div>

      <div className="flex items-start gap-3">
        <span
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
            isRateLimited
              ? 'bg-unclear-tint dark:bg-dark-surface-muted text-unclear'
              : 'bg-missing-tint dark:bg-dark-surface-muted text-missing'
          }`}
        >
          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface mb-1">
            {title}
          </h2>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {error.message || 'Please try again in a moment.'}{' '}
            {!isNotFound && 'Your pasted message is still preserved below.'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {onBack && (
          <Button variant="glass" size="md" onClick={onBack}>
            Dismiss
          </Button>
        )}
        {isNotFound && (
          <Link
            to="/history"
            className="liquid-glass min-h-[44px] px-4 py-2 rounded-full text-label-lg text-light-on-surface dark:text-dark-on-surface inline-flex items-center"
          >
            View saved briefs
          </Link>
        )}
        {onRetry && !isNotFound && !isValidation && (
          <Button
            variant="primary"
            size="md"
            onClick={onRetry}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Retry analysis
          </Button>
        )}
        {onUseDemo && isAiUnavailable && (
          <Button variant="glass" size="md" onClick={onUseDemo}>
            <Sparkles className="w-4 h-4 text-ocean dark:text-ocean-light" aria-hidden="true" />
            Open verified demo workspace
          </Button>
        )}
      </div>
    </div>
  );
}
