interface DisruptionNoticeBarProps {
  message: string;
}

// design-brief.md §4: "a red left edge, plain sentence" -- shown only while
// an incident has a result to report; never decorative, never looping
// (the live dot's pulse is the one exception, per §5.1's "live pulse" row).
export function DisruptionNoticeBar({ message }: DisruptionNoticeBarProps) {
  return (
    <div role="status" className="flex items-center gap-3 border-b border-rule bg-surface py-2.5 pl-4 pr-4 sm:pl-6" style={{ borderLeft: "4px solid var(--color-disruption)" }}>
      <span aria-hidden="true" className="spidr-live-pulse h-2 w-2 shrink-0 rounded-pill bg-disruption" />
      <p className="text-sm font-medium text-ink">{message}</p>
    </div>
  );
}
