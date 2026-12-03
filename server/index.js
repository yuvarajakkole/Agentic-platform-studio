import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import { MongoClient } from 'mongodb';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';


// Manual .env loader to avoid dependency issues
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  envContent.split(/\r?\n/).forEach(line => {
    const trimmedLine = line.trim();
    if (trimmedLine && !trimmedLine.startsWith('#')) {
      const [key, ...valueParts] = trimmedLine.split('=');
      if (key && valueParts.length > 0) {
        process.env[key.trim()] = valueParts.join('=').trim().replace(/^["']|["']$/g, '');
      }
    }
  });
}




const app = express();
const port = Number(process.env.PORT || 3001);

const mongoUri = process.env.MONGO_URI;
const mongoDb = process.env.MONGO_DB || 'agenticdb';

if (!mongoUri) {
  console.error('MONGO_URI is required');
  process.exit(1);
}

app.use(cors());
app.use(express.json({ limit: '5mb' })); // Increased limit for larger JSONs

let client;

const getCollection = async () => {
  if (!client) {
    client = new MongoClient(mongoUri);
    await client.connect();
  }
  return client.db(mongoDb).collection('agent_documents');
};

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// MCP Discovery Endpoint
app.post('/api/persistence/mcp/list-tools', async (req, res) => {
  const { serverUrl, transportType = 'sse' } = req.body;
  console.log(`[MCP] Listing tools for: ${serverUrl} using ${transportType}`);
  if (!serverUrl) {
    return res.status(400).json({ error: 'serverUrl is required' });
  }

  try {
    let transport;
    const url = new URL(serverUrl);
    
    if (transportType === 'streamable-http') {
      transport = new StreamableHTTPClientTransport(url);
    } else {
      transport = new SSEClientTransport(url);
    }

    const mcpClient = new Client(
      { name: 'agentic-studio-client', version: '1.0.0' },
      { capabilities: {} }
    );

    await mcpClient.connect(transport);
    console.log(`[MCP] Connected to ${serverUrl} (${transportType})`);
    const toolsResponse = await mcpClient.listTools();
    console.log(`[MCP] Discovered ${toolsResponse.tools?.length || 0} tools`);
    
    // Close transport after fetching
    await transport.close();
    
    return res.json(toolsResponse || { tools: [] });
  } catch (error) {
    console.error('MCP Tool Listing failed:', error);
    return res.status(500).json({ 
      error: 'Failed to connect to MCP server or list tools',
      details: error.message,
      stack: error.stack
    });
  }
});


app.post('/api/persistence/agent-documents', async (req, res) => {
  try {
    const { agentId, agentName, domain, agenticJson, toolsJson } = req.body || {};

    if (!agentId || !agentName || !agenticJson || !toolsJson) {
      return res.status(400).json({ error: 'agentId, agentName, agenticJson, and toolsJson are required' });
    }

    const now = new Date();
    const collection = await getCollection();
    
    // Use bulkWrite to upsert both documents based on agentId and documentType
    const result = await collection.bulkWrite([
      {
        updateOne: {
          filter: { agentId, documentType: 'agentic_json' },
          update: {
            $set: {
              agentName,
              domain: domain || '',
              payload: agenticJson,
              updatedAt: now,
            },
            $setOnInsert: { createdAt: now }
          },
          upsert: true
        }
      },
      {
        updateOne: {
          filter: { agentId, documentType: 'tools_json' },
          update: {
            $set: {
              agentName,
              domain: domain || '',
              payload: toolsJson,
              updatedAt: now,
            },
            $setOnInsert: { createdAt: now }
          },
          upsert: true
        }
      }
    ]);

    return res.status(201).json({
      message: 'Documents persisted',
      upsertedCount: result.upsertedCount,
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error('Persistence error:', error);
    return res.status(500).json({ error: 'Failed to persist documents' });
  }
});

app.listen(port, () => {
  console.log(`Persistence API listening on port ${port}`);
});

