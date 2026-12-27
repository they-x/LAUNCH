import type { FastifyReply, FastifyRequest } from 'fastify';
import { Client } from 'pg';
import { config } from '../config';

/** Sends every change made by any PackPanel process to the open pages. */
class LiveUpdates {
  private replies = new Set<FastifyReply>();
  private listener: Client | null = null;
  private stopped = false;
  private heartbeat?: NodeJS.Timeout;

  start() {
    this.heartbeat = setInterval(() => this.write(': ping\n\n'), 20_000);
    void this.listen();
  }

  private async listen(): Promise<void> {
    if (this.stopped) return;
    const client = new Client({ connectionString: config.DATABASE_URL, keepAlive: true });
    const retry = () => {
      if (this.listener !== client) return;
      this.listener = null;
      client.end().catch(() => {});
      setTimeout(() => void this.listen(), 2000).unref();
    };
    this.listener = client;
    client.on('error', retry);
    client.on('end', retry);
    client.on('notification', message => this.write(`event: change\ndata: ${message.payload}\n\n`));
    try {
      await client.connect();
      await client.query('LISTEN packpanel');
      // Pages reload once, in case something changed while disconnected.
      this.write('event: change\ndata: {"type":"all"}\n\n');
    } catch { retry(); }
  }

  add(req: FastifyRequest, reply: FastifyReply) {
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no'
    });
    reply.raw.write('event: ready\ndata: {}\n\n');
    this.replies.add(reply);
    reply.raw.on('close', () => this.replies.delete(reply));
  }

  private write(payload: string) {
    for (const reply of this.replies) reply.raw.write(payload);
  }

  stop() {
    this.stopped = true;
    clearInterval(this.heartbeat);
    for (const reply of this.replies) reply.raw.end();
    this.replies.clear();
    const client = this.listener;
    this.listener = null;
    void client?.end().catch(() => {});
  }
}

export const liveUpdates = new LiveUpdates();
