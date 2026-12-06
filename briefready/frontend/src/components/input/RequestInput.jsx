import Button from "../common/Button";
import { MAX_RAW_TEXT_CHARS, SAMPLE_MESSAGE } from "../../utils/constants";

export default function RequestInput({
  value,
  onChange,
  invalid = false,
  disabled = false,
}) {
  const count = value.length;
  const over = count > MAX_RAW_TEXT_CHARS;
  return (
    <div
      className={`paper rounded-card border ${invalid ? "animate-shake border-missing/60" : "border-line"} focus-within:border-primary/60`}
    >
      <label htmlFor="client-message" className="sr-only">
        Client message
      </label>
      <textarea
        id="client-message"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        rows={8}
        placeholder="Paste the WhatsApp, email or Slack message exactly as the client sent it…"
        className="block w-full resize-y rounded-t-card bg-transparent p-5 font-mono text-[14px] leading-7 text-ink placeholder:font-sans placeholder:text-muted/70 focus:outline-none"
      />
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5">
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onChange(SAMPLE_MESSAGE)}
            disabled={disabled}
          >
            Try a sample
          </Button>
          {value && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange("")}
              disabled={disabled}
            >
              Clear
            </Button>
          )}
        </div>
        <span
          className={`font-mono text-[12px] ${over ? "text-missing-ink" : "text-muted"}`}
          aria-live="polite"
        >
          {count.toLocaleString()} / {MAX_RAW_TEXT_CHARS.toLocaleString()}
        </span>
      </div>
    </div>
  );
}
