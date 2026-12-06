// Two panes on desktop; stacks vertically below lg. The left pane stays pinned while the right scrolls.
export default function SplitPane({ left, right }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      <div className="lg:sticky lg:top-[88px] lg:h-[calc(100dvh-7rem)]">
        {left}
      </div>
      <div className="min-w-0">{right}</div>
    </div>
  );
}
