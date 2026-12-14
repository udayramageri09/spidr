import type { ServiceTier, ServiceType } from "@prisma/client";

// Two fixed, hand-designed seed graphs for POST /api/demo/session (decision B19).
// Each is deliberately built with >=1 cycle and >=1 single point of failure
// (CLAUDE.md §7 asks the project to exercise both cases, not just the easy
// acyclic/no-SPOF one) so a fresh demo session has something interesting to
// run blast-radius analysis against immediately, with no manual setup.

export interface TemplateServiceDef {
  name: string;
  type: ServiceType;
  tier: ServiceTier;
  description: string;
  onCallContact: string;
  repoUrl: string;
}

export interface TemplateDomainDef {
  name: string;
  services: TemplateServiceDef[];
}

export interface TemplateEdgeDef {
  source: string; // service name, unique within the template
  target: string;
}

export interface TemplateDef {
  key: "ecommerce" | "ridehailing";
  label: string;
  workspaceName: string;
  domains: TemplateDomainDef[];
  dependencies: TemplateEdgeDef[];
}

// --- E-commerce: 14 services across 4 domains ---
// SPOF: Auth Service (5 direct dependents: Catalog API, Search Service,
// Inventory Service, Order API, Payment API).
// Cycle: Order API <-> Notification Service (Order API calls Notification to
// send a confirmation; Notification calls back into Order API to fetch the
// order's details for that confirmation -- a realistic accidental cycle from
// two synchronous calls, not a contrived one).
const ecommerce: TemplateDef = {
  key: "ecommerce",
  label: "E-commerce (14 services, 4 domains)",
  workspaceName: "Demo: E-commerce Platform",
  domains: [
    {
      name: "Platform",
      services: [
        {
          name: "Auth Service",
          type: "API",
          tier: "CRITICAL",
          description: "Issues and validates session tokens for every other service.",
          onCallContact: "platform-oncall@example.com",
          repoUrl: "https://github.com/example-org/auth-service",
        },
        {
          name: "Config Service",
          type: "API",
          tier: "HIGH",
          description: "Centralized runtime configuration and feature flags.",
          onCallContact: "platform-oncall@example.com",
          repoUrl: "https://github.com/example-org/config-service",
        },
        {
          name: "Notification Service",
          type: "WORKER",
          tier: "MEDIUM",
          description: "Sends order confirmation and shipping emails/SMS.",
          onCallContact: "platform-oncall@example.com",
          repoUrl: "https://github.com/example-org/notification-service",
        },
      ],
    },
    {
      name: "Catalog",
      services: [
        {
          name: "Catalog API",
          type: "API",
          tier: "HIGH",
          description: "Product catalog browsing and detail pages.",
          onCallContact: "catalog-oncall@example.com",
          repoUrl: "https://github.com/example-org/catalog-api",
        },
        {
          name: "Search Service",
          type: "API",
          tier: "MEDIUM",
          description: "Full-text product search.",
          onCallContact: "catalog-oncall@example.com",
          repoUrl: "https://github.com/example-org/search-service",
        },
        {
          name: "Inventory Service",
          type: "API",
          tier: "HIGH",
          description: "Tracks stock levels per SKU.",
          onCallContact: "catalog-oncall@example.com",
          repoUrl: "https://github.com/example-org/inventory-service",
        },
        {
          name: "Catalog DB",
          type: "DATABASE",
          tier: "HIGH",
          description: "Primary datastore for product catalog data.",
          onCallContact: "catalog-oncall@example.com",
          repoUrl: "https://github.com/example-org/catalog-db",
        },
      ],
    },
    {
      name: "Orders",
      services: [
        {
          name: "Order API",
          type: "API",
          tier: "CRITICAL",
          description: "Accepts and manages customer orders.",
          onCallContact: "orders-oncall@example.com",
          repoUrl: "https://github.com/example-org/order-api",
        },
        {
          name: "Order Worker",
          type: "WORKER",
          tier: "HIGH",
          description: "Processes asynchronous order-fulfillment jobs.",
          onCallContact: "orders-oncall@example.com",
          repoUrl: "https://github.com/example-org/order-worker",
        },
        {
          name: "Order DB",
          type: "DATABASE",
          tier: "CRITICAL",
          description: "Primary datastore for orders.",
          onCallContact: "orders-oncall@example.com",
          repoUrl: "https://github.com/example-org/order-db",
        },
        {
          name: "Order Queue",
          type: "QUEUE",
          tier: "MEDIUM",
          description: "Message queue carrying order lifecycle events.",
          onCallContact: "orders-oncall@example.com",
          repoUrl: "https://github.com/example-org/order-queue",
        },
      ],
    },
    {
      name: "Payments",
      services: [
        {
          name: "Payment API",
          type: "API",
          tier: "CRITICAL",
          description: "Processes payment authorizations and captures.",
          onCallContact: "payments-oncall@example.com",
          repoUrl: "https://github.com/example-org/payment-api",
        },
        {
          name: "Payment Gateway Adapter",
          type: "EXTERNAL",
          tier: "HIGH",
          description: "Adapter to the third-party payment gateway.",
          onCallContact: "payments-oncall@example.com",
          repoUrl: "https://github.com/example-org/payment-gateway-adapter",
        },
        {
          name: "Ledger DB",
          type: "DATABASE",
          tier: "CRITICAL",
          description: "Financial ledger of all transactions.",
          onCallContact: "payments-oncall@example.com",
          repoUrl: "https://github.com/example-org/ledger-db",
        },
      ],
    },
  ],
  dependencies: [
    { source: "Auth Service", target: "Config Service" },
    { source: "Catalog API", target: "Catalog DB" },
    { source: "Catalog API", target: "Auth Service" },
    { source: "Search Service", target: "Catalog DB" },
    { source: "Search Service", target: "Auth Service" },
    { source: "Inventory Service", target: "Catalog DB" },
    { source: "Inventory Service", target: "Auth Service" },
    { source: "Order API", target: "Auth Service" },
    { source: "Order API", target: "Order DB" },
    { source: "Order API", target: "Inventory Service" },
    { source: "Order API", target: "Payment API" },
    { source: "Order API", target: "Notification Service" },
    { source: "Notification Service", target: "Order API" }, // cycle
    { source: "Order Worker", target: "Order Queue" },
    { source: "Order Worker", target: "Order DB" },
    { source: "Order Worker", target: "Notification Service" },
    { source: "Payment API", target: "Payment Gateway Adapter" },
    { source: "Payment API", target: "Ledger DB" },
    { source: "Payment API", target: "Auth Service" },
  ],
};

