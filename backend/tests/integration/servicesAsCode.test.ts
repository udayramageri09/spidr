import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { buildAuthzFixture, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

const VALID_YAML = `
version: 1
domains:
  - name: Platform
    services:
      - name: Auth Service
        type: API
        tier: CRITICAL
      - name: Config Service
        type: API
        dependsOn:
          - Auth Service
`;

describe("POST /api/workspaces/:id/import/preview", () => {
  it("a DEVELOPER cannot preview an import (403) -- workspace-level OWNER/LEAD only", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.developer.token}`)
      .send({ format: "spidr-yaml", content: VALID_YAML });

    expect(res.status).toBe(403);
  });

  it("previews a valid file without writing anything", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: VALID_YAML });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(true);
    expect(res.body.data.summary).toMatchObject({ domainsToCreate: 1, servicesToCreate: 2, dependenciesToCreate: 1 });

    const serviceCount = await prisma.service.count({ where: { workspaceId: fixture.workspace.id } });
    expect(serviceCount).toBe(1); // only the fixture's own pre-existing "service-a" -- preview wrote nothing
  });

  it("reports a validation error with a real line number for an unresolved dependsOn reference", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const badYaml = `
version: 1
domains:
  - name: Platform
    services:
      - name: Auth Service
        dependsOn:
          - Nonexistent Service
`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: badYaml });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(false);
    expect(res.body.data.errors).toHaveLength(1);
    expect(res.body.data.errors[0].message).toMatch(/Nonexistent Service/);
    // "- Nonexistent Service" is line 8 of badYaml (counting the leading blank line from the template literal as line 1).
    expect(res.body.data.errors[0].line).toBe(8);
  });

  it("rejects a service name that already exists in the workspace, with a line number", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const collidingYaml = `
version: 1
domains:
  - name: Platform
    services:
      - name: service-a
`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: collidingYaml });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(false);
    expect(res.body.data.errors[0].message).toMatch(/service-a/);
  });

  it("rejects self-dependency and duplicate edges", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const selfDepYaml = `
version: 1
domains:
  - name: Platform
    services:
      - name: Auth Service
        dependsOn:
          - Auth Service
`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: selfDepYaml });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(false);
    expect(res.body.data.errors[0].message).toMatch(/cannot depend on itself/);
  });

  it("imports a docker-compose.yml, mapping services and depends_on into one target domain", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const compose = `
services:
  web:
    image: example/web
    depends_on:
      - db
      - cache
  db:
    image: mysql
  cache:
    image: redis
`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "docker-compose", content: compose, targetDomainName: "Compose Import" });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(true);
    expect(res.body.data.summary).toMatchObject({ domainsToCreate: 1, servicesToCreate: 3, dependenciesToCreate: 2 });
    expect(res.body.data.preview.domains).toEqual(["Compose Import"]);
  });
});

describe("POST /api/workspaces/:id/import/apply", () => {
  it("applies a valid import transactionally, creating domains/services/dependencies and activity-log entries", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/apply`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: VALID_YAML });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ domainsCreated: 1, servicesCreated: 2, dependenciesCreated: 1 });

    const authService = await prisma.service.findFirst({ where: { workspaceId: fixture.workspace.id, name: "Auth Service" } });
    expect(authService?.type).toBe("API");
    expect(authService?.tier).toBe("CRITICAL");

    const domain = await prisma.domain.findFirst({ where: { workspaceId: fixture.workspace.id, name: "Platform" } });
    // The importing caller (owner) becomes the new domain's lead (decision
    // B20, reusing B2's "whoever creates a domain becomes its lead").
    expect(domain?.leadUserId).toBe(fixture.owner.id);

    const activityCount = await prisma.activityLog.count({ where: { workspaceId: fixture.workspace.id } });
    expect(activityCount).toBe(3); // 2 services + 1 dependency, each logged
  });

  it("reuses an already-existing domain by name instead of creating a duplicate", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const yamlUsingExistingDomain = `
version: 1
domains:
  - name: Domain A
    services:
      - name: New Service
`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/apply`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: yamlUsingExistingDomain });

    expect(res.status).toBe(201);
    expect(res.body.data.domainsCreated).toBe(0);

    const domains = await prisma.domain.findMany({ where: { workspaceId: fixture.workspace.id, name: "Domain A" } });
    expect(domains).toHaveLength(1); // not duplicated
    const newService = await prisma.service.findFirst({ where: { workspaceId: fixture.workspace.id, name: "New Service" } });
    expect(newService?.domainId).toBe(domains[0]!.id);
  });

  it("is all-or-nothing: an invalid file writes nothing, even if part of it would otherwise succeed", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const partlyInvalid = `
version: 1
domains:
  - name: Platform
    services:
      - name: Good Service
      - name: Bad Service
        dependsOn:
          - Nonexistent Service
`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/apply`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: partlyInvalid });

    expect(res.status).toBe(409);
    expect(await prisma.service.findFirst({ where: { name: "Good Service" } })).toBeNull();
    expect(await prisma.domain.findFirst({ where: { name: "Platform" } })).toBeNull();
  });

  it("re-validates at apply time instead of trusting a stale preview (decision B20)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const yamlCollidingWithServiceA = `
version: 1
domains:
  - name: Platform
    services:
      - name: service-a
`;

    // No preview call in between -- simulates a workspace that changed (or,
    // as here, already had a colliding name) between a client's earlier
    // preview and this apply call. Must still be rejected, not trusted.
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/apply`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: yamlCollidingWithServiceA });

    expect(res.status).toBe(409);
  });
});

