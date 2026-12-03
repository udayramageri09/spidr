import { PrismaClient } from "@prisma/client";

declare global {
  var prismaGlobal: PrismaClient | undefined;
}

// `tsx watch` re-executes this module on every file save. Without caching the client
// on `globalThis`, each save would open a fresh PrismaClient (and a fresh MySQL
// connection pool) without closing the old one, eventually exhausting MySQL's
// max_connections during normal local development.
const prisma = globalThis.prismaGlobal ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.prismaGlobal = prisma;
}

export default prisma;
