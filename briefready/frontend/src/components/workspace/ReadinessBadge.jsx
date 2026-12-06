import { useEffect, useState } from "react";

const RISK = {
  low: { label: "Low risk", color: "#059669" },
  medium: { label: "Medium risk", color: "#b45309" },
  high: { label: "High risk", color: "#e11d48" },
};

export default function ReadinessBadge({ readiness, className = "" }) {
  const { score, risk_level, open_decisions } = readiness;
  const risk = RISK[risk_level] || RISK.high;
  const R = 24;
  const C = 2 * Math.PI * R;
  const [p, setP] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setP(score), 80);
    return () => clearTimeout(t);
  }, [score]);

  return (
    <div
      className={`glass-panel inline-flex items-center gap-3 rounded-full py-1.5 pl-1.5 pr-5 ${className}`}
      role="group"
      aria-label={`Readiness ${score} out of 100, ${risk.label}`}
    >
      <div className="relative h-14 w-14">
        <svg viewBox="0 0 60 60" className="h-full w-full -rotate-90">
          <circle
            cx="30"
            cy="30"
            r={R}
            fill="none"
            stroke="currentColor"
            strokeOpacity=".14"
            strokeWidth="5"
          />
          <circle
            cx="30"
            cy="30"
            r={R}
            fill="none"
            stroke={risk.color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - p / 100)}
            style={{
              transition: "stroke-dashoffset 900ms cubic-bezier(0.16,1,0.3,1)",
            }}
          />
        </svg>
        <span className="absolute inset-0 grid place-items-center font-mono text-[15px] font-medium">
          {score}
        </span>
      </div>
      <div className="leading-tight">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          Readiness to quote
        </p>
        <p className="text-sm font-bold" style={{ color: risk.color }}>
          {risk.label}
        </p>
        <p className="text-[12px] text-muted">
          {open_decisions} open decisions
        </p>
      </div>
    </div>
  );
}
