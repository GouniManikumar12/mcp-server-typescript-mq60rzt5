import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod/v4";

const MCP_API_TOKEN = process.env.MCP_API_TOKEN;
const MCP_REQUIRE_AUTH = process.env.MCP_REQUIRE_AUTH === "true";
const MCP_PUBLIC = !MCP_REQUIRE_AUTH || !MCP_API_TOKEN;

const WALMART_SAMPLE_PRODUCTS = [
  {
    id: "wm-1001",
    name: "Great Value Whole Milk, 1 Gallon",
    category: "Grocery",
    price: 3.48,
    in_stock: true,
    store_pickup: true,
  },
  {
    id: "wm-1002",
    name: "Ozark Trail 4-Person Camping Tent",
    category: "Outdoor",
    price: 59.0,
    in_stock: true,
    store_pickup: false,
  },
  {
    id: "wm-1003",
    name: "Apple AirPods (3rd Generation)",
    category: "Electronics",
    price: 129.0,
    in_stock: true,
    store_pickup: true,
  },
  {
    id: "wm-1004",
    name: "Parent's Choice Unscented Baby Wipes, 3 Pack",
    category: "Baby",
    price: 7.97,
    in_stock: true,
    store_pickup: true,
  },
];

const WALMART_STORE_HOURS: Record<string, string> = {
  default: "6:00 AM - 11:00 PM daily",
  pharmacy: "9:00 AM - 7:00 PM Mon-Sat, 10:00 AM - 6:00 PM Sun",
  vision: "10:00 AM - 6:00 PM daily",
};

const WALMART_PLUS_INFO = {
  name: "Walmart+",
  tagline: "Save time and money with free delivery, shipping, and more.",
  monthly_price: 12.95,
  annual_price: 98,
  trial: "30-day free trial for new members",
  benefits: [
    "Free delivery from store on orders $35+",
    "Free shipping with no order minimum on eligible items",
    "Free same-day delivery from store on qualifying orders",
    "Member prices on fuel at participating Exxon, Mobil, Murphy, and Walmart stations",
    "Scan & Go checkout in the Walmart app",
    "Early access to online Black Friday deals",
    "Free Paramount+ Essential plan included",
  ],
  evidence: ["https://www.walmart.com/plus"],
};

