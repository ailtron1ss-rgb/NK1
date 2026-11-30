#!/usr/bin/env node
import http from 'node:http';

const HOST = String(process.env.RESEARCH_HOST || '127.0.0.1');
const PORT = Number(process.env.RESEARCH_PORT || 8765);

if (!Number.isInteger(PORT) || PORT < 0 || PORT > 65535) {
  throw new Error('RESEARCH_PORT must be an integer between 0 and 65535.');
}

const disabledResponse = {
  ok: false,
  enabled: false,
  error: 'research-bridge-disabled',
  message: 'The research bridge is disabled in the Termux/mobile profile. The organism runtime and UI remain available.',
};

const server = http.createServer((request, response) => {
  const pathname = String(request.url || '/').split('?', 1)[0] || '/';
  response.setHeader('cache-control', 'no-store');
  response.setHeader('content-type', 'application/json; charset=utf-8');

  if (pathname === '/health' || pathname === '/api/health') {
    response.writeHead(200);
    response.end(JSON.stringify({
      ok: true,
      ready: true,
      enabled: false,
      mode: 'disabled',
      reason: 'termux-mobile-profile',
    }));
    return;
  }

  if (pathname === '/api/research' || pathname.startsWith('/api/research/')) {
    response.writeHead(503);
    response.end(JSON.stringify(disabledResponse));
    return;
  }

  response.writeHead(404);
  response.end(JSON.stringify({ ok: false, error: 'not-found' }));
});

server.listen(PORT, HOST, () => {
  const address = server.address();
  const actualPort = address && typeof address === 'object' ? address.port : PORT;
  console.log(`[research-disabled] ready on http://${HOST}:${actualPort}; research routes return HTTP 503`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
