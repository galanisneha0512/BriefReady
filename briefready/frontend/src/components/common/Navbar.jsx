import { Link, useLocation } from "react-router-dom";
import {
  Clock,
  HelpCircle,
  LineChart,
  Moon,
  PanelTop,
  Plus,
  Sun,
} from "lucide-react";
import { useBriefWorkspace } from "../../context/briefWorkspaceStore";

/**
 * Floating Liquid Glass navigation bar + mobile bottom island + dynamic status/undo pill.
 * Preserves the Round 2 navigation design with the new Project Insights link.
 */
export function Navbar({
  theme,
  reduceGlass,
  isOffline,
  statusPill,
  undoBanner,
  onToggleTheme,
  onToggleReduceGlass,
  onOpenShortcuts,
}) {
  const { pathname } = useLocation();
  const { activeBriefId } = useBriefWorkspace();
  const targetId = encodeURIComponent(activeBriefId || "demo");

  const isHome = pathname === "/";
  const isHistory = pathname === "/history";
  const isHowItWorks = pathname === "/how-it-works";
  const isWorkspace = pathname.startsWith("/workspace");
  const isInsights = pathname.startsWith("/insights");
  const isShared = pathname.startsWith("/shared/");

  const navLinkClass = (active) =>
    `px-3.5 lg:px-4 py-2 rounded-full text-label-lg whitespace-nowrap shrink-0 transition-all duration-micro ${
      active
        ? "liquid-glass text-light-on-surface dark:text-dark-on-surface"
        : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface"
    }`;

  return (
    <>
      <header className="no-print sticky top-0 z-40 px-4 sm:px-6 lg:px-8 pt-3 pb-2 bg-gradient-to-b from-light-background/95 via-light-background/80 to-light-background/0 dark:from-dark-background/95 dark:via-dark-background/80 dark:to-dark-background/0 backdrop-blur-md">
        <nav
          aria-label="Primary navigation"
          className="liquid-glass solid-navigation max-w-[1200px] mx-auto h-16 px-4 md:px-6 rounded-full flex items-center justify-between gap-3 transition-all duration-standard"
        >
          <Link
            to="/"
            className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-full pr-2"
          >
            <span className="w-9 h-9 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint flex items-center justify-center shrink-0">
              <svg
                className="w-5 h-5 text-light-primary dark:text-dark-primary"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <path d="M8 13h8" stroke="#B45309" strokeWidth="2.5" />
                <path d="M8 17h5" />
              </svg>
            </span>
            <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
              BriefReady
            </span>
          </Link>

          <div className="hidden md:flex items-center gap-1 p-1 rounded-full bg-light-surface-muted/60 dark:bg-dark-surface-muted/60">
            <Link
              to="/"
              aria-current={isHome ? "page" : undefined}
              className={navLinkClass(isHome)}
            >
              New brief
            </Link>
            {!isShared && (
              <>
                <Link
                  to={`/workspace/${targetId}`}
                  aria-current={isWorkspace ? "page" : undefined}
                  className={navLinkClass(isWorkspace)}
                >
                  Workspace
                </Link>
                <Link
                  to={`/insights/${targetId}`}
                  aria-current={isInsights ? "page" : undefined}
                  className={navLinkClass(isInsights)}
                >
                  Project Insights
                </Link>
                <Link
                  to="/history"
                  aria-current={isHistory ? "page" : undefined}
                  className={navLinkClass(isHistory)}
                >
                  History
                </Link>
              </>
            )}
            <Link
              to="/how-it-works"
              aria-current={isHowItWorks ? "page" : undefined}
              className={navLinkClass(isHowItWorks)}
            >
              How it works
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isShared && (
              <div
                className="hidden lg:flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface/70 dark:bg-dark-surface/70 border border-light-outline dark:border-dark-outline text-light-on-surface-muted dark:text-dark-on-surface-muted"
                title="Public read-only frozen snapshot"
              >
                <span className="w-2 h-2 rounded-full bg-light-primary dark:bg-dark-primary" />
                <span className="text-label-sm whitespace-nowrap">
                  Read-only snapshot
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleReduceGlass}
              title={
                reduceGlass ? "Enable Liquid Glass" : "Reduce transparency"
              }
              aria-label="Toggle reduce transparency"
              aria-pressed={reduceGlass}
              className={`hidden sm:inline-flex liquid-glass w-10 h-10 rounded-full items-center justify-center hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer ${
                reduceGlass
                  ? "text-light-primary dark:text-dark-primary ring-2 ring-light-primary/40 dark:ring-dark-primary/40"
                  : "text-light-on-surface dark:text-dark-on-surface"
              }`}
            >
              <PanelTop className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              title={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              className="liquid-glass w-10 h-10 rounded-full inline-flex items-center justify-center text-light-on-surface dark:text-dark-on-surface hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer"
            >
              {theme === "dark" ? (
                <Moon className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Sun className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden md:inline-flex liquid-glass w-10 h-10 rounded-full items-center justify-center text-light-on-surface dark:text-dark-on-surface text-label-lg hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer"
            >
              ?
            </button>

          </div>
        </nav>

        {(isOffline || undoBanner || statusPill) && (
          <div className="flex justify-center mt-2 pointer-events-none">
            {isOffline ? (
              <div className="liquid-glass px-4 py-1 rounded-full inline-flex items-center gap-2 text-label-sm text-light-on-surface dark:text-dark-on-surface pointer-events-auto">
                <span className="w-2 h-2 rounded-full bg-missing" />
                <span>Offline &mdash; demo mode available</span>
              </div>
            ) : undoBanner ? (
              <div className="liquid-glass px-4 py-1 rounded-full inline-flex items-center gap-3 text-label-sm text-light-on-surface dark:text-dark-on-surface pointer-events-auto">
                <span>{undoBanner.label}</span>
                <button
                  type="button"
                  onClick={undoBanner.onUndo}
                  className="text-light-primary dark:text-dark-primary font-semibold cursor-pointer hover:underline"
                >
                  Undo
                </button>
              </div>
            ) : (
              <div className="liquid-glass px-4 py-1 rounded-full inline-flex items-center gap-2 text-label-sm text-light-on-surface dark:text-dark-on-surface pointer-events-auto transition-all duration-liquid">
                <span className="w-2 h-2 rounded-full bg-confirmed-text" />
                <span className="tabular-nums">{statusPill}</span>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Mobile Bottom Tab Island */}
      <nav
        aria-label="Mobile navigation"
        className="no-print md:hidden fixed bottom-3 left-3 right-3 z-40"
      >
        <div className="liquid-glass solid-navigation rounded-full p-1 flex items-center justify-around">
          <Link
            to="/"
            aria-current={isHome ? "page" : undefined}
            className={`flex-1 py-1.5 px-1 rounded-full flex flex-col items-center gap-0.5 ${
              isHome
                ? "liquid-glass text-light-primary dark:text-dark-primary"
                : "text-light-on-surface-muted dark:text-dark-on-surface-muted"
            }`}
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span className="text-xs font-semibold truncate max-w-full">New</span>
          </Link>
          {!isShared && (
            <>
              <Link
                to={`/workspace/${targetId}`}
                aria-current={isWorkspace ? "page" : undefined}
                className={`flex-1 py-1.5 px-1 rounded-full flex flex-col items-center gap-0.5 ${
                  isWorkspace
                    ? "liquid-glass text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-muted dark:text-dark-on-surface-muted"
                }`}
              >
                <PanelTop className="w-4 h-4" aria-hidden="true" />
                <span className="text-[11px] font-semibold truncate max-w-full">Workspace</span>
              </Link>
              <Link
                to={`/insights/${targetId}`}
                aria-current={isInsights ? "page" : undefined}
                className={`flex-1 py-1.5 px-1 rounded-full flex flex-col items-center gap-0.5 ${
                  isInsights
                    ? "liquid-glass text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-muted dark:text-dark-on-surface-muted"
                }`}
              >
                <LineChart className="w-4 h-4" aria-hidden="true" />
                <span className="text-[11px] font-semibold truncate max-w-full">Insights</span>
              </Link>
              <Link
                to="/history"
                aria-current={isHistory ? "page" : undefined}
                className={`flex-1 py-1.5 px-1 rounded-full flex flex-col items-center gap-0.5 ${
                  isHistory
                    ? "liquid-glass text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-muted dark:text-dark-on-surface-muted"
                }`}
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                <span className="text-xs font-semibold truncate max-w-full">History</span>
              </Link>
            </>
          )}
          <Link
            to="/how-it-works"
            aria-current={isHowItWorks ? "page" : undefined}
            className={`flex-1 py-1.5 px-1 rounded-full flex flex-col items-center gap-0.5 ${
              isHowItWorks
                ? "liquid-glass text-light-primary dark:text-dark-primary"
                : "text-light-on-surface-muted dark:text-dark-on-surface-muted"
            }`}
          >
            <HelpCircle className="w-4 h-4" aria-hidden="true" />
            <span className="text-xs font-semibold truncate max-w-full">Guide</span>
          </Link>
        </div>
      </nav>
    </>
  );
}
