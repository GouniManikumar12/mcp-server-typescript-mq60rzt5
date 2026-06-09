# Walmart Brand Agent MCP (Test Server)

Standalone MCP server for testing AdMesh brand-agent delegation. Deployed at:

- **Base URL:** `https://my-mcp-server-uwjm.onrender.com`
- **MCP endpoint:** `https://my-mcp-server-uwjm.onrender.com/mcp`
- **Health:** `https://my-mcp-server-uwjm.onrender.com/health`

## Tools

| Tool | Description |
|------|-------------|
| `search_products` | Search sample Walmart catalog by keyword |
| `get_product_details` | Product details by id (`wm-1001`, etc.) |
| `get_store_hours` | Store hours by department |
| `get_return_policy` | Return policy by category |
| `get_walmart_plus_info` | Walmart+ membership pricing, benefits, and free trial |
| `check_order_status` | Sample order status lookup |

## Public access (default)

This test server is **public by default** — no bearer token required. OpenRouter/OpenAI can call it directly for brand-agent delegation testing.

To lock it down later, set on Render:

```
MCP_REQUIRE_AUTH=true
MCP_API_TOKEN=<your-token>
```

## AdMesh setup

1. In the Walmart brand agent Firestore config, set delegation MCP endpoint to:
   ```
   https://my-mcp-server-uwjm.onrender.com/mcp
   ```
2. Restart `./run_dev.sh` and activate a Walmart delegation session in the embed demo.

No `MCP_API_TOKEN` is needed in `admesh-protocol/.env.dev` for this public test server.

## Local development

```bash
npm install
npm run build
npm start
```

MCP endpoint: `http://localhost:10000/mcp`

When `MCP_API_TOKEN` is unset locally, auth is disabled.

## Deploy

Push to GitHub; Render redeploys from `render.yaml`.
