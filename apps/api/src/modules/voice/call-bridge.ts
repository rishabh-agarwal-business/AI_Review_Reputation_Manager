import type WebSocket from 'ws';
import { FrameChunker, msOf, SAMPLE_RATE } from './audio';

export interface CallStart {
  callSid: string;
  streamSid: string;
  /** Caller, E.164 digits without "+". */
  from: string | null;
  /** The ExoPhone called, E.164 digits without "+". */
  to: string | null;
}

export interface SessionPlan {
  instructions: string;
  tools: Record<string, unknown>[];
  voice: string;
  greeting: string;
}

export interface ToolResult {
  output: Record<string, unknown>;
  /** Hang up (or hand the call to the next step in the Exotel flow) once the current speech has played. */
  then?: 'hangup';
}

export interface BridgeHooks {
  /** Null: don't answer (unknown number, add-on off, minutes used up); the Exotel flow moves on. */
  start(call: CallStart): Promise<SessionPlan | null>;
  tool(name: string, args: Record<string, unknown>): Promise<ToolResult>;
  turn(role: 'caller' | 'assistant', text: string): void;
  end(reason: string): Promise<void>;
}

export interface BridgeOptions {
  /** Opens the Realtime API socket. */
  openRealtime: () => WebSocket;
  model: string;
  log: (msg: string) => void;
  /** Safety net: hang up after this long. */
  maxCallMs?: number;
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * One phone call: relays the caller's audio from Exotel to the Realtime API and the receptionist's
 * speech back, with barge-in (the caller can interrupt), function tools, and a clean hang-up.
 */
export class CallBridge {
  private rt: WebSocket | null = null;
  private rtReady = false;
  private pendingAudio: string[] = [];
  private streamSid = '';
  private ended = false;
  private chunker = new FrameChunker();
  /** The assistant audio item now playing, for barge-in. */
  private playing: { itemId: string; startedAt: number; sentBytes: number } | null = null;
  private hangupAfterPlayback = false;
  private markSeq = 0;
  private lastMark: string | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly exotel: WebSocket,
    private readonly hooks: BridgeHooks,
    private readonly opts: BridgeOptions,
  ) {
    exotel.on('message', (raw) => void this.fromExotel(raw.toString()).catch((err: Error) => this.fail(`exotel message: ${err.message}`)));
    exotel.on('close', () => void this.finish('exotel closed'));
    exotel.on('error', (err) => this.opts.log(`Exotel socket error: ${err.message}`));
  }

  private async fromExotel(raw: string) {
    const ev = JSON.parse(raw) as Json;
    switch (ev.event) {
      case 'start': {
        const s = ev.start ?? {};
        this.streamSid = s.stream_sid ?? ev.stream_sid ?? '';
        const plan = await this.hooks.start({ callSid: s.call_sid, streamSid: this.streamSid, from: digits(s.from), to: digits(s.to) });
        if (!plan) {
          this.exotel.close();
          return;
        }
        this.timer = setTimeout(() => {
          this.opts.log('Call reached the time limit');
          this.exotel.close();
        }, this.opts.maxCallMs ?? 15 * 60_000);
        this.openRealtime(plan);
        return;
      }
      case 'media':
        if (!ev.media?.payload) return;
        if (this.rtReady) this.sendRt({ type: 'input_audio_buffer.append', audio: ev.media.payload });
        else if (this.pendingAudio.length < 150) this.pendingAudio.push(ev.media.payload); // up to ~3 s while connecting
        return;
      case 'mark':
        if (this.hangupAfterPlayback && ev.mark?.name === this.lastMark) this.exotel.close();
        if (ev.mark?.name === this.lastMark) this.playing = null;
        return;
      case 'stop':
        await this.finish(`stop: ${ev.stop?.reason ?? ''}`);
        return;
      default:
        return; // connected, dtmf
    }
  }

  private openRealtime(plan: SessionPlan) {
    const rt = this.opts.openRealtime();
    this.rt = rt;
    rt.on('open', () => {
      this.sendRt({
        type: 'session.update',
        session: {
          type: 'realtime',
          model: this.opts.model,
          output_modalities: ['audio'],
          instructions: plan.instructions,
          audio: {
            input: {
              format: { type: 'audio/pcm', rate: SAMPLE_RATE },
              turn_detection: { type: 'server_vad', silence_duration_ms: 600 },
              transcription: { model: 'gpt-4o-mini-transcribe' },
            },
            output: { format: { type: 'audio/pcm', rate: SAMPLE_RATE }, voice: plan.voice },
          },
          tools: plan.tools,
          tool_choice: 'auto',
        },
      });
      this.rtReady = true;
      for (const a of this.pendingAudio.splice(0)) this.sendRt({ type: 'input_audio_buffer.append', audio: a });
      // The receptionist speaks first.
      this.sendRt({ type: 'response.create', response: { instructions: `Greet the caller with exactly this, then wait: "${plan.greeting.replace(/"/g, "'")}"` } });
    });
    rt.on('message', (raw) => {
      try {
        this.fromRealtime(JSON.parse(raw.toString()) as Json);
      } catch (err) {
        this.opts.log(`Realtime message error: ${(err as Error).message}`);
      }
    });
    rt.on('close', () => {
      if (!this.ended) {
        this.opts.log('Realtime connection closed during the call');
        this.exotel.close();
      }
    });
    rt.on('error', (err) => this.fail(`realtime: ${err.message}`));
  }

