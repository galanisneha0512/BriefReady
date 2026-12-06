import Icon from "../common/Icon";
import { CATEGORY_TITLES, STATUS_META } from "../../utils/constants";

export default function ItemCard({ item, variant, active, onSelect }) {
  const v = variant || item.status;
  const meta = STATUS_META[v];
  const selectable = item.verified;
  const Tag = selectable ? "button" : "div";
  const border =
    v === "missing"
      ? "border-dashed border-missing/50"
      : v === "unverified"
        ? "border-dashed border-unverified/60"
        : "border-line";

  return (
    <Tag
      {...(selectable
        ? {
            type: "button",
            onClick: () => onSelect(item.id),
            "aria-pressed": !!active,
          }
        : {})}
      data-card={item.id}
      className={`paper relative block w-full overflow-hidden rounded-card border p-4 pl-5 text-left ${border} ${selectable ? "lift cursor-pointer" : ""} ${active ? "ring-2 ring-primary/60" : ""}`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 w-1 ${meta.bar}`}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-[15px] font-semibold leading-snug">
            {item.label}
          </h4>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {CATEGORY_TITLES[item.category]}
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${meta.chip}`}
        >
          {item.verified && <Icon name="check" size={12} strokeWidth={2.5} />}
          {meta.label}
        </span>
      </div>

      {item.exact_quote ? (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-lg bg-ink/[0.04] px-3 py-2">
          <p className="font-mono text-[13px] leading-6">
            “{item.exact_quote}”
          </p>
          {item.verified && (
            <span className="shrink-0 pt-0.5 font-mono text-[11px] text-muted">
              [{item.start}–{item.end}]
            </span>
          )}
        </div>
      ) : v === "missing" ? (
        <p className="mt-3 text-[13px] italic text-muted">
          No quote. The message never mentions this.
        </p>
      ) : null}

      {v === "unverified" && (
        <p className="mt-2 text-[12px] font-medium text-unverified-ink">
          The AI cited this quote, but it was not found in the message, so it is
          not used as evidence.
        </p>
      )}
      {item.reason && (
        <p className="mt-2 text-[13px] leading-5 text-muted">{item.reason}</p>
      )}
    </Tag>
  );
}
