import type { ActivityAction, ActivityEntityType, Prisma, PrismaClient } from "@prisma/client";
import prisma from "../../config/prisma";
import type { ListActivityQuery } from "./validators";

// Accepts either the shared client or a $transaction callback's `tx` --
// every call site that changes a Service/Dependency row writes its log entry
// in the SAME transaction as that change (decision B18: an audit trail is
// only trustworthy if it can never silently diverge from what it describes).
type TxClient = Pick<PrismaClient, "activityLog" | "user">;

export interface RecordActivityInput {
  workspaceId: number;
  actorId: number;
  action: ActivityAction;
  entityType: ActivityEntityType;
  entityId: number;
  entityName: string;
}

// actorName is captured here, not passed in by every call site, so there is
// exactly one place that decides what a snapshot looks like.
export async function recordActivity(tx: TxClient, input: RecordActivityInput): Promise<void> {
  const actor = await tx.user.findUnique({ where: { id: input.actorId }, select: { name: true } });
  await tx.activityLog.create({
    data: {
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      actorName: actor?.name ?? "Unknown",
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      entityName: input.entityName,
    },
  });
}

export interface PublicActivityEntry {
  id: number;
  actorId: number | null;
  actorName: string;
  action: ActivityAction;
  entityType: ActivityEntityType;
  entityId: number;
  entityName: string;
  createdAt: Date;
}

export interface ActivityPage {
  entries: PublicActivityEntry[];
  nextBefore: number | null; // pass back as `before` to fetch the next, older page; null when exhausted
}

// Cursor pagination on `id` (decision B18's narrow exception to A7): newest
// first, `before` excludes everything with id >= the given cursor so a page
// boundary is stable even as new entries keep being appended between reads.
export async function listActivity(workspaceId: number, query: ListActivityQuery): Promise<ActivityPage> {
  const where: Prisma.ActivityLogWhereInput = {
    workspaceId,
    ...(query.before !== undefined ? { id: { lt: query.before } } : {}),
    // M14: optional, backward-compatible filter -- the service detail
    // drawer asks for one service's own history instead of fetching the
    // whole workspace feed and filtering client-side, which would defeat
    // the point of this endpoint's own cursor pagination (decision B18/A7).
    ...(query.entityType !== undefined ? { entityType: query.entityType } : {}),
    ...(query.entityId !== undefined ? { entityId: query.entityId } : {}),
  };

  const rows = await prisma.activityLog.findMany({
    where,
    orderBy: { id: "desc" },
    take: query.limit + 1,
  });

  const hasMore = rows.length > query.limit;
  const entries = (hasMore ? rows.slice(0, query.limit) : rows).map((row) => ({
    id: row.id,
    actorId: row.actorId,
    actorName: row.actorName,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    entityName: row.entityName,
    createdAt: row.createdAt,
  }));

  return { entries, nextBefore: hasMore ? entries[entries.length - 1]!.id : null };
}