// --- Ride-hailing: 12 services across 6 domains ---
// SPOF: Auth Service (7 direct dependents).
// Cycle: Matching Service <-> Driver Location Service (matching needs live
// driver locations; location service needs the matching outcome to flip a
// driver from "available" to "busy").
const ridehailing: TemplateDef = {
  key: "ridehailing",
  label: "Ride-hailing (12 services, 6 domains)",
  workspaceName: "Demo: Ride-hailing Platform",
  domains: [
    {
      name: "Platform",
      services: [
        {
          name: "Auth Service",
          type: "API",
          tier: "CRITICAL",
          description: "Issues and validates session tokens for every other service.",
          onCallContact: "platform-oncall@example.com",
          repoUrl: "https://github.com/example-org/auth-service",
        },
        {
          name: "Config Service",
          type: "API",
          tier: "HIGH",
          description: "Centralized runtime configuration and feature flags.",
          onCallContact: "platform-oncall@example.com",
          repoUrl: "https://github.com/example-org/config-service",
        },
      ],
    },
    {
      name: "Trips",
      services: [
        {
          name: "Trip API",
          type: "API",
          tier: "CRITICAL",
          description: "Creates and tracks trips from request to drop-off.",
          onCallContact: "trips-oncall@example.com",
          repoUrl: "https://github.com/example-org/trip-api",
        },
        {
          name: "Matching Service",
          type: "WORKER",
          tier: "CRITICAL",
          description: "Matches riders to nearby available drivers.",
          onCallContact: "trips-oncall@example.com",
          repoUrl: "https://github.com/example-org/matching-service",
        },
        {
          name: "Pricing Service",
          type: "API",
          tier: "HIGH",
          description: "Computes fare estimates and surge pricing.",
          onCallContact: "trips-oncall@example.com",
          repoUrl: "https://github.com/example-org/pricing-service",
        },
      ],
    },
    {
      name: "Drivers",
      services: [
        {
          name: "Driver API",
          type: "API",
          tier: "HIGH",
          description: "Driver onboarding, status, and availability.",
          onCallContact: "drivers-oncall@example.com",
          repoUrl: "https://github.com/example-org/driver-api",
        },
        {
          name: "Driver Location Service",
          type: "API",
          tier: "HIGH",
          description: "Tracks live driver GPS locations.",
          onCallContact: "drivers-oncall@example.com",
          repoUrl: "https://github.com/example-org/driver-location-service",
        },
      ],
    },
    {
      name: "Riders",
      services: [
        {
          name: "Rider API",
          type: "API",
          tier: "HIGH",
          description: "Rider account and trip-request handling.",
          onCallContact: "riders-oncall@example.com",
          repoUrl: "https://github.com/example-org/rider-api",
        },
        {
          name: "Rider Profile DB",
          type: "DATABASE",
          tier: "MEDIUM",
          description: "Rider profile and preferences datastore.",
          onCallContact: "riders-oncall@example.com",
          repoUrl: "https://github.com/example-org/rider-profile-db",
        },
      ],
    },
    {
      name: "Payments",
      services: [
        {
          name: "Payment API",
          type: "API",
          tier: "CRITICAL",
          description: "Processes trip fare payments.",
          onCallContact: "payments-oncall@example.com",
          repoUrl: "https://github.com/example-org/payment-api",
        },
        {
          name: "Ledger DB",
          type: "DATABASE",
          tier: "CRITICAL",
          description: "Financial ledger of all trip transactions.",
          onCallContact: "payments-oncall@example.com",
          repoUrl: "https://github.com/example-org/ledger-db",
        },
      ],
    },
    {
      name: "Notifications",
      services: [
        {
          name: "Notification Service",
          type: "WORKER",
          tier: "MEDIUM",
          description: "Sends trip-status push notifications.",
          onCallContact: "platform-oncall@example.com",
          repoUrl: "https://github.com/example-org/notification-service",
        },
      ],
    },
  ],
  dependencies: [
    { source: "Trip API", target: "Auth Service" },
    { source: "Trip API", target: "Matching Service" },
    { source: "Trip API", target: "Pricing Service" },
    { source: "Trip API", target: "Payment API" },
    { source: "Matching Service", target: "Driver Location Service" },
    { source: "Driver Location Service", target: "Matching Service" }, // cycle
    { source: "Matching Service", target: "Auth Service" },
    { source: "Driver API", target: "Auth Service" },
    { source: "Driver API", target: "Driver Location Service" },
    { source: "Rider API", target: "Auth Service" },
    { source: "Rider API", target: "Rider Profile DB" },
    { source: "Rider API", target: "Trip API" },
    { source: "Pricing Service", target: "Auth Service" },
    { source: "Payment API", target: "Ledger DB" },
    { source: "Payment API", target: "Auth Service" },
    { source: "Notification Service", target: "Trip API" },
    { source: "Notification Service", target: "Auth Service" },
  ],
};

export const demoTemplates: Record<TemplateDef["key"], TemplateDef> = {
  ecommerce,
  ridehailing,
};

export const DEFAULT_TEMPLATE_KEY: TemplateDef["key"] = "ecommerce";
