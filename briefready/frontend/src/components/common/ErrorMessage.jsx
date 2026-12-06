import Icon from "./Icon";
import Button from "./Button";

const HINTS = {
  RATE_LIMITED:
    "You can run up to 5 analyses a minute. Wait a few seconds and try again.",
  AI_UNAVAILABLE:
    "The analysis service is not reachable right now. Your message was not saved.",
  AI_BAD_RESPONSE:
    "The AI returned something we could not trust, so nothing was saved. Trying again usually works.",
  NETWORK_ERROR:
    "Check your connection, and that the API address in .env.local is correct.",
  INVALID_SESSION:
    "Your guest session looks invalid. Clear this site’s data and reload.",
  INPUT_TOO_LONG:
    "Messages can be up to 5,000 characters. Trim the pasted text.",
  EMPTY_INPUT: "Paste the client’s message first.",
  NOT_FOUND:
    "This brief does not exist in your session. It may have been deleted.",
};

// Renders the backend's { error: { code, message } } shape.
export default function ErrorMessage({ error, onRetry, className = "" }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className={`paper flex items-start gap-3 rounded-card border border-dashed border-missing/50 p-4 ${className}`}
    >
      <span className="mt-0.5 text-missing">
        <Icon name="alert" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-missing-ink">
          {error.message}
        </p>
        {HINTS[error.code] && (
          <p className="mt-1 text-[13px] text-muted">{HINTS[error.code]}</p>
        )}
        <p className="mt-1 font-mono text-[11px] text-muted">{error.code}</p>
      </div>
      {onRetry && (
        <Button variant="glass" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
