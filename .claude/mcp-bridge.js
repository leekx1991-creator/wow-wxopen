#!/usr/bin/env node
/**
 * MCP Bridge: Converts stdio-based MCP transport (Claude Code) to HTTP POST (Cocos MCP server)
 *
 * Reads JSON-RPC requests from stdin, forwards them to http://localhost:3000/mcp,
 * and writes responses back to stdout.
 */
const http = require('http');
const readline = require('readline');

const MCP_URL = process.env.MCP_SERVER_URL || 'http://localhost:3000/mcp';

let pendingRequests = 0;
let stdinClosed = false;

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false,
});

function tryExit() {
  if (stdinClosed && pendingRequests === 0) {
    process.exit(0);
  }
}

function sendRequest(body) {
  const data = Buffer.from(JSON.stringify(body), 'utf-8');

  const options = {
    hostname: 'localhost',
    port: 3000,
    path: '/mcp',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': data.length,
    },
  };

  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let responseData = '';
      res.on('data', (chunk) => (responseData += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(responseData));
        } catch (e) {
          reject(new Error(`Failed to parse response: ${responseData}`));
        }
      });
    });

    req.on('error', (err) => {
      reject(new Error(`Connection failed — is the Cocos MCP server running on port 3000?\n${err.message}`));
    });

    req.write(data);
    req.end();
  });
}

rl.on('line', async (line) => {
  pendingRequests++;
  try {
    const request = JSON.parse(line);
    const response = await sendRequest(request);
    process.stdout.write(JSON.stringify(response) + '\n');
  } catch (err) {
    const errorResponse = {
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32603,
        message: err.message,
      },
    };
    process.stdout.write(JSON.stringify(errorResponse) + '\n');
  } finally {
    pendingRequests--;
    tryExit();
  }
});

rl.on('close', () => {
  stdinClosed = true;
  tryExit();
});
