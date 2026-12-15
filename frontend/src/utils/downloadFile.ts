// Shared by every "download as Markdown/JSON/CSV" action (incident export,
// health export, services-as-code export) -- one Blob + object-URL + a
// synthetic anchor click, so each caller doesn't re-invent it.
export function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
