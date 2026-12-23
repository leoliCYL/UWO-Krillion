"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  CHASE_NAME_MAX,
  ROUND_SECONDS,
  altitudeZone,
  type ClientMessage,
  type Feedback,
  type RoomView,
  type RoundResult,
  type ServerMessage,
} from "@goose/core";
import { MuteButton } from "@/components/MuteButton";
import { SegmentTimer } from "@/components/SegmentTimer";
import { TierChip } from "@/components/TierChip";
import { sfx } from "@/game/audio";
import { GameScene, type GameSceneHandle } from "@/game/GameScene";
import { SHIRTS } from "@/game/sprites";
import { readName, chasePlayerId, writeName } from "@/lib/player-name";

const CHASE_URL = process.env.NEXT_PUBLIC_CHASE_URL ?? "ws://localhost:8787";
const subscribe = () => () => {};

type Status = "connecting" | "open" | "closed";

const FEEDBACK_TEXT: Record<Exclude<Feedback, "correct">, string> = {
  wrong: "Not on the list. Keep going!",
  ambiguous: "Close to more than one. Be specific!",
  invalid: "Type a real answer",
  too_late: "Too late, the round is over",
};

export function ChaseRoom({ code, create }: { code: string; create: boolean }) {
  const savedName = useSyncExternalStore(subscribe, readName, () => "");
  const [joinedName, setJoinedName] = useState<string | null>(null);
  const name = joinedName ?? savedName;

  if (!name) {
    return (
      <Shell>
        <div className="center-stage">
          <NameForm
            onSubmit={(n) => {
              writeName(n);
              setJoinedName(n);
            }}
          />
        </div>
      </Shell>
    );
  }
  return <Room code={code} create={create} name={name} />;
}

/** Scene-less fallback frame for screens before we're in a room. */
function Shell({ children }: { children: React.ReactNode }) {
  const climbers = useMemo(() => [{ id: "me", heightM: 0, isYou: true }], []);
  return (
    <div className="screen">
      <GameScene climbers={climbers} attract sound={false} groundFraction={0.1} />
      <div className="screen-ui">
        <div className="hud">
          <Link href="/chase" className="hud-box icon-btn" aria-label="Back">
            ◀
          </Link>
          <MuteButton />
        </div>
        {children}
      </div>
    </div>
  );
}

function NameForm({ onSubmit }: { onSubmit: (name: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      className="panel dark stack slide-up"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) onSubmit(value.trim());
      }}
    >
      <label className="eyebrow" htmlFor="name">
        Name your goose to join
      </label>
      <input
        id="name"
        className="pixel-input"
        value={value}
        maxLength={CHASE_NAME_MAX}
        onChange={(event) => setValue(event.target.value)}
        autoFocus
      />
      <button className="btn big block" disabled={!value.trim()}>
        Join
      </button>
    </form>
  );
}

