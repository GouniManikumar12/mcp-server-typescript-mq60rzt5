import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import type { Express } from "express";

const MCP_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/event-stream",
};

const INIT_BODY = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "test", version: "1.0.0" },
  },
};

function parseSseData(text: string): Record<string, unknown> {
  for (const line of text.trim().split("\n")) {
    if (line.startsWith("data: ")) {
      return JSON.parse(line.slice("data: ".length));
    }
  }
  throw new Error(`No data line in SSE response: ${text}`);
}

describe("public MCP (default)", () => {
  let app: Express;

  beforeEach(async () => {
    delete process.env.MCP_API_TOKEN;
    delete process.env.MCP_REQUIRE_AUTH;
    vi.resetModules();
    const mod = await import("../src/app.js");
    app = mod.app;
  });

  it("health reports public mode", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "ok",
      service: "walmart-brand-agent-mcp",
      public: true,
      auth_required: false,
    });
  });

  it("mcp accepts requests without auth", async () => {
    const res = await request(app)
      .post("/mcp")
      .set(MCP_HEADERS)
      .send(INIT_BODY);
    expect(res.status).toBe(200);
    const data = parseSseData(res.text);
    expect((data as any).result.serverInfo.name).toBe("walmart-brand-agent-mcp");
  });

  it("search_products tool returns sample catalog matches", async () => {
    const toolBody = {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "search_products", arguments: { query: "milk", limit: 3 } },
    };
    const res = await request(app)
      .post("/mcp")
      .set(MCP_HEADERS)
      .send(toolBody);
    expect(res.status).toBe(200);
    const data = parseSseData(res.text);
    const payload = JSON.parse((data as any).result.content[0].text);
    expect(payload.brand).toBe("Walmart");
    expect(payload.result_count).toBeGreaterThan(0);
  });

  it("get_walmart_plus_info returns membership details", async () => {
    const toolBody = {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "get_walmart_plus_info", arguments: { topic: "pricing" } },
    };
    const res = await request(app)
      .post("/mcp")
      .set(MCP_HEADERS)
      .send(toolBody);
    expect(res.status).toBe(200);
    const data = parseSseData(res.text);
    const payload = JSON.parse((data as any).result.content[0].text);
    expect(payload.program).toBe("Walmart+");
    expect(payload.monthly_price_usd).toBe(12.95);
  });
});

describe("with MCP_REQUIRE_AUTH enabled", () => {
  let app: Express;

  beforeAll(async () => {
    process.env.MCP_REQUIRE_AUTH = "true";
    process.env.MCP_API_TOKEN = "test-token";
    vi.resetModules();
    const mod = await import("../src/app.js");
    app = mod.app;
  });

  it("health reports auth required", async () => {
    const res = await request(app).get("/health");
    expect(res.body).toMatchObject({ public: false, auth_required: true });
  });

  it("mcp rejects without token", async () => {
    const res = await request(app)
      .post("/mcp")
      .set(MCP_HEADERS)
      .send(INIT_BODY);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe(-32001);
  });

  it("mcp accepts correct token", async () => {
    const res = await request(app)
      .post("/mcp")
      .set({ ...MCP_HEADERS, Authorization: "Bearer test-token" })
      .send(INIT_BODY);
    expect(res.status).toBe(200);
  });
});
