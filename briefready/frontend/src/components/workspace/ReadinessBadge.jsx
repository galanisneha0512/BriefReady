import { useEffect, useRef, useState } from 'react';

/**
 * Animated circular readiness gauge + scope-risk pill + open decision count + live edit delta.
 * Matches thresholds in ai/scoring.py: <50 high, 50-74 medium, >=75 low.
 * Props: readiness ({ score, risk_level, open_decisions, delta? }).
 */
export function ReadinessBadge({ readiness }) {
  const score = readiness?.score ?? 0;
  const delta = readiness?.delta ?? 0;
  const risk = readiness?.risk_level ?? (score < 50 ? 'high' : score < 75 ? 'medium' : 'low');
  const openDecisions = readiness?.open_decisions ?? 0;

  const [animatedScore, setAnimatedScore] = useState(score);
  const currentScoreRef = useRef(score);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const from = currentScoreRef.current;
    const duration = 550;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (score - from) * eased);
      currentScoreRef.current = next;
      setAnimatedScore(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [score]);

  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - animatedScore / 100);

  const riskConfig = {
    low: {
      label: 'Low scope risk',
      stroke: '#059669',
      dot: 'bg-confirmed-text',
      text: 'text-confirmed dark:text-confirmed-highlight',
    },
    medium: {
      label: 'Medium scope risk',
      stroke: '#B45309',
      dot: 'bg-unclear',
      text: 'text-unclear dark:text-unclear-highlight',
    },
    high: {
      label: 'High scope risk',
      stroke: '#E11D48',
      dot: 'bg-missing',
      text: 'text-missing-text dark:text-missing-highlight',
    },
  };

  const cfg = riskConfig[risk] || riskConfig.high;

  return (
    <div className="liquid-glass rounded-full px-3.5 sm:px-4 py-1.5 sm:py-2 flex items-center gap-3 self-start md:self-auto shrink-0 max-w-full">
      <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
        <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
          <circle
            cx="22"
            cy="22"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            className="text-light-outline dark:text-dark-outline"
          />
          <circle
            cx="22"
            cy="22"
            r={radius}
            fill="none"
            stroke={cfg.stroke}
            strokeWidth="4"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute font-headline text-label-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
          {animatedScore}
        </span>
      </div>
      <div>
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
          <span className={`text-label-lg whitespace-nowrap ${cfg.text}`}>{cfg.label}</span>
          {delta > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight font-mono text-mono-sm">
              +{delta}
            </span>
          )}
        </div>
        <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums whitespace-nowrap">
          {openDecisions} open decision{openDecisions === 1 ? '' : 's'}
        </p>
      </div>
    </div>
  );
}
