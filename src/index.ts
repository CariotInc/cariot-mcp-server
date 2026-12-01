#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CariotApiAuthProvider } from './lib/auth-provider.js';
import { logger } from './lib/logger.js';
import { getPackageVersion } from './lib/version.js';
import { registerAllTools } from './toolsets/toolset-factory.js';

async function main() {
  // Created inside main() so that missing credentials are reported by the handler below.
  const authProvider = CariotApiAuthProvider.createCariotAuthProvider();

  const server = new McpServer({
    name: 'cariot',
    version: getPackageVersion(),
  });

  registerAllTools(server, authProvider);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info('Cariot MCP Server running on stdio');
}

main().catch((error: unknown) => {
  logger.error('Fatal error in main()', {
    error:
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : JSON.stringify(error),
  });
  process.exit(1);
});
