# M12 Manual Verification Script — Foundation (Metadata, Activity, Demo, Services-as-Code)

M12 is backend-only (no frontend UI was built for any of these four features this milestone — see `docs/IMPLEMENTATION_TRACKER.md`), so this is an API-level script (curl), not a browser click-through. Run the backend first: `cd backend && npm run dev` (default `http://localhost:4000`). Replace `$TOKEN`/`$WORKSPACE_ID`/`$SERVICE_ID` with real values as you go — each step says where to get them.

## 1. Service metadata

1. Register and log in (existing M2 flow) to get `$TOKEN`. Create a TEAM workspace and a domain the normal way (`POST /api/workspaces`, `POST /api/domains`), note `$DOMAIN_ID`.
2. Create a service with full metadata:
   ```
   curl -s -X POST http://localhost:4000/api/services \
     -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
     -d '{"domainId":'$DOMAIN_ID',"name":"Auth Service","type":"API","tier":"CRITICAL","description":"Issues tokens.","onCallContact":"you@example.com","repoUrl":"https://github.com/you/auth"}'
   ```
   Confirm the response echoes all five fields back, and note the returned `id` as `$SERVICE_ID`.
3. Create a second service with **no** metadata (`{"domainId":...,"name":"Bare Service"}`). Confirm `type`/`tier`/`description`/`onCallContact`/`repoUrl` all come back `null` — pre-M12 services behave identically.
4. `PATCH /api/services/$SERVICE_ID` with `{"tier":"LOW"}` only. Confirm the response shows `tier: "LOW"` and every other field (including `name`) unchanged.
5. Try `POST /api/services` with `"repoUrl":"not-a-url"`. Confirm `400 VALIDATION_ERROR`.

## 2. Change history

6. `GET /api/workspaces/$WORKSPACE_ID/activity` with `$TOKEN`. Confirm it lists, newest first: the "Bare Service" creation, then the "Auth Service" tier update, then the "Auth Service" creation — three entries, each with `actorName` matching your own registered name.
7. Create a dependency between the two services (`POST /api/dependencies`), then delete it (`DELETE /api/dependencies/:id`). Re-run step 6's `GET` — confirm two new entries on top: `DELETED:DEPENDENCY` then `CREATED:DEPENDENCY`, each `entityName` reading `"Auth Service -> Bare Service"` (or whichever direction you created).
8. Add `?limit=2` to step 6's request. Confirm exactly 2 entries and a non-null `nextBefore`. Re-request with `&before=<that value>`; confirm you get the next 2 entries with no overlap with the first page.
9. As a second, unrelated user (register a fresh account, join nothing), call the same `GET .../activity` URL. Confirm `404`, not `403` — matching every other workspace-scoped read's non-member rule.

## 3. Demo mode

10. With no `Authorization` header at all:
    ```
    curl -s -X POST http://localhost:4000/api/demo/session -H "Content-Type: application/json" -d '{}'
    ```
    Confirm `201`, a `token`, a `workspaceId`, and `"template":"ecommerce"`.
11. Use that `token` to `GET /api/workspaces/$that_workspaceId/graph`. Confirm 14 services across 4 domains (Platform/Catalog/Orders/Payments), and that `Auth Service` is depended on by several others (the deliberate single point of failure).
12. Generate an impact report for `Auth Service` failing (`POST /api/workspaces/$that_workspaceId/impact-report` with `{"rootServiceId": <Auth Service's id>}`). Confirm a large blast radius (most of the other 13 services affected) and `severity: "CRITICAL"`.
13. Repeat step 10 with `{"template":"ridehailing"}`. Confirm 12 services across 6 domains, and that `Matching Service` and `Driver Location Service` depend on each other (the deliberate cycle) — the impact report for either one should still return cleanly (no infinite loop, no duplicate-counted services).
14. Try using the e-commerce demo token (step 10) to read the ride-hailing session's workspace id (step 13). Confirm `404`.
15. Call step 10 six times in under an hour. Confirm the 6th response is `429` (rate limit: 5/hour — `middleware/rateLimit.ts`'s `demoLimiter`).

## 4. Services-as-code

16. Preview an import against your own TEAM workspace (`$WORKSPACE_ID`, `$TOKEN` from an OWNER/LEAD):
    ```
    curl -s -X POST http://localhost:4000/api/workspaces/$WORKSPACE_ID/import/preview \
      -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
      -d '{"format":"spidr-yaml","content":"version: 1\ndomains:\n  - name: Checkout\n    services:\n      - name: Checkout API\n        type: API\n        dependsOn:\n          - Payment Gateway\n      - name: Payment Gateway\n        type: EXTERNAL\n"}'
    ```
    Confirm `valid: true` and a `summary` showing 1 domain / 2 services / 1 dependency to create. Confirm nothing was actually written: `GET /api/services?workspaceId=$WORKSPACE_ID` still shows only what existed before this step.
17. Repeat step 16 but change `dependsOn` to reference `Nonexistent Service`. Confirm `valid: false` and an `errors[0]` with a real `line`/`column` pointing at that `dependsOn` entry.
18. `POST .../import/apply` with step 16's original (valid) body. Confirm `201` and `{"domainsCreated":1,"servicesCreated":2,"dependenciesCreated":1}`. Confirm `GET /api/services?workspaceId=$WORKSPACE_ID` now includes "Checkout API" and "Payment Gateway". Confirm `GET .../activity` shows new `CREATED` entries for both.
19. Re-run step 18's exact same `apply` call again. Confirm `409` (the names now already exist) and nothing duplicated.
20. Save a small `docker-compose.yml` (`services: { web: { depends_on: [db] }, db: {} }`) and preview it with `{"format":"docker-compose","content":"<file contents>","targetDomainName":"Compose Import"}`. Confirm it resolves `web`/`db` into one new domain named "Compose Import".
21. `GET /api/workspaces/$WORKSPACE_ID/export`. Confirm the returned `yaml` includes every domain/service you've created so far, with metadata fields present where set. Save that YAML, create a brand-new empty workspace, and `apply` the saved YAML against it — confirm the new workspace ends up with the same domains/services/dependencies (new ids, same shape).
22. As a plain DEVELOPER (not OWNER/LEAD) of `$WORKSPACE_ID`, repeat step 16. Confirm `403` — import is workspace-level OWNER/LEAD only, unlike most reads.