  private fromRealtime(ev: Json) {
    switch (ev.type) {
      case 'response.output_audio.delta': {
        const data = Buffer.from(ev.delta, 'base64');
        if (!this.playing || this.playing.itemId !== ev.item_id) this.playing = { itemId: ev.item_id, startedAt: Date.now(), sentBytes: 0 };
        for (const chunk of this.chunker.push(data)) this.sendAudio(chunk);
        return;
      }
      case 'response.output_audio.done': {
        const tail = this.chunker.flush();
        if (tail) this.sendAudio(tail);
        this.mark();
        return;
      }
      case 'input_audio_buffer.speech_started':
        this.bargeIn();
        return;
      case 'conversation.item.input_audio_transcription.completed':
        if (ev.transcript?.trim()) this.hooks.turn('caller', ev.transcript.trim());
        return;
      case 'response.output_audio_transcript.done':
        if (ev.transcript?.trim()) this.hooks.turn('assistant', ev.transcript.trim());
        return;
      case 'response.function_call_arguments.done':
        void this.runTool(ev.call_id, ev.name, ev.arguments);
        return;
      case 'error':
        this.opts.log(`Realtime error: ${ev.error?.message ?? JSON.stringify(ev.error)}`);
        return;
      default:
        return;
    }
  }

  private async runTool(callId: string, name: string, rawArgs: string) {
    let args: Record<string, unknown> = {};
    try {
      args = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
    } catch {
      /* the model sent bad JSON: run with no arguments */
    }
    let result: ToolResult;
    try {
      result = await this.hooks.tool(name, args);
    } catch (err) {
      this.opts.log(`Tool ${name} failed: ${(err as Error).message}`);
      result = { output: { ok: false, error: 'Could not save that. Apologise and offer to take a message.' } };
    }
    this.sendRt({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(result.output) } });
    if (result.then === 'hangup') {
      this.hangupAfterPlayback = true;
      // Otherwise the mark after the current speech hangs up. If no speech starts soon, hang up anyway.
      setTimeout(() => {
        if (!this.playing) this.exotel.close();
      }, 1500);
      return;
    }
    this.sendRt({ type: 'response.create' });
  }

  /** The caller spoke over the receptionist: stop playback and tell the model how much was heard. */
  private bargeIn() {
    if (!this.playing) return;
    const heardMs = Math.min(msOf(this.playing.sentBytes), Date.now() - this.playing.startedAt);
    this.sendExotel({ event: 'clear', stream_sid: this.streamSid });
    this.chunker.clear();
    this.sendRt({ type: 'conversation.item.truncate', item_id: this.playing.itemId, content_index: 0, audio_end_ms: Math.max(0, heardMs) });
    this.playing = null;
    this.hangupAfterPlayback = false;
  }

  private sendAudio(chunk: Buffer) {
    if (this.playing) this.playing.sentBytes += chunk.length;
    this.sendExotel({ event: 'media', stream_sid: this.streamSid, media: { payload: chunk.toString('base64') } });
  }

  private mark() {
    this.lastMark = `m${++this.markSeq}`;
    this.sendExotel({ event: 'mark', stream_sid: this.streamSid, mark: { name: this.lastMark } });
  }

  private sendExotel(msg: Json) {
    if (this.exotel.readyState === this.exotel.OPEN) this.exotel.send(JSON.stringify(msg));
  }

  private sendRt(msg: Json) {
    if (this.rt && this.rt.readyState === this.rt.OPEN) this.rt.send(JSON.stringify(msg));
  }

  private fail(reason: string) {
    this.opts.log(`Call failed: ${reason}`);
    if (this.exotel.readyState === this.exotel.OPEN) this.exotel.close();
    void this.finish(`failed: ${reason}`);
  }

  private async finish(reason: string) {
    if (this.ended) return;
    this.ended = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.rt && this.rt.readyState <= this.rt.OPEN) this.rt.close();
    if (this.exotel.readyState === this.exotel.OPEN) this.exotel.close();
    try {
      await this.hooks.end(reason);
    } catch (err) {
      this.opts.log(`Ending the call failed: ${(err as Error).message}`);
    }
  }
}

function digits(v: unknown) {
  if (typeof v !== 'string') return null;
  let d = v.replace(/\D/g, '');
  // Exotel sends Indian numbers as 0XXXXXXXXXX.
  if (d.length === 11 && d.startsWith('0')) d = `91${d.slice(1)}`;
  if (d.length === 10) d = `91${d}`;
  return d || null;
}
