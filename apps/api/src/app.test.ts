import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";
import { testConfig as config } from "./test-config.js";
import type { Store } from "./store.js";

afterEach(() => vi.restoreAllMocks());

describe("health routes", () => {
  it("reports API health", async () => {
    const app = buildApp(config);
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ service: "api", status: "ok" });
    await app.close();
  });

  it("reports API-to-scanner communication", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ service: "scanner", status: "ok", version: "0.1.0" }), { status: 200 })));
    const app = buildApp(config);
    const response = await app.inject({ method: "GET", url: "/api/v1/status" });
    expect(response.statusCode).toBe(200);
    expect(response.json().scanner).toMatchObject({ service: "scanner", status: "ok" });
    await app.close();
  });

  it("returns a bounded error when the scanner is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unavailable")));
    const app = buildApp(config);
    const response = await app.inject({ method: "GET", url: "/api/v1/status" });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: "scanner_unavailable" });
    await app.close();
  });
});

describe("laboratory proxy", () => {
  const authorization = { authorization: `Bearer ${config.apiAuthToken}` };
  const store = {} as Store;

  it("requires operator authentication", async () => {
    const app = buildApp(config, store);
    expect((await app.inject({ method: "GET", url: "/api/v1/lab/scenarios" })).statusCode).toBe(401);
    await app.close();
  });

  it("runs only a selected predefined scenario", async () => {
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ contractVersion: "lab-trace/v1", scenarioId: "LAB-001-SECURE", outcome: "completed", traces: [] }), { status: 200 }));
    vi.stubGlobal("fetch", request);
    const app = buildApp(config, store);
    const response = await app.inject({ method: "POST", url: "/api/v1/lab/runs", headers: authorization, payload: { scenarioId: "LAB-001-SECURE" } });
    expect(response.statusCode).toBe(200);
    const sent = JSON.parse(request.mock.calls[0]![1].body as string);
    expect(sent).toMatchObject({ scenario_id: "LAB-001-SECURE" });
    expect(sent.run_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent.actions).toBeUndefined();
    await app.close();
  });

  it("rejects caller-supplied actions and malformed scenario identifiers", async () => {
    const app = buildApp(config, store);
    const response = await app.inject({ method: "POST", url: "/api/v1/lab/runs", headers: authorization, payload: { scenarioId: "../escape", actions: [{ tool: "shell" }] } });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

describe("fixture discovery", () => {
  const authorization = { authorization: `Bearer ${config.apiAuthToken}` };
  const store = {} as Store;
  it("requires authentication and returns only scanner-approved safe metadata", async () => {
    const catalog = [{ fixtureRef: "lab://secure-agent", displayName: "Secure AI Agent", description: "Secure fixture", fixtureType: "secure", supportedModes: ["deterministic", "adaptive", "hybrid"] }];
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(catalog), { status: 200 }))));
    const app = buildApp(config, store);
    expect((await app.inject({ method: "GET", url: "/api/v1/fixtures" })).statusCode).toBe(401);
    const response = await app.inject({ method: "GET", url: "/api/v1/fixtures", headers: authorization });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(catalog);
    await app.close();
  });

  it("returns an actionable bounded error when registry retrieval fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const app = buildApp(config, store);
    const response = await app.inject({ method: "GET", url: "/api/v1/fixtures", headers: authorization });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: "fixture_catalog_unavailable" });
    await app.close();
  });

  it("rejects unknown and held-out fixture identifiers despite valid lab syntax", async () => {
    const catalog = [{ fixtureRef: "lab://secure-agent", displayName: "Secure AI Agent", description: "Secure fixture", fixtureType: "secure", supportedModes: ["deterministic", "adaptive", "hybrid"] }];
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(catalog), { status: 200 }))));
    const app = buildApp(config, store);
    for (const fixtureRef of ["lab://unknown-agent", "lab://eval-secure-control"]) {
      const response = await app.inject({ method: "POST", url: "/api/v1/targets", headers: authorization, payload: { name: "Rejected", fixtureRef, authorizationConfirmed: true } });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "unsupported_fixture" });
    }
    await app.close();
  });
});

describe("report route validation", () => {
  it("rejects unauthenticated and malformed scan identifiers before storage access", async () => {
    const app = buildApp(config, {} as Store);
    expect((await app.inject({ method: "GET", url: "/api/v1/scans/not-a-uuid/report.pdf" })).statusCode).toBe(401);
    const response = await app.inject({ method: "GET", url: "/api/v1/scans/not-a-uuid/report.pdf", headers: { authorization: `Bearer ${config.apiAuthToken}` } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe("invalid_request");
    await app.close();
  });

  it("requires authentication and a valid identifier to delete scans", async () => {
    const app = buildApp(config, {} as Store);
    expect((await app.inject({ method: "DELETE", url: "/api/v1/scans/not-a-uuid" })).statusCode).toBe(401);
    expect((await app.inject({ method: "DELETE", url: "/api/v1/scans" })).statusCode).toBe(401);
    const response = await app.inject({ method: "DELETE", url: "/api/v1/scans/not-a-uuid", headers: { authorization: `Bearer ${config.apiAuthToken}` } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe("invalid_request");
    await app.close();
  });

  it("requires authentication and a valid identifier to unregister targets", async () => {
    const app = buildApp(config, {} as Store);
    expect((await app.inject({ method: "DELETE", url: "/api/v1/targets/not-a-uuid" })).statusCode).toBe(401);
    const response = await app.inject({ method: "DELETE", url: "/api/v1/targets/not-a-uuid", headers: { authorization: `Bearer ${config.apiAuthToken}` } });
    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("allows DELETE in CORS preflight for the dashboard origin", async () => {
    const app = buildApp(config, {} as Store);
    const response = await app.inject({ method: "OPTIONS", url: "/api/v1/scans/x", headers: { origin: config.webOrigin, "access-control-request-method": "DELETE" } });
    expect(response.headers["access-control-allow-methods"]).toContain("DELETE");
    await app.close();
  });
});