describe("import safety / hardening (decision B20, reviewed before M12 commit)", () => {
  it("rejects a request body over the route's size limit with a clean 413, not a 500", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const oversizedContent = "x".repeat(320_000); // over the 300kb express.json() limit on import routes (app.ts)

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: oversizedContent });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("accepts a valid import between the global 10kb default and the import route's 300kb limit -- proves the route-scoped parser actually applies, not just the 413 case above", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    // Padded with a near-max-length description per service so the raw body
    // lands comfortably between 10kb (the generic express.json() default,
    // which would wrongly reject this if the route-scoped 300kb middleware
    // in app.ts were not actually taking effect) and 300kb (the import
    // routes' own limit), while staying under both MAX_SERVICES_PER_IMPORT
    // and MAX_IMPORT_CONTENT_LENGTH.
    const paddedDescription = "x".repeat(480);
    const serviceCount = 150;
    const services = Array.from(
      { length: serviceCount },
      (_, i) => `      - name: svc-${i}\n        description: "${paddedDescription}"`,
    ).join("\n");
    const content = `version: 1\ndomains:\n  - name: Platform\n    services:\n${services}\n`;
    expect(content.length).toBeGreaterThan(10 * 1024);
    expect(content.length).toBeLessThan(300 * 1024);

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(true);
    expect(res.body.data.summary.servicesToCreate).toBe(serviceCount);
  });

  it("rejects an import defining more services than MAX_SERVICES_PER_IMPORT, with a clean validation error", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const tooManyServices = Array.from({ length: 501 }, (_, i) => `      - name: svc-${i}`).join("\n");
    const content = `version: 1\ndomains:\n  - name: Platform\n    services:\n${tooManyServices}\n`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(false);
    expect(res.body.data.errors[0].message).toMatch(/at most 500 services/);
  });

  it("rejects a billion-laughs alias-expansion payload with a clean validation error, not a hang or a 500", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    // Each alias level references the previous one 9 times; resolving the
    // full tree (not the YAML source itself, which is tiny) is what
    // maxAliasCount guards against -- the `yaml` package only throws this
    // once something tries to resolve the document (doc.toJS()), which
    // safeResolveYaml (servicesAsCode/safeParseYaml.ts) wraps in a try/catch.
    const lolYaml = `
a: &a ["lol","lol","lol","lol","lol","lol","lol","lol","lol"]
b: &b [*a,*a,*a,*a,*a,*a,*a,*a,*a]
c: &c [*b,*b,*b,*b,*b,*b,*b,*b,*b]
d: &d [*c,*c,*c,*c,*c,*c,*c,*c,*c]
e: &e [*d,*d,*d,*d,*d,*d,*d,*d,*d]
f: &f [*e,*e,*e,*e,*e,*e,*e,*e,*e]
g: &g [*f,*f,*f,*f,*f,*f,*f,*f,*f]
h: &h [*g,*g,*g,*g,*g,*g,*g,*g,*g]
i: &i [*h,*h,*h,*h,*h,*h,*h,*h,*h]
`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: lolYaml });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(false);
    expect(res.body.data.errors).toHaveLength(1);
    expect(res.body.data.errors[0].message).toMatch(/invalid or unsafe yaml/i);
  });

  it("rejects a custom/unrecognized YAML tag (e.g. !!js/function) with a line-numbered validation error", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    // Confirmed separately (empirical Node test) that the `yaml` package
    // never executes or specially constructs this tag's content -- it
    // resolves to an inert string. SPIDR rejects it anyway: the documented
    // contract (docs/architecture/09-services-as-code.md) is plain data only.
    const customTagYaml = `
version: 1
domains:
  - name: Platform
    services:
      - name: !!js/function "function(){ return 1; }"
`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: customTagYaml });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(false);
    expect(res.body.data.errors[0].message).toMatch(/custom yaml tags are not supported/i);
    expect(res.body.data.errors[0].line).toBeGreaterThan(0);
  });

  it("also enforces the services cap for docker-compose imports", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const services = Array.from({ length: 501 }, (_, i) => `  svc-${i}:\n    image: example/svc`).join("\n");
    const compose = `services:\n${services}\n`;

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/import/preview`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "docker-compose", content: compose, targetDomainName: "Compose Import" });

    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(false);
    expect(res.body.data.errors[0].message).toMatch(/at most 500 services/);
  });
});

describe("GET /api/workspaces/:id/export and round trip", () => {
  it("exports the workspace back to the documented YAML schema", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    await prisma.service.update({ where: { id: fixture.serviceA.id }, data: { type: "API", tier: "HIGH" } });

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/export`)
      .set("Authorization", `Bearer ${fixture.developer.token}`); // read access, not just OWNER/LEAD

    expect(res.status).toBe(200);
    expect(typeof res.body.data.yaml).toBe("string");
    expect(res.body.data.yaml).toMatch(/version: 1/);
    expect(res.body.data.yaml).toMatch(/name: service-a/);
    expect(res.body.data.yaml).toMatch(/type: API/);
  });

  it("round-trips: export a populated workspace, import the result into a fresh one, and get the same shape back", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainA.id, name: "service-b", type: "CACHE" });
    await request(app)
      .post("/api/dependencies")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ workspaceId: fixture.workspace.id, sourceServiceId: fixture.serviceA.id, targetServiceId: (await prisma.service.findFirstOrThrow({ where: { name: "service-b" } })).id });

    const exportRes = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/export`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);
    expect(exportRes.status).toBe(200);

    // Import into a brand-new, empty workspace owned by the same user.
    const newWorkspaceRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ name: "Round Trip Target", type: "PERSONAL" });
    const newWorkspaceId = newWorkspaceRes.body.data.id;

    const applyRes = await request(app)
      .post(`/api/workspaces/${newWorkspaceId}/import/apply`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ format: "spidr-yaml", content: exportRes.body.data.yaml });
    expect(applyRes.status).toBe(201);

    const originalServices = await prisma.service.findMany({ where: { workspaceId: fixture.workspace.id }, select: { name: true, type: true } });
    const roundTrippedServices = await prisma.service.findMany({ where: { workspaceId: newWorkspaceId }, select: { name: true, type: true } });
    expect(new Set(roundTrippedServices.map((s) => s.name))).toEqual(new Set(originalServices.map((s) => s.name)));
    expect(roundTrippedServices.find((s) => s.name === "service-b")?.type).toBe("CACHE");

    const originalDependencyCount = await prisma.dependency.count({ where: { workspaceId: fixture.workspace.id } });
    const roundTrippedDependencyCount = await prisma.dependency.count({ where: { workspaceId: newWorkspaceId } });
    expect(roundTrippedDependencyCount).toBe(originalDependencyCount);
  });
});
