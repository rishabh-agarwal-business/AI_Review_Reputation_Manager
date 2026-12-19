import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import WebSocket, { WebSocketServer } from 'ws';
import { CallBridge } from './call-bridge';
import { VoiceService } from './voice.service';

export const VOICE_STREAM_PATH = '/api/voice/exotel/stream';

/** Checks the Basic auth Exotel sends (wss://USER:PASS@host/…). Without credentials configured, every stream is refused. */
export function streamAuthorized(header: string | undefined, user?: string, password?: string) {
  if (!user || !password || !header?.startsWith('Basic ')) return false;
  const given = Buffer.from(header.slice(6), 'base64');
  const expected = Buffer.from(`${user}:${password}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Accepts Exotel's Voicebot WebSocket on the API's HTTP server and runs one CallBridge per call.
 * Other upgrade requests are left alone.
 */
@Injectable()
export class VoiceGateway implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('VoiceGateway');
  private readonly wss = new WebSocketServer({ noServer: true });
  private server: Server | null = null;
  private readonly onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => this.upgrade(req, socket, head);

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly voice: VoiceService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap() {
    this.server = this.adapterHost.httpAdapter?.getHttpServer() as Server | null;
    this.server?.on('upgrade', this.onUpgrade);
  }

  onApplicationShutdown() {
    this.server?.off('upgrade', this.onUpgrade);
    for (const c of this.wss.clients) c.close();
    this.wss.close();
  }

  private upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const path = (req.url ?? '').split('?')[0];
    if (path !== VOICE_STREAM_PATH) return;
    if (!streamAuthorized(req.headers.authorization, this.config.get('VOICE_STREAM_USER'), this.config.get('VOICE_STREAM_PASSWORD'))) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => this.accept(ws));
  }

  private accept(ws: WebSocket) {
    const apiKey = this.config.get<string>('VOICE_API_KEY');
    if (!apiKey) {
      this.logger.error('A call arrived but VOICE_API_KEY is not set; passing it to the owner');
      ws.close();
      return;
    }
    const model = this.config.get<string>('VOICE_MODEL') ?? 'gpt-realtime-2.1';
    const url = this.config.get<string>('VOICE_REALTIME_URL') ?? 'wss://api.openai.com/v1/realtime';
    new CallBridge(ws, this.voice.hooksFor(), {
      model,
      openRealtime: () => new WebSocket(`${url}?model=${encodeURIComponent(model)}`, { headers: { Authorization: `Bearer ${apiKey}` } }),
      log: (m) => this.logger.log(m),
    });
  }
}
