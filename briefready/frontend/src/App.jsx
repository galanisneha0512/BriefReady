import { useCallback, useEffect, useRef, useState } from "react";
import { Route, Routes, useNavigate } from "react-router-dom";
import { Navbar } from "./components/common/Navbar";
import { ShortcutsModal } from "./components/common/ShortcutsModal";
import { BriefWorkspaceProvider } from "./context/BriefWorkspaceContext";
import { useBriefWorkspace } from "./context/briefWorkspaceStore";
import { useSession } from "./hooks/useSession";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { HowItWorksPage } from "./pages/HowItWorksPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { ProjectInsightsPage } from "./pages/ProjectInsightsPage";
import { SharedBriefPage } from "./pages/SharedBriefPage";
import { WorkspacePage } from "./pages/WorkspacePage";

function AppShell() {
  const navigate = useNavigate();
  const { activeBriefId } = useBriefWorkspace();
  const { theme, toggleTheme, reduceGlass, toggleReduceGlass } = useSession();

  const [isOffline, setIsOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const [statusPill, setStatusPill] = useState(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const pillTimerRef = useRef(null);
  const gPressedRef = useRef(0);

  const showPill = useCallback((msg, duration = 2400) => {
    setStatusPill(msg);
    if (pillTimerRef.current) window.clearTimeout(pillTimerRef.current);
    if (duration > 0) {
      pillTimerRef.current = window.setTimeout(
        () => setStatusPill(null),
        duration,
      );
    }
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Global shortcuts: ? for modal, G then H/N/W/I to navigate, Esc to close modal
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setShortcutsOpen(false);
      } else if (e.key === "g" || e.key === "G") {
        gPressedRef.current = Date.now();
      } else if (Date.now() - gPressedRef.current < 1200) {
        const lower = e.key.toLowerCase();
        const targetBrief = encodeURIComponent(activeBriefId || "demo");
        if (lower === "h") {
          gPressedRef.current = 0;
          navigate("/history");
        } else if (lower === "n") {
          gPressedRef.current = 0;
          navigate("/");
        } else if (lower === "w") {
          gPressedRef.current = 0;
          navigate(`/workspace/${targetBrief}`);
        } else if (lower === "i") {
          gPressedRef.current = 0;
          navigate(`/insights/${targetBrief}`);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, activeBriefId]);

  return (
    <div className="min-h-screen relative overflow-x-clip bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background font-body transition-colors duration-standard">
      {/* Ambient Aurora Backdrop */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      >
        <div className="aurora-orb absolute -top-24 -left-24 w-[480px] h-[480px] rounded-full bg-light-primary dark:bg-dark-primary opacity-10 blur-3xl" />
        <div
          className="aurora-orb absolute top-1/4 -right-24 w-[420px] h-[420px] rounded-full bg-ocean-light dark:bg-ocean opacity-25 dark:opacity-15 blur-3xl"
          style={{ animationDelay: "-20s" }}
        />
        <div
          className="aurora-orb absolute bottom-0 left-1/3 w-[520px] h-[420px] rounded-full bg-confirmed-highlight opacity-20 dark:opacity-10 blur-3xl"
          style={{ animationDelay: "-40s" }}
        />
      </div>

      <Navbar
        theme={theme}
        reduceGlass={reduceGlass}
        isOffline={isOffline}
        statusPill={statusPill}
        undoBanner={null}
        onToggleTheme={toggleTheme}
        onToggleReduceGlass={() => {
          toggleReduceGlass();
          showPill(
            reduceGlass ? "Liquid Glass enabled" : "Solid frosted surfaces",
          );
        }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <Routes>
        <Route path="/" element={<HomePage onNotify={showPill} />} />
        <Route
          path="/workspace"
          element={<WorkspacePage onNotify={showPill} />}
        />
        <Route
          path="/workspace/:id"
          element={<WorkspacePage onNotify={showPill} />}
        />
        <Route
          path="/insights"
          element={<ProjectInsightsPage onNotify={showPill} />}
        />
        <Route
          path="/insights/:id"
          element={<ProjectInsightsPage onNotify={showPill} />}
        />
        <Route path="/history" element={<HistoryPage onNotify={showPill} />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route
          path="/shared/:token"
          element={<SharedBriefPage onNotify={showPill} />}
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <BriefWorkspaceProvider>
      <AppShell />
    </BriefWorkspaceProvider>
  );
}
