#!/usr/bin/env node
/**
 * layerwise-mcp: started by the chat app (Claude Desktop, Claude Code, Cursor, VS Code) and spoken
 * to over stdin and stdout. Logs go to stderr, which the chat app keeps out of the conversation.
 */
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { VERSION, createServer } from './server';

async function main(): Promise<void> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
  console.error(`layerwise-mcp ${VERSION} ready on stdio`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