function Room({ code, create, name }: { code: string; create: boolean; name: string }) {
  const scene = useRef<GameSceneHandle>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ feedback: Feedback; result?: RoundResult } | null>(
    null,
  );
  const [shakeKey, setShakeKey] = useState(0);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [input, setInput] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const [myId] = useState(() => (typeof window === "undefined" ? "" : chasePlayerId()));
  const socketRef = useRef<WebSocket | null>(null);
  const lastPhaseKey = useRef("");
  const answeredBefore = useRef(new Set<string>());

  useEffect(() => {
    const url = `${CHASE_URL}/rooms/${code}/ws${create ? "?create=1" : ""}`;
    const socket = new WebSocket(url);
    socketRef.current = socket;
    const send = (message: ClientMessage) => socket.send(JSON.stringify(message));

    socket.onopen = () => {
      setStatus("open");
      setError(null);
      send({ type: "join", playerId: myId, name });
      if (create) window.history.replaceState(null, "", `/chase/${code}`);
    };
    socket.onmessage = (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      if (message.type === "state") {
        const next = message.room;
        const phaseKey = `${next.phase}:${next.round}`;
        const phaseChanged = phaseKey !== lastPhaseKey.current;
        const firstState = lastPhaseKey.current === "";
        lastPhaseKey.current = phaseKey;
        if (phaseChanged) {
          setFeedback(null);
          setInput("");
          answeredBefore.current.clear();
          if (!firstState && next.phase === "question") sfx.start();
          // Reveal: every goose climbs at once. Start the animations before the
          // new scores reach the scene, or it would snap them into place.
          if (!firstState && next.phase === "reveal") {
            for (const p of next.players) {
              if (p.result) scene.current?.climb(p.id, p.score, p.result.tier);
              else scene.current?.sad(p.id, "...");
            }
          }
          if (!firstState && next.phase === "finished") {
            const winner = [...next.players].sort((a, b) => b.score - a.score)[0];
            if (winner) scene.current?.cheer(winner.id, "WINNER!");
          }
        }
        if (next.phase === "question") {
          for (const p of next.players) {
            if (p.answered && !answeredBefore.current.has(p.id)) {
              answeredBefore.current.add(p.id);
              if (!firstState && p.id !== myId) scene.current?.say(p.id, "!", 900);
            }
          }
        }
        setRoom(next);
        setEndsAt(next.endsInMs === null ? null : Date.now() + next.endsInMs);
      } else if (message.type === "feedback") {
        setFeedback({ feedback: message.feedback, result: message.result });
        if (message.feedback === "correct") {
          scene.current?.say(myId, "locked in!", 1400);
        } else if (message.feedback === "wrong" || message.feedback === "ambiguous") {
          sfx.wrong();
          scene.current?.confused(myId, message.feedback === "wrong" ? "?" : "??");
          setShakeKey((k) => k + 1);
          if (message.feedback === "wrong") setInput("");
        }
      } else {
        setError(message.message);
      }
    };
    socket.onclose = () => setStatus("closed");
    socket.onerror = () => setError("Couldn't reach the Goose Chase server.");

    return () => {
      socket.onclose = null;
      socket.close();
    };
  }, [code, create, name, myId, attempt]);

  useEffect(() => {
    if (endsAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [endsAt]);

  const climbers = useMemo(
    () =>
      (room?.players ?? []).map((p, i) => ({
        id: p.id,
        name: p.name,
        heightM: p.score,
        shirt: i % SHIRTS.length,
        isYou: p.id === myId,
      })),
    [room?.players, myId],
  );

  const send = (message: ClientMessage) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };

  const me = room?.players.find((p) => p.id === myId);
  const isHost = room?.hostId === myId;
  const remainingMs = endsAt === null ? 0 : Math.max(0, endsAt - now);
  const ranked = [...(room?.players ?? [])].sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name),
  );

  let body: React.ReactNode = null;
  if (error && !room) {
    body = (
      <div className="dock">
        <div className="panel stack">
          <p className="prompt">{error}</p>
          <Link href="/chase" className="btn block">
            Back to Goose Chase
          </Link>
        </div>
      </div>
    );
  } else if (status === "closed") {
    body = (
      <div className="dock">
        <div className="panel stack">
          <p className="prompt">{error ?? "Disconnected from the room."}</p>
          <button
            className="btn block"
            onClick={() => {
              setStatus("connecting");
              setError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Reconnect
          </button>
        </div>
      </div>
    );
  } else if (!room) {
    body = (
      <div className="dock">
        <div className="panel">
          <p className="prompt press-start">Connecting to {code}…</p>
        </div>
      </div>
    );
  } else if (room.phase === "lobby") {
    const playing = room.players.filter((p) => p.connected).length;
    body = (
      <div className="dock">
        <div className="panel dark stack slide-up">
          <span className="eyebrow">Room code</span>
          <span className="code-display">{room.code}</span>
          <button
            className="btn purple block"
            onClick={async () => {
              sfx.click();
              try {
                await navigator.clipboard.writeText(window.location.href);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "Link copied!" : "Copy invite link"}
          </button>
          {isHost ? (
            <button
              className="btn big block"
              onClick={() => {
                sfx.honk();
                send({ type: "start" });
              }}
            >
              <span className="press-start">▶</span> Start ({playing}{" "}
              {playing === 1 ? "goose" : "geese"})
            </button>
          ) : (
            <p className="eyebrow press-start" style={{ textAlign: "center", margin: 0 }}>
              Waiting for the host…
            </p>
          )}
        </div>
      </div>
    );
  } else if (room.phase === "question" && room.prompt) {
    body = (
      <div className="dock">
        <div
          className={`panel stack ${shakeKey ? "shake" : "slide-up"}`}
          key={`q-${room.round}-${shakeKey}`}
        >
          <span className="eyebrow">
            Round {room.round + 1} of {room.totalRounds} · {room.prompt.category}
          </span>
          <p className="prompt" style={{ margin: 0 }}>
            {room.prompt.prompt}
          </p>
          <SegmentTimer
            remainingMs={remainingMs}
            totalSeconds={ROUND_SECONDS}
            right={`${room.players.filter((p) => p.answered).length}/${room.players.length} in`}
          />
          {me?.answered ? (
            <div className="row">
              {feedback?.result ? (
                <span className="result-answer" style={{ margin: 0 }}>
                  {feedback.result.display}
                </span>
              ) : null}
              <span className="eyebrow">Locked in. Climb on the reveal!</span>
            </div>
          ) : (
            <form
              className="answer-row"
              onSubmit={(event) => {
                event.preventDefault();
                if (!input.trim()) return;
                sfx.honk();
                send({ type: "answer", text: input });
              }}
            >
              <label htmlFor="answer" className="sr-only">
                Your answer
              </label>
              <input
                id="answer"
                className="pixel-input"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="type an answer…"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={80}
                autoFocus
              />
              <button className="btn honk" disabled={!input.trim()}>
                Honk!
              </button>
            </form>
          )}
          <p
            className={`feedback ${feedback && feedback.feedback !== "correct" ? "warn" : ""}`}
            role="status"
            style={{ margin: 0 }}
          >
            {feedback && feedback.feedback !== "correct" ? FEEDBACK_TEXT[feedback.feedback] : ""}
          </p>
        </div>
      </div>
    );
  } else if (room.phase === "reveal" && room.prompt) {
    body = (
      <div className="dock">
        <div className="panel stack slide-up" key={`r-${room.round}`}>
          <span className="eyebrow">
            {room.prompt.prompt} · next in {Math.ceil(remainingMs / 1000)}s
          </span>
          <ul className="list">
            {[...room.players]
              .sort((a, b) => (b.result?.points ?? -1) - (a.result?.points ?? -1))
              .map((p) => (
                <li key={p.id} className={p.id === myId ? "you" : ""}>
                  <span>
                    <strong>{p.name}</strong>{" "}
                    <span className="muted">{p.result ? p.result.display : "no answer"}</span>
                  </span>
                  {p.result ? (
                    <span className="row">
                      <TierChip tier={p.result.tier} />
                      {p.result.bonus > 0 ? (
                        <span className="chip golden">SOLO +{p.result.bonus}m</span>
                      ) : null}
                    </span>
                  ) : (
                    <span className="chip">+0m</span>
                  )}
                </li>
              ))}
          </ul>
          {room.reveal ? (
            <div className="reveal" style={{ maxHeight: "16vh" }}>
              {[...room.reveal]
                .reverse()
                .filter((r) => r.examples.length > 0)
                .map((r) => (
                  <div key={r.tier} className="reveal-row">
                    <TierChip tier={r.tier} showPoints={false} />
                    <span>{r.examples.join(", ")}</span>
                  </div>
                ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  } else if (room.phase === "finished") {
    body = (
      <div className="dock">
        <div className="panel dark stack summit slide-up">
          <span className="eyebrow">Final standings</span>
          <ol className="list">
            {ranked.map((p, i) => (
              <li key={p.id} className={p.id === myId ? "you" : ""}>
                <span>
                  {i === 0 ? "👑 " : `${i + 1}. `}
                  {p.name}
                </span>
                <span className="metres-tag">{p.score}m</span>
              </li>
            ))}
          </ol>
          {isHost ? (
            <button
              className="btn big block"
              onClick={() => {
                sfx.honk();
                send({ type: "start" });
              }}
            >
              Play again
            </button>
          ) : (
            <p className="eyebrow" style={{ textAlign: "center", margin: 0 }}>
              The host can start another chase
            </p>
          )}
        </div>
      </div>
    );
  }

  const myMetres = me?.score ?? 0;
  return (
    <div className="screen">
      <GameScene ref={scene} climbers={climbers} groundFraction={0.5} focusFraction={0.66} />
      <div className="screen-ui">
        <div className="hud">
          <div className="hud-row">
            <Link href="/chase" className="hud-box icon-btn" aria-label="Leave room">
              ◀
            </Link>
            <div className="hud-box">
              ROOM {code}
              {room && room.phase !== "lobby" ? (
                <div className="pips" aria-label={`Round ${room.round + 1}`}>
                  {Array.from({ length: room.totalRounds }, (_, i) => (
                    <span
                      key={i}
                      className={`pip ${
                        i < room.round || room.phase === "finished"
                          ? "honk"
                          : i === room.round
                            ? "now"
                            : ""
                      }`}
                    />
                  ))}
                </div>
              ) : null}
              <ol className="mini-board">
                {ranked.slice(0, 6).map((p) => (
                  <li key={p.id} className={p.id === myId ? "you" : ""}>
                    <span>
                      {p.id === room?.hostId ? "★" : ""}
                      {p.name}
                      {room?.phase === "question" && p.answered ? " ✓" : ""}
                    </span>
                    <span>{p.score}m</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <div className="hud-row">
            <div className="hud-box hud-altitude">
              YOU
              <span className="metres">{myMetres}m</span>
              <span className="hud-zone">{altitudeZone(myMetres)}</span>
            </div>
            <MuteButton />
          </div>
        </div>
        {body}
        {error && room ? (
          <p className="feedback bad" style={{ textAlign: "center" }}>
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
