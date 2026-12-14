// Decision B20 (docs/architecture/08-decision-log.md) scoped these to the
// import path specifically -- they bound the cost of one import's parse and
// its transactional write, independent of normal per-workspace growth.

// Matches the route-specific body-size limit in app.ts; kept here so the
// zod `content` max (validators.ts) and that body limit stay in lockstep.
export const MAX_IMPORT_CONTENT_LENGTH = 100_000;

// Resolved at `.toJS()` time by the `yaml` package, not at parse time. 50
// permits legitimate flat/repeated alias reuse (e.g. Compose's `<<: *common`
// merge key, reused any number of times) while still rejecting the
// exponential/nested alias chains a "billion laughs" attack depends on.
export const MAX_ALIAS_COUNT = 50;

export const MAX_DOMAINS_PER_IMPORT = 50;
export const MAX_SERVICES_PER_IMPORT = 500;
export const MAX_DEPENDENCIES_PER_IMPORT = 2000;
