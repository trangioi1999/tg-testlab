import type { FastifyReply } from 'fastify';

/** Stream each item of `source` as one SSE message (`data: <json>`). Stops when the client disconnects. */
export async function sse(reply: FastifyReply, source: AsyncIterable<unknown>): Promise<void> {
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  let closed = false;
  res.on('close', () => { closed = true; });
  const ping = setInterval(() => { if (!closed) res.write(': ping\n\n'); }, 15_000);
  try {
    for await (const item of source) {
      if (closed) break;
      res.write(`data: ${JSON.stringify(item)}\n\n`);
    }
  } finally {
    clearInterval(ping);
    if (!closed) res.end();
  }
}
