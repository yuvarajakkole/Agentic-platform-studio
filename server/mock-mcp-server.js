import express from 'express';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const app = express();
app.use(express.json());
const server = new Server(

  { name: "test-mcp-server", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

// Define some dummy tools
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "echo_tool",
      description: "A simple tool that echoes your input",
      inputSchema: {
        type: "object",
        properties: {
          message: { type: "string" }
        }
      }
    },
    {
      name: "get_status",
      description: "Returns the current status of the test server",
      inputSchema: { type: "object", properties: {} }
    }
  ]
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name === "echo_tool") {
    return {
      content: [{ type: "text", text: `Echo: ${request.params.arguments?.message}` }]
    };
  }
  return {
    content: [{ type: "text", text: "Status: Operational" }]
  };
});

let transport;

app.get('/sse', async (req, res) => {
  console.log("New SSE connection requested");
  try {
    transport = new SSEServerTransport("/messages", res);
    await server.connect(transport);
    console.log("Server connected to transport");
  } catch (err) {
    console.error("SSE Connection Error:", err);
  }
});

app.post('/messages', async (req, res) => {
  console.log("New message received:", JSON.stringify(req.body));
  if (!transport) {
    console.warn("Message received but no transport established");
    return res.status(400).send("No transport established");
  }
  await transport.handlePostMessage(req, res);
});


const PORT = 4000;
app.listen(PORT, () => {
  console.log(`Mock MCP SSE Server running at http://localhost:${PORT}/sse`);
  console.log(`Use this URL in the Agentic Studio McpScanner to test.`);
});
