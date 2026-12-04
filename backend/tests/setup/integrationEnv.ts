import { config } from "dotenv";

// Loaded directly (not via the dotenv-cli wrapper) since this runs inside the
// Vitest process itself, before any test file's imports execute. In CI,
// .env.test doesn't exist -- this call then injects nothing (by design) and CI
// relies entirely on the job-level env vars set in .github/workflows/ci.yml;
// `quiet` suppresses dotenv's own log line so a missing file in CI doesn't
// look like a failure.
config({ path: ".env.test", quiet: true });
