import { config } from "dotenv";

// Loaded directly (not via the dotenv-cli wrapper) since this runs inside the
// Vitest process itself, before any test file's imports execute.
config({ path: ".env.test" });
