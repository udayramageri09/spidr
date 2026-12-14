import { LineCounter, parseDocument, type Document } from "yaml";
import type { ImportValidationError } from "./types";
import { MAX_ALIAS_COUNT } from "./limits";

export interface SafeParseResult {
  doc: Document | null;
  lineCounter: LineCounter;
  errors: ImportValidationError[];
}

// Centralizes every "can this input hurt the process" concern so both
// spidrYaml.ts and dockerCompose.ts apply it identically (decision B20):
//  - maxAliasCount bounds alias/anchor expansion ("billion laughs"). The
//    `yaml` package only resolves (and only throws) this check inside
//    toJS(), not parseDocument() -- empirically confirmed -- so the throw
//    must be caught here, not left to propagate as an unhandled 500.
//  - doc.warnings carries "Unresolved tag" entries for any tag the default
//    schema doesn't recognise (e.g. `!!js/function`). The library never
//    executes or specially constructs these -- confirmed they resolve to an
//    inert scalar string -- but SPIDR's contract is "plain data only", so an
//    unrecognised tag is rejected explicitly here rather than silently
//    accepted as a stringified surprise.
export function safeParseYaml(content: string): SafeParseResult {
  const lineCounter = new LineCounter();
  const doc = parseDocument(content, { lineCounter });

  if (doc.errors.length > 0) {
    const errors = doc.errors.map((e) => {
      const pos = lineCounter.linePos(e.pos[0]);
      return { line: pos.line, column: pos.col, message: e.message };
    });
    return { doc: null, lineCounter, errors };
  }

  const tagWarnings = doc.warnings.filter((w) => /unresolved tag/i.test(w.message));
  if (tagWarnings.length > 0) {
    const errors = tagWarnings.map((w) => {
      const pos = lineCounter.linePos(w.pos[0]);
      return { line: pos.line, column: pos.col, message: "Custom YAML tags are not supported; only plain data is allowed" };
    });
    return { doc: null, lineCounter, errors };
  }

  return { doc, lineCounter, errors: [] };
}

// maxAliasCount is a ToJSOptions field, not a ParseOptions one -- the
// resource-exhaustion check it controls only runs (and only throws) here,
// at resolution time, not inside parseDocument above.
export function safeResolveYaml(doc: Document): { value: unknown; error: ImportValidationError | null } {
  try {
    return { value: doc.toJS({ mapAsMap: false, maxAliasCount: MAX_ALIAS_COUNT }), error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to resolve YAML document";
    return { value: null, error: { line: 1, column: 1, message: `Invalid or unsafe YAML: ${message}` } };
  }
}
