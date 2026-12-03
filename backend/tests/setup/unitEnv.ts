// env.ts validates eagerly at import time, and pure functions under test (e.g.
// signToken) still import it -- so unit tests need a minimal, valid-looking
// environment even though no real connection is ever made.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "unit-test-only-secret-not-for-real-use-32c";
process.env.DATABASE_URL = "mysql://unused:unused@localhost:3306/unused";
process.env.PORT = "4000";
process.env.CLIENT_URL = "http://localhost:5173";
