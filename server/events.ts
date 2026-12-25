// Tells open screens that something changed.
import type { Response } from 'express';
const clients = new Set<Response>();
export function subscribe(res: Response) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.write('retry: 1500\n\n');
  clients.add(res);
  res.on('close', () => clients.delete(res));
}
export const changed = (item = '') => clients.forEach((c) => c.write(`data: ${JSON.stringify({ item })}\n\n`));
