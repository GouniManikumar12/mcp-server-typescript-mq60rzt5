import { app } from "./app.js";

const PORT = parseInt(process.env.PORT || "10000", 10);

const requireAuth =
  process.env.MCP_REQUIRE_AUTH === "true" && Boolean(process.env.MCP_API_TOKEN);

if (requireAuth) {
  console.log("MCP server running with bearer token authentication.");
} else {
  console.log("MCP server running in public mode (no authentication).");
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`MCP server listening on port ${PORT}`);
});

process.on("SIGINT", () => {
  console.log("Shutting down server...");
  process.exit(0);
});
