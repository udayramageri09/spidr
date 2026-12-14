import { randomBytes } from "node:crypto";
import prisma from "../../config/prisma";
import { signToken } from "../auth/service";
import { demoTemplates, DEFAULT_TEMPLATE_KEY, type TemplateDef } from "./templates";

// Decision B19: 2 hours, checked by `authenticate` and enforced by lazy
// cleanup rather than a cron/background worker (CLAUDE.md §5 bars that
// infrastructure without a documented requirement -- "clean up on next use"
// is sufficient, since this module's own entry point is the only place that
// needs the cleanup to have already happened).
export const DEMO_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

function isValidTemplateKey(value: string | undefined): value is TemplateDef["key"] {
  return value === "ecommerce" || value === "ridehailing";
}

function demoEmail(): string {
  // Never used to log in with a password (passwordHash is a fixed, unusable
  // placeholder) -- a demo session's only credential is the token this module
  // issues directly. High-entropy suffix, not sequential, so demo accounts
  // can't be enumerated by guessing the next one.
  return `demo-${randomBytes(12).toString("hex")}@spidr.demo`;
}

// Deletes every already-expired demo user and, transactionally, the one
// PERSONAL workspace (and its domains/services/dependencies) each of them
// owns -- the same child-before-parent order deleteWorkspace's PERSONAL
// branch already uses, extended one level further to the owning user, who
// is only reachable for deletion once nothing of theirs still exists
// (Domain.lead -> User and Workspace.owner -> User are both `Restrict`).
export async function cleanupExpiredDemoSessions(): Promise<void> {
  const expiredUsers = await prisma.user.findMany({
    where: { isDemo: true, demoExpiresAt: { lt: new Date() } },
    select: { id: true, ownedWorkspaces: { select: { id: true } } },
  });
  if (expiredUsers.length === 0) {
    return;
  }

  const workspaceIds = expiredUsers.flatMap((u) => u.ownedWorkspaces.map((w) => w.id));
  const userIds = expiredUsers.map((u) => u.id);

  await prisma.$transaction([
    prisma.dependency.deleteMany({ where: { workspaceId: { in: workspaceIds } } }),
    prisma.service.deleteMany({ where: { workspaceId: { in: workspaceIds } } }),
    prisma.domain.deleteMany({ where: { workspaceId: { in: workspaceIds } } }),
    prisma.workspace.deleteMany({ where: { id: { in: workspaceIds } } }),
    prisma.user.deleteMany({ where: { id: { in: userIds } } }),
  ]);
}

export interface DemoSessionResult {
  token: string;
  expiresAt: string;
  workspaceId: number;
  template: TemplateDef["key"];
}

// Shape deliberately mirrors cloneWorkspace (workspaces/service.ts): domains
// then services as sequential `create` (each row's generated id is needed
// immediately to build the next step's name->id map), dependencies as one
// `createMany` (nothing downstream needs their ids). A demo session is
// always a brand-new PERSONAL workspace owned by a brand-new user -- there is
// no existing data of any other user this could ever touch or need to
// reconcile with, which is the actual isolation guarantee, not just a
// convention (workspace-scoped authz means a token for this user can never
// resolve a role in anyone else's workspace, and vice versa).
export async function createDemoSession(requestedTemplate?: string): Promise<DemoSessionResult> {
  await cleanupExpiredDemoSessions();

  const templateKey = isValidTemplateKey(requestedTemplate) ? requestedTemplate : DEFAULT_TEMPLATE_KEY;
  const template = demoTemplates[templateKey];
  const expiresAt = new Date(Date.now() + DEMO_SESSION_TTL_MS);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: "Demo User",
        email: demoEmail(),
        passwordHash: "demo-session-no-password-login",
        isDemo: true,
        demoExpiresAt: expiresAt,
      },
    });

    const workspace = await tx.workspace.create({
      data: { name: template.workspaceName, type: "PERSONAL", ownerId: user.id },
    });

    const domainIdByName = new Map<string, number>();
    for (const domainDef of template.domains) {
      const domain = await tx.domain.create({
        data: { workspaceId: workspace.id, name: domainDef.name, leadUserId: user.id },
      });
      domainIdByName.set(domainDef.name, domain.id);
    }

    const serviceIdByName = new Map<string, number>();
    for (const domainDef of template.domains) {
      const domainId = domainIdByName.get(domainDef.name);
      if (domainId === undefined) {
        continue;
      }
      for (const serviceDef of domainDef.services) {
        const service = await tx.service.create({
          data: {
            workspaceId: workspace.id,
            domainId,
            name: serviceDef.name,
            type: serviceDef.type,
            tier: serviceDef.tier,
            description: serviceDef.description,
            onCallContact: serviceDef.onCallContact,
            repoUrl: serviceDef.repoUrl,
          },
        });
        serviceIdByName.set(serviceDef.name, service.id);
      }
    }

    const edges = template.dependencies
      .map((edge) => ({ sourceId: serviceIdByName.get(edge.source), targetId: serviceIdByName.get(edge.target) }))
      .filter((edge): edge is { sourceId: number; targetId: number } => edge.sourceId !== undefined && edge.targetId !== undefined)
      .map((edge) => ({ workspaceId: workspace.id, sourceId: edge.sourceId, targetId: edge.targetId }));
    if (edges.length > 0) {
      await tx.dependency.createMany({ data: edges });
    }

    return { userId: user.id, tokenVersion: user.tokenVersion, workspaceId: workspace.id };
  });

  const token = signToken({ userId: created.userId, tokenVersion: created.tokenVersion });
  return { token, expiresAt: expiresAt.toISOString(), workspaceId: created.workspaceId, template: templateKey };
}
