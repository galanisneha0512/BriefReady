// Glass segmented control with a sliding thumb. Used for project type, tabs and filters.
export default function Segmented({
  options,
  value,
  onChange,
  label,
  size = "md",
  className = "",
}) {
  const n = options.length;
  const idx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const h = size === "sm" ? "h-8 text-[12px]" : "h-10 text-[13px]";
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`glass-panel relative grid rounded-full p-1 ${className}`}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className="glass-indigo absolute inset-y-1 left-1 rounded-full transition-transform duration-[420ms] ease-spring"
        style={{
          width: `calc((100% - 0.5rem) / ${n})`,
          transform: `translateX(${idx * 100}%)`,
        }}
      />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`relative z-10 flex items-center justify-center gap-1.5 rounded-full px-2 font-semibold transition-colors duration-150 ${h} ${on ? "text-white dark:text-[#0e1015]" : "text-muted hover:text-ink"}`}
          >
            {o.label}
            {o.badge != null && (
              <span className="font-mono text-[11px] opacity-80">
                {o.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
