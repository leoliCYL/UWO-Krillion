import { DurableObject } from "cloudflare:workers";
import {
  MAX_ANSWER_LENGTH,
  ROOM_CODE_PATTERN,
  CHASE_NAME_MAX,
  buildMatcher,
  type ClientMessage,
  type ServerMessage,
} from "@goose/core";
import { bundle } from "@goose/core/bundle";
import {
  advance,
  createRoom,
  joinRoom,
  leaveRoom,
  roomView,
  startGame,
  submitAnswer,
  type RoomState,
} from "./room";

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  ALLOWED_ORIGINS?: string;
}

/** Answer sets are compiled into the worker bundle; built once per isolate. */
const sets = new Map(bundle.prompts.map((s) => [s.id, s]));
const matchers = new Map(bundle.prompts.map((s) => [s.id, buildMatcher(s)]));
const promptIds = [...sets.keys()];

/** Empty rooms are wiped after this long without activity. */
const IDLE_MS = 15 * 60 * 1000;
const STATE_KEY = "room";

interface Attachment {
  playerId: string | null;
}

/**
 * Per-socket token bucket: a burst of 8 messages, refilled at 4 per second.
 * Real players type far slower; this stops a script from flooding a room.
 * Kept in memory, so it resets if the room hibernates, which is fine.
 */
const BUCKET_SIZE = 8;
const REFILL_PER_MS = 4 / 1000;
const buckets = new WeakMap<WebSocket, { tokens: number; at: number }>();

function allowMessage(ws: WebSocket, now: number): boolean {
  const b = buckets.get(ws) ?? { tokens: BUCKET_SIZE, at: now };
  b.tokens = Math.min(BUCKET_SIZE, b.tokens + (now - b.at) * REFILL_PER_MS);
  b.at = now;
  buckets.set(ws, b);
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

function parseMessage(raw: string | ArrayBuffer): ClientMessage | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const msg = data as Record<string, unknown>;
  switch (msg.type) {
    case "join":
      return typeof msg.playerId === "string" && typeof msg.name === "string"
        ? { type: "join", playerId: msg.playerId, name: msg.name.slice(0, CHASE_NAME_MAX * 2) }
        : null;
    case "start":
      return { type: "start" };
    case "answer":
      return typeof msg.text === "string" && msg.text.length <= MAX_ANSWER_LENGTH * 2
        ? { type: "answer", text: msg.text }
        : null;
    default:
      return null;
  }
}

/**
 * One Durable Object per room code. Uses the WebSocket Hibernation API, so an
 * idle room costs nothing between messages; state lives in storage and round
 * timers are alarms.
 */
export class Room extends DurableObject<Env> {
  private state: RoomState | null | undefined;

  private async load(): Promise<RoomState | null> {
    if (this.state === undefined)
      this.state = (await this.ctx.storage.get<RoomState>(STATE_KEY)) ?? null;
    return this.state;
  }

  private async save(state: RoomState) {
    this.state = state;
    await this.ctx.storage.put(STATE_KEY, state);
    await this.schedule(state);
  }

