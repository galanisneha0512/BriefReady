import { useEffect } from "react";
import { Link, NavLink } from "react-router-dom";
import Icon from "./Icon";
import { useTheme } from "../../hooks/useTheme";

function Logo() {
  return (
    <Link
      to="/"
      className="flex items-center gap-2.5 rounded-full pr-2"
      aria-label="BriefReady home"
    >
      <span className="glass-indigo grid h-8 w-8 place-items-center rounded-xl">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M5 7h14M5 12h9M5 17h12" />
          <path d="M5 12h5" strokeWidth="5" opacity=".35" />
        </svg>
      </span>
      <span className="text-[15px] font-bold tracking-tight">BriefReady</span>
    </Link>
  );
}

const link = ({ isActive }) =>
  `rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors ${isActive ? "bg-ink/8 text-ink" : "text-muted hover:text-ink"}`;

export default function AppShell({ children }) {
  const { dark, toggle } = useTheme();

  // Pointer position -> CSS vars, so every glass surface gets a rim light that follows the cursor.
  useEffect(() => {
    const onMove = (e) => {
      const el = e.target.closest?.(".glass-panel");
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => document.removeEventListener("pointermove", onMove);
  }, []);

  return (
    <div className="relative min-h-dvh">
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="aurora-orb -left-24 -top-24 h-[420px] w-[420px] bg-primary" />
        <div
          className="aurora-orb -right-32 top-1/3 h-[380px] w-[380px] bg-confirmed"
          style={{ animationDelay: "-20s" }}
        />
        <div
          className="aurora-orb bottom-0 left-1/3 h-[340px] w-[340px] bg-unclear"
          style={{ animationDelay: "-40s" }}
        />
      </div>

      <header className="sticky top-3 z-40 px-3 sm:px-6">
        <nav
          className="glass-panel mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full pl-3 pr-2"
          aria-label="Main"
        >
          <Logo />
          <div className="flex items-center gap-1">
            <NavLink to="/" end className={link}>
              Home
            </NavLink>
            <NavLink to="/history" className={link}>
              Saved briefs
            </NavLink>
            <button
              type="button"
              onClick={toggle}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="ml-1 grid h-10 w-10 place-items-center rounded-full text-muted transition-[color,transform] duration-150 hover:text-ink active:scale-90"
            >
              <Icon name={dark ? "sun" : "moon"} />
            </button>
          </div>
        </nav>
      </header>

      <main className="relative z-10">{children}</main>
    </div>
  );
}
