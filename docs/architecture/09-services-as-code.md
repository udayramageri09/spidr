# SPIDR — Services-as-Code YAML Schema (M12, decision B20)

This is the schema `POST /api/workspaces/:id/import/preview` and `.../import/apply` parse, and `GET /api/workspaces/:id/export` produces. It is deliberately small: domains, services, and the dependency edges between them — nothing else SPIDR models today.

## Shape

```yaml
version: 1
domains:
  - name: Platform               # required, 1-150 chars, unique within the file
    services:
      - name: Auth Service       # required, 1-150 chars, unique within the file AND within the target workspace
        type: API                # optional: API | DATABASE | CACHE | QUEUE | WORKER | EXTERNAL | FRONTEND
        tier: CRITICAL           # optional: CRITICAL | HIGH | MEDIUM | LOW
        status: ACTIVE           # optional: ACTIVE | INACTIVE (default ACTIVE)
        description: "..."       # optional, <=500 chars
        onCallContact: "..."     # optional, <=255 chars
        repoUrl: "https://..."   # optional, must be a valid URL, <=500 chars
        dependsOn:                # optional, list of service names
          - Config Service        #   may name a service defined anywhere in this file,
                                   #   or one that already exists in the target workspace
      - name: Config Service
  - name: Catalog
    services:
      - name: Catalog API
        dependsOn:
          - Auth Service          # cross-domain references are allowed
```

`dependsOn: [A, B]` on service `X` means `X -> A` and `X -> B` in SPIDR's own convention (`05-graph-algorithm-spec.md`): `X` depends on `A` and `B`.

## Validation rules (checked on both `preview` and `apply`)

1. `version` must be `1` — the only version this server understands today.
2. At least one domain is required.
3. Domain names must be unique within the file.
4. Service names must be unique within the file, and must not already exist in the target workspace (an import never silently overwrites or merges into an existing service — only a new name is accepted).
5. Every `dependsOn` entry must resolve to a service defined in this file or already present in the target workspace. A service cannot depend on itself. The same edge cannot be listed twice.

Every failure above is reported with a `line`/`column` pointing at the specific offending value (or, for a missing field, its closest enclosing entry) — never just "something in this file is wrong."

## `docker-compose.yml` import

`POST .../import/preview` and `.../import/apply` also accept `format: "docker-compose"`. Only two things are read from the file: each top-level key under `services:`, and that service's `depends_on` (either form — a plain name list, or Compose's long-form map with per-dependency options, where only the keys are used). Everything else in the compose file (`image`, `ports`, `environment`, …) is ignored. All imported services land in one domain, named by `targetDomainName` in the request body (default `"Imported"`) — Compose has no concept of a domain, so SPIDR doesn't invent a grouping the source file never expressed. No `type`/`tier`/`description`/etc. is inferred; add it afterward through the normal service-edit API if wanted.

## Preview vs. apply

- `preview` parses and validates only — it never writes to the database, regardless of whether the file is valid.
- `apply` **re-validates from scratch** (it does not trust an earlier `preview` response) and then writes everything in one database transaction: a single invalid row anywhere aborts the whole import, and nothing partially written is left behind.
- Existing domains are matched and reused by name. Any domain the import actually creates gets the importing caller as its lead (the same rule normal domain creation already uses).

## Export

`GET /api/workspaces/:id/export` returns `{ data: { yaml: "<the workspace, in this exact schema>" } }`. Feeding that string straight back into `import/apply` against an empty workspace reproduces the same domains, services (including every metadata field that was set), and dependency edges — this round trip is integration-tested (`backend/tests/integration/servicesAsCode.test.ts`).