  private liveSockets(except?: WebSocket): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN);
  }

  /** Next alarm: the end of the current phase, or the idle cleanup when nobody is connected. */
  private async schedule(state: RoomState, except?: WebSocket) {
    const times: number[] = [];
    if (state.phaseEndsAt !== null) times.push(state.phaseEndsAt);
    if (this.liveSockets(except).length === 0) times.push(state.lastActivityAt + IDLE_MS);
    if (times.length === 0) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.min(...times));
  }

  private send(ws: WebSocket, message: ServerMessage) {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // Socket already closing; the close handler cleans up.
    }
  }

  private broadcast(state: RoomState) {
    const message: ServerMessage = { type: "state", room: roomView(state, sets, Date.now()) };
    const json = JSON.stringify(message);
    for (const ws of this.liveSockets()) {
      try {
        ws.send(json);
      } catch {
        // ignore
      }
    }
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const code = url.pathname.split("/")[2] ?? "";
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerId: null } satisfies Attachment);

    let state = await this.load();
    if (!state) {
      if (url.searchParams.get("create") !== "1") {
        this.send(server, {
          type: "error",
          message: `Room ${code} doesn't exist. Check the code, or create a new room.`,
        });
        server.close(4404, "Room not found");
        return new Response(null, { status: 101, webSocket: client });
      }
      state = createRoom(code, Date.now());
      await this.save(state);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (!allowMessage(ws, Date.now())) {
      this.send(ws, { type: "error", message: "Slow down, goose." });
      return;
    }
    const state = await this.load();
    const message = parseMessage(raw);
    if (!state || !message) {
      this.send(ws, { type: "error", message: "Bad message." });
      return;
    }
    const now = Date.now();
    advance(state, now);
    const attachment = ws.deserializeAttachment() as Attachment;

    if (message.type === "join") {
      const result = joinRoom(state, message.playerId, message.name, now);
      if (!result.ok) {
        this.send(ws, { type: "error", message: result.error });
        ws.close(4403, result.error);
        return;
      }
      ws.serializeAttachment({ playerId: message.playerId } satisfies Attachment);
    } else if (!attachment.playerId) {
      this.send(ws, { type: "error", message: "Join the room first." });
      return;
    } else if (message.type === "start") {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      const result = startGame(state, attachment.playerId, promptIds, now, seed);
      if (!result.ok) this.send(ws, { type: "error", message: result.error });
    } else {
      const matcher = matchers.get(state.promptIds[state.round] ?? "");
      if (!matcher) return;
      const outcome = submitAnswer(state, attachment.playerId, message.text, matcher, now);
      this.send(ws, { type: "feedback", ...outcome });
    }

    await this.save(state);
    this.broadcast(state);
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string) {
    await this.handleDisconnect(ws);
    try {
      ws.close(code === 1005 ? 1000 : code, reason);
    } catch {
      // already closed
    }
  }

  override async webSocketError(ws: WebSocket) {
    await this.handleDisconnect(ws);
  }

  private async handleDisconnect(ws: WebSocket) {
    const state = await this.load();
    const { playerId } = (ws.deserializeAttachment() as Attachment | null) ?? { playerId: null };
    if (!state || !playerId) return;
    // The same player may still be connected from another socket (e.g. a quick refresh).
    const stillConnected = this.liveSockets(ws).some(
      (other) => (other.deserializeAttachment() as Attachment | null)?.playerId === playerId,
    );
    if (!stillConnected) leaveRoom(state, playerId, Date.now());
    this.state = state;
    await this.ctx.storage.put(STATE_KEY, state);
    await this.schedule(state, ws);
    this.broadcast(state);
  }

  override async alarm() {
    const state = await this.load();
    if (!state) return;
    const now = Date.now();
    if (this.liveSockets().length === 0 && now - state.lastActivityAt >= IDLE_MS) {
      this.state = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    advance(state, now);
    await this.save(state);
    this.broadcast(state);
  }
}

function originAllowed(request: Request, env: Env): boolean {
  const allowed = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowed.length === 0) return true;
  const origin = request.headers.get("Origin");
  return origin !== null && allowed.includes(origin);
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("ok");

    const match = /^\/rooms\/([^/]+)\/ws$/.exec(url.pathname);
    if (!match) return new Response("Not found", { status: 404 });
    const code = match[1]!.toUpperCase();
    if (!ROOM_CODE_PATTERN.test(code)) return new Response("Invalid room code", { status: 400 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    if (!originAllowed(request, env)) return new Response("Origin not allowed", { status: 403 });

    const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
    const forwarded = new URL(request.url);
    forwarded.pathname = `/rooms/${code}/ws`;
    return stub.fetch(new Request(forwarded, request));
  },
} satisfies ExportedHandler<Env>;
