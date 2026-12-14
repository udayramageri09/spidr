import type { Document, LineCounter } from "yaml";
import type { ImportValidationError } from "./types";

export interface SourcePosition {
  line: number;
  column: number;
}

// Recovers a source line/column for a value identified by its path into the
// parsed object (e.g. zod's issue.path, or a path built by hand for a
// semantic check zod itself can't express) -- walks the path from longest to
// shortest prefix, since a MISSING field's own node doesn't exist, but its
// closest enclosing node (the service or domain entry) does, and pointing at
// "this service" is still far more useful than "line 1" for every error.
// This is the reason `yaml` (which keeps node position info) was chosen over
// `js-yaml` (which discards it) -- see decision log B20.
export function locateYamlPath(doc: Document, lineCounter: LineCounter, path: Array<string | number>): SourcePosition {
  for (let len = path.length; len >= 0; len--) {
    let node: unknown;
    try {
      node = doc.getIn(path.slice(0, len), true);
    } catch {
      continue;
    }
    if (node && typeof node === "object" && "range" in node) {
      const range = (node as { range?: [number, number, number] }).range;
      if (range) {
        const pos = lineCounter.linePos(range[0]);
        return { line: pos.line, column: pos.col };
      }
    }
  }
  return { line: 1, column: 1 };
}

export function toValidationError(position: SourcePosition, message: string): ImportValidationError {
  return { line: position.line, column: position.column, message };
}
