import { useEffect, useMemo, useRef, useState } from "react";
import ItemCard from "./ItemCard";
import Segmented from "../common/Segmented";
import { STATUS_META } from "../../utils/constants";

const SECTIONS = [
  {
    key: "confirmed",
    list: "confirmed_items",
    hint: "The client said it specifically enough that two builders read it the same way.",
  },
  {
    key: "unclear",
    list: "unclear_items",
    hint: "Mentioned, but the wording can be read several ways.",
  },
  {
    key: "missing",
    list: "missing_items",
    hint: "Important decisions the message never touches.",
  },
  {
    key: "unverified",
    list: "unverified_items",
    hint: "Quotes the AI cited that were not found in the message.",
  },
];

export default function AuditPanel({ brief, activeId, onSelect }) {
  const [filter, setFilter] = useState("all");
  const root = useRef(null);

  const sections = useMemo(
    () =>
      SECTIONS.map((s) => ({ ...s, items: brief[s.list] || [] })).filter(
        (s) => s.items.length,
      ),
    [brief],
  );
  const options = [
    { value: "all", label: "All" },
    ...sections.map((s) => ({
      value: s.key,
      label:
        STATUS_META[s.key].label.split(" ")[0] === "Could"
          ? "Unverified"
          : STATUS_META[s.key].label,
      badge: s.items.length,
    })),
  ];

  useEffect(() => {
    if (!activeId) return;
    root.current
      ?.querySelector(`[data-card="${activeId}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeId]);

  return (
    <div ref={root} className="space-y-6">
      <Segmented
        label="Filter audit items"
        size="sm"
        options={options}
        value={filter}
        onChange={setFilter}
      />
      {sections
        .filter((s) => filter === "all" || filter === s.key)
        .map((s) => (
          <section key={s.key} aria-label={STATUS_META[s.key].label}>
            <div className="mb-3 flex items-baseline gap-2">
              <span
                className={`h-2.5 w-2.5 translate-y-px rounded-full ${STATUS_META[s.key].dot}`}
              />
              <h3 className="text-[15px] font-bold">
                {STATUS_META[s.key].label}
              </h3>
              <span className="font-mono text-[12px] text-muted">
                {s.items.length}
              </span>
            </div>
            <p className="mb-3 text-[13px] text-muted">{s.hint}</p>
            <div className="space-y-3">
              {s.items.map((it) => (
                <ItemCard
                  key={it.id}
                  item={it}
                  variant={s.key === "unverified" ? "unverified" : undefined}
                  active={activeId === it.id}
                  onSelect={onSelect}
                />
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}
