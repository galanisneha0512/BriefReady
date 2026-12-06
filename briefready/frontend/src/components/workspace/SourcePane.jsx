import { useEffect, useMemo, useRef } from "react";
import { buildSegments } from "../../utils/highlight";

function Legend({ className, children, dashed }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] text-muted`}>
      <span
        className={`inline-block h-3 w-5 rounded-sm ${className} ${dashed ? "border-b-[1.5px] border-dashed border-missing" : ""}`}
      />
      {children}
    </span>
  );
}

export default function SourcePane({ text, items, activeId, onSelect }) {
  const segments = useMemo(() => buildSegments(text, items), [text, items]);
  const scroller = useRef(null);

  useEffect(() => {
    if (!activeId || !scroller.current) return;
    scroller.current
      .querySelector(`[data-ids~="${activeId}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [activeId]);

  return (
    <section
      aria-label="Original client message"
      className="paper flex h-full flex-col rounded-card p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight">
            Client’s message
          </h2>
          <p className="text-[12px] text-muted">Original wording, read-only</p>
        </div>
        <span className="font-mono text-[12px] text-muted">
          {[...text].length} chars
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        <Legend className="bg-[#bbf7d0] dark:bg-confirmed/40">Confirmed</Legend>
        <Legend className="bg-[#fde68a] dark:bg-unclear/40">Unclear</Legend>
        <Legend className="bg-missing/15" dashed>
          Missing has nothing to mark
        </Legend>
      </div>

      <div
        ref={scroller}
        className="mt-4 max-h-[42dvh] min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line/70 p-4 font-mono text-[14px] leading-8 lg:max-h-none"
      >
        {segments.map((s) => {
          if (!s.ids.length) return <span key={s.key}>{s.text}</span>;
          const activeIdx = s.ids.indexOf(activeId);
          const isActive = activeIdx !== -1;
          const status = isActive
            ? s.statuses[activeIdx]
            : s.statuses.includes("unclear")
              ? "unclear"
              : "confirmed";
          const next = isActive
            ? s.ids[(activeIdx + 1) % s.ids.length]
            : s.ids[0]; // overlaps: click again to cycle
          return (
            <mark
              key={s.key}
              data-ids={s.ids.join(" ")}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(next)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(next);
                }
              }}
              className={`${status === "unclear" ? "hl-unclear" : "hl-confirmed"} ${isActive ? "hl-active" : ""}`}
            >
              {s.text}
            </mark>
          );
        })}
      </div>
    </section>
  );
}