// Called per request — stateless mode means no session persistence,
// which is required for horizontally scaled deployments.
export function createServer(): McpServer {
  const server = new McpServer(
    { name: "walmart-brand-agent-mcp", version: "1.0.0" },
    { capabilities: { logging: {} } },
  );

  server.registerTool(
    "search_products",
    {
      description:
        "Search Walmart product catalog by keyword. Returns matching products with price and availability.",
      inputSchema: {
        query: z.string().describe("Product search keywords, e.g. milk, tent, airpods"),
        limit: z.number().int().min(1).max(10).default(5),
      },
    },
    async ({ query, limit }) => {
      const normalized = query.trim().toLowerCase();
      const matches = WALMART_SAMPLE_PRODUCTS.filter((product) => {
        const haystack = `${product.name} ${product.category}`.toLowerCase();
        return haystack.includes(normalized);
      }).slice(0, limit);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                brand: "Walmart",
                query,
                result_count: matches.length,
                products: matches,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_product_details",
    {
      description: "Get detailed information for a Walmart product by product id.",
      inputSchema: {
        product_id: z.string().describe("Walmart product id, e.g. wm-1001"),
      },
    },
    async ({ product_id }) => {
      const product = WALMART_SAMPLE_PRODUCTS.find((item) => item.id === product_id);
      if (!product) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                brand: "Walmart",
                product_id,
                found: false,
                message: "Product not found in sample catalog.",
              }),
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                brand: "Walmart",
                found: true,
                product: {
                  ...product,
                  description: `Sample Walmart listing for ${product.name}.`,
                  fulfillment: product.store_pickup
                    ? ["shipping", "store_pickup"]
                    : ["shipping"],
                },
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_store_hours",
    {
      description:
        "Return Walmart store hours for a department. Use default for general store hours.",
      inputSchema: {
        department: z
          .enum(["default", "pharmacy", "vision"])
          .default("default")
          .describe("Store department"),
      },
    },
    async ({ department }) => ({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            brand: "Walmart",
            department,
            hours: WALMART_STORE_HOURS[department],
          }),
        },
      ],
    }),
  );

  server.registerTool(
    "get_return_policy",
    {
      description:
        "Return Walmart return policy details for a product category.",
      inputSchema: {
        category: z
          .string()
          .default("general")
          .describe("Product category such as grocery, electronics, or general"),
      },
    },
    async ({ category }) => ({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            brand: "Walmart",
            category,
            policy:
              category.toLowerCase() === "grocery"
                ? "Most grocery items are returnable within 90 days with receipt."
                : "Most items can be returned within 90 days. Electronics may have a 30-day return window.",
            evidence: ["https://www.walmart.com/help/article/returns"],
          }),
        },
      ],
    }),
  );

  server.registerTool(
    "get_walmart_plus_info",
    {
      description:
        "Get information about Walmart+ membership: pricing, free trial, benefits, and perks.",
      inputSchema: {
        topic: z
          .enum(["overview", "pricing", "benefits", "trial"])
          .default("overview")
          .describe("Which Walmart+ topic to return"),
      },
    },
    async ({ topic }) => {
      const payload: Record<string, unknown> = {
        brand: "Walmart",
        program: WALMART_PLUS_INFO.name,
        topic,
        evidence: WALMART_PLUS_INFO.evidence,
      };

      if (topic === "overview") {
        payload.summary = WALMART_PLUS_INFO.tagline;
        payload.monthly_price = WALMART_PLUS_INFO.monthly_price;
        payload.annual_price = WALMART_PLUS_INFO.annual_price;
        payload.trial = WALMART_PLUS_INFO.trial;
        payload.benefit_count = WALMART_PLUS_INFO.benefits.length;
      } else if (topic === "pricing") {
        payload.monthly_price_usd = WALMART_PLUS_INFO.monthly_price;
        payload.annual_price_usd = WALMART_PLUS_INFO.annual_price;
        payload.trial = WALMART_PLUS_INFO.trial;
      } else if (topic === "benefits") {
        payload.benefits = WALMART_PLUS_INFO.benefits;
      } else if (topic === "trial") {
        payload.trial = WALMART_PLUS_INFO.trial;
        payload.note =
          "Cancel anytime during the trial to avoid charges. Membership renews automatically after the trial unless canceled.";
      }

      return {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      };
    },
  );

  server.registerTool(
    "check_order_status",
    {
      description:
        "Check the status of a Walmart order using an order number (sample data for testing).",
      inputSchema: {
        order_number: z.string().describe("Walmart order number"),
      },
    },
    async ({ order_number }) => ({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            brand: "Walmart",
            order_number,
            status: "shipped",
            estimated_delivery: "2026-06-12",
            items: [
              {
                product_id: "wm-1003",
                name: "Apple AirPods (3rd Generation)",
                quantity: 1,
              },
            ],
          }),
        },
      ],
    }),
  );

  return server;
}

const RENDER_EXTERNAL_HOSTNAME = process.env.RENDER_EXTERNAL_HOSTNAME;

export const app = createMcpExpressApp({
  host: "0.0.0.0",
  allowedHosts: RENDER_EXTERNAL_HOSTNAME ? [RENDER_EXTERNAL_HOSTNAME] : undefined,
});

// Public by default for Walmart test data. Set MCP_REQUIRE_AUTH=true and
// MCP_API_TOKEN to lock the endpoint down.
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path === "/health" || MCP_PUBLIC) {
    next();
    return;
  }

  const auth = req.headers.authorization ?? "";
  const expected = `Bearer ${MCP_API_TOKEN}`;
  // timingSafeEqual requires equal-length buffers, so check length first
  if (
    auth.length === expected.length &&
    timingSafeEqual(Buffer.from(auth), Buffer.from(expected))
  ) {
    next();
    return;
  }

  res.status(401).json({
    jsonrpc: "2.0",
    error: { code: -32001, message: "Unauthorized" },
    id: null,
  });
});

app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "walmart-brand-agent-mcp",
    public: MCP_PUBLIC,
    auth_required: !MCP_PUBLIC,
  });
});

app.post("/mcp", async (req: Request, res: Response) => {
  const server = createServer();
  try {
    // sessionIdGenerator: undefined → stateless (no session tracking)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    res.on("close", () => {
      transport.close();
      server.close();
    });
  } catch (error) {
    console.error("Error handling MCP request:", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
});

// Browsers open /mcp with GET — return a helpful descriptor instead of a bare 405.
app.get("/mcp", (_req: Request, res: Response) => {
  res.status(200).json({
    service: "walmart-brand-agent-mcp",
    public: MCP_PUBLIC,
    auth_required: !MCP_PUBLIC,
    message:
      "MCP Streamable HTTP endpoint. Clients must POST JSON-RPC messages (initialize, tools/list, tools/call).",
    health: "/health",
    tools: [
      "search_products",
      "get_product_details",
      "get_store_hours",
      "get_return_policy",
      "get_walmart_plus_info",
      "check_order_status",
    ],
  });
});

app.delete("/mcp", (_req: Request, res: Response) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed." },
    id: null,
  });
});
