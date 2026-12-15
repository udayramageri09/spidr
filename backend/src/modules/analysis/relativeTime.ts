// Human-readable relative time for ActivityLog evidence lines
// (10-analysis-spec.md §9). Deliberately coarse-grained (minutes/hours/days)
// -- an incident responder needs "recently" vs "a while ago," not a precise
// duration.
export function formatRelativeTime(date: Date): string {
  const diffMinutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (diffMinutes < 1) return "less than a minute ago";
  if (diffMinutes < 60) return `${diffMinutes} minute(s) ago`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} hour(s) ago`;
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays} day(s) ago`;
}
