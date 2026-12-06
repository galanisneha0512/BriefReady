import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api } from "../api/client";
import Button from "../components/common/Button";
import ErrorMessage from "../components/common/ErrorMessage";
import Icon from "../components/common/Icon";
import Segmented from "../components/common/Segmented";
import SplitPane from "../components/workspace/SplitPane";
import SourcePane from "../components/workspace/SourcePane";
import AuditPanel from "../components/workspace/AuditPanel";
import ReadinessBadge from "../components/workspace/ReadinessBadge";
import EditableBrief from "../components/brief/EditableBrief";
import Checklist from "../components/brief/Checklist";
import QuestionList from "../components/questions/QuestionList";
import ExportBar from "../components/export/ExportBar";
import { PROJECT_TYPE_LABEL } from "../utils/constants";

const SAVE_LABEL = {
  idle: "",
  pending: "Unsaved changes…",
  saving: "Saving…",
  saved: "All changes saved",
  error: "Could not save",
};

function WorkspaceSkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-[5fr_7fr]" aria-busy="true">
      <div className="skeleton-shimmer h-[420px] rounded-card" />
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton-shimmer h-28 rounded-card" />
        ))}
      </div>
    </div>
  );
}

export default function WorkspacePage() {
  const { id } = useParams();
  const location = useLocation();
  const seeded = location.state?.brief?.id === id ? location.state.brief : null;

  const [brief, setBrief] = useState(seeded);
  const [questions, setQuestions] = useState(seeded?.client_questions || []);
  const [loading, setLoading] = useState(!seeded);
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState("audit");
  const [activeId, setActiveId] = useState(null);
  const [saveState, setSaveState] = useState("idle");
  const [tick, setTick] = useState(0);

  const dirty = useRef(false);
  const latest = useRef(brief);
  latest.current = brief;

  // Load from the API when we did not arrive straight from /analyze.
  useEffect(() => {
    if (seeded) return;
    let cancelled = false;
    setLoading(true);
    api
      .getBrief(id)
      .then((b) => {
        if (!cancelled) {
          setBrief(b);
          setQuestions(b.client_questions);
          setLoadError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError({ code: e.code, message: e.message });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Debounced autosave. PATCH replaces whole collections, so always send them complete.
  useEffect(() => {
    if (!dirty.current || !brief) return;
    setSaveState("pending");
    const t = setTimeout(async () => {
      dirty.current = false;
      setSaveState("saving");
      try {
        await api.updateBrief(brief.id, {
          editable_brief: brief.editable_brief,
          checklist: brief.checklist,
        });
        setSaveState("saved");
      } catch {
        dirty.current = true;
        setSaveState("error");
      }
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  // Flush an unsaved edit if the user leaves the page.
  useEffect(
    () => () => {
      const b = latest.current;
      if (dirty.current && b)
        api
          .updateBrief(b.id, {
            editable_brief: b.editable_brief,
            checklist: b.checklist,
          })
          .catch(() => {});
    },
    [],
  );

  const edit = useCallback((patch) => {
    setBrief((b) => ({ ...b, ...patch }));
    dirty.current = true;
    setTick((t) => t + 1);
  }, []);

  const sourceItems = useMemo(
    () => (brief ? [...brief.confirmed_items, ...brief.unclear_items] : []),
    [brief],
  );
  const labelFor = useMemo(() => {
    if (!brief) return () => null;
    const all = [
      ...brief.confirmed_items,
      ...brief.unclear_items,
      ...brief.missing_items,
    ];
    return (itemId) => all.find((i) => i.id === itemId)?.label || null;
  }, [brief]);

  const selectItem = (itemId) => {
    setActiveId(itemId);
    setTab("audit");
  };

  if (loading)
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <WorkspaceSkeleton />
      </div>
    );
  if (loadError || !brief) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <ErrorMessage
          error={
            loadError || { code: "NOT_FOUND", message: "Brief not found." }
          }
        />
        <Button
          as={Link}
          to="/"
          variant="glass"
          className="mt-4"
          icon="arrow-left"
        >
          Back to home
        </Button>
      </div>
    );
  }

  const tabs = [
    { value: "audit", label: "Audit", badge: brief.readiness.open_decisions },
    { value: "brief", label: "Editable brief" },
    { value: "questions", label: "Questions", badge: questions.length },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 pb-10 pt-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            as={Link}
            to="/history"
            variant="glass"
            size="sm"
            icon="arrow-left"
          >
            Saved briefs
          </Button>
          <div>
            <h1 className="text-[20px] font-bold leading-tight tracking-tight">
              Scope audit
            </h1>
            <p className="text-[12px] text-muted">
              {PROJECT_TYPE_LABEL[brief.project_type] || "General"} ·{" "}
              {new Date(brief.created_at).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span
            className="flex items-center gap-1.5 text-[12px] text-muted"
            aria-live="polite"
          >
            {saveState === "saved" && <Icon name="check" size={14} />}
            {SAVE_LABEL[saveState]}
            {saveState === "error" && (
              <button
                type="button"
                className="font-semibold text-primary underline"
                onClick={() => setTick((t) => t + 1)}
              >
                Retry
              </button>
            )}
          </span>
          <ReadinessBadge readiness={brief.readiness} />
        </div>
      </div>

      <SplitPane
        left={
          <SourcePane
            text={brief.raw_text}
            items={sourceItems}
            activeId={activeId}
            onSelect={selectItem}
          />
        }
        right={
          <>
            <Segmented
              label="Workspace sections"
              options={tabs}
              value={tab}
              onChange={setTab}
              className="mb-5"
            />
            <div key={tab} className="tab-in">
              {tab === "audit" && (
                <AuditPanel
                  brief={brief}
                  activeId={activeId}
                  onSelect={setActiveId}
                />
              )}
              {tab === "brief" && (
                <>
                  <EditableBrief
                    brief={brief.editable_brief}
                    onChange={(editable_brief) => edit({ editable_brief })}
                  />
                  <Checklist
                    items={brief.checklist}
                    onChange={(checklist) => edit({ checklist })}
                  />
                </>
              )}
              {tab === "questions" && (
                <QuestionList
                  questions={questions}
                  onChange={setQuestions}
                  labelFor={labelFor}
                />
              )}
            </div>
            <ExportBar brief={brief} questions={questions} />
          </>
        }
      />
    </div>
  );
}
