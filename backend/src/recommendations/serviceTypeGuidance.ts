import type { ServiceTypeValue } from "./types";

interface TypeGuidance {
  immediate: string;
  permanent: string;
}

// One short, type-specific clause per ServiceType (10-analysis-spec.md §9) --
// combined with a per-finding-kind base template in rules.ts, so "per finding
// and service type" doesn't require a hand-written rule for every (5 kinds x
// 8 types) combination.
const GUIDANCE: Record<Exclude<ServiceTypeValue, null>, TypeGuidance> = {
  API: {
    immediate: "Check rate limits, timeouts, and circuit breakers on every service that calls it directly.",
    permanent: "Add retries with backoff and a circuit breaker on every caller, and publish a clear SLA for this API.",
  },
  DATABASE: {
    immediate: "Promote a read replica or fail over to a standby instance if one exists.",
    permanent: "Provision a replica/standby and automate failover; review backup and point-in-time-recovery coverage.",
  },
  CACHE: {
    immediate: "Verify the application's cache-bypass fallback path still serves traffic in a degraded, not down, state.",
    permanent: "Ensure every cache read has a safe fallback to the source of truth, and add cache-warming on restart.",
  },
  QUEUE: {
    immediate: "Check consumer backlog depth and the dead-letter queue for stuck messages.",
    permanent: "Add backpressure/autoscaling on consumers and alerting on queue depth.",
  },
  WORKER: {
    immediate: "Check job backlog and retry/backoff policy; pause non-critical job types if the backlog is growing.",
    permanent: "Add idempotent retries, a dead-letter path, and backlog alerting for this worker.",
  },
  EXTERNAL: {
    immediate: "Check the third-party provider's status page and any available SLA/support channel.",
    permanent: "Add a fallback or degraded mode for this dependency and track the provider's SLA against it.",
  },
  FRONTEND: {
    immediate: "Verify the CDN/static-asset fallback is serving a cached version of this surface.",
    permanent: "Add a CDN fallback and a maintenance/degraded UI state for this surface.",
  },
};

const GENERIC_GUIDANCE: TypeGuidance = {
  immediate: "Check logs and recent deploys for this service directly.",
  permanent: "Add health checks, alerting, and a documented runbook for this service.",
};

export function serviceTypeGuidance(serviceType: ServiceTypeValue): TypeGuidance {
  if (serviceType === null) return GENERIC_GUIDANCE;
  return GUIDANCE[serviceType];
}
