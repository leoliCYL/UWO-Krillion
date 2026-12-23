"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  STAMPEDE_NAME_MAX,
  type ClientMessage,
  type Feedback,
  type RoomView,
  type RoundResult,
  type ServerMessage,
} from "@darkhorse/core";
import { TierChip } from "@/components/TierChip";
import { readName, stampedePlayerId, writeName } from "@/lib/player-name";

const STAMPEDE_URL = process.env.NEXT_PUBLIC_STAMPEDE_URL ?? "ws://localhost:8787";
const subscribe = () => () => {};

type Status = "connecting" | "open" | "closed";

const FEEDBACK_TEXT: Record<Exclude<Feedback, "correct">, string> = {
  wrong: "Not on the list. Keep going!",
  ambiguous: "Close to more than one answer. Be more specific.",
  invalid: "Type a real answer.",
  too_late: "Too late, the round is over.",
};

export function StampedeRoom({ code, create }: { code: string; create: boolean }) {
  const savedName = useSyncExternalStore(subscribe, readName, () => "");
  const [joinedName, setJoinedName] = useState<string | null>(null);
  const name = joinedName ?? savedName;

  if (!name) {
    return (
      <NameForm
        onSubmit={(n) => {
          writeName(n);
          setJoinedName(n);
        }}
      />
    );
  }
  return <Room code={code} create={create} name={name} />;
}

function NameForm({ onSubmit }: { onSubmit: (name: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      className="card stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) onSubmit(value.trim());
      }}
    >
      <label className="label" htmlFor="name">
        Pick a name to join
      </label>
      <input
        id="name"
        className="input"
        value={value}
        maxLength={STAMPEDE_NAME_MAX}
        onChange={(event) => setValue(event.target.value)}
        autoFocus
      />
      <button className="btn block" disabled={!value.trim()}>
        Join
      </button>
    </form>
  );
}

function Room({ code, create, name }: { code: string; create: boolean; name: string }) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ feedback: Feedback; result?: RoundResult } | null>(
    null,
  );
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [input, setInput] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [myId] = useState(() => (typeof window === "undefined" ? "" : stampedePlayerId()));
  const socketRef = useRef<WebSocket | null>(null);
  const lastPhaseKey = useRef("");

  useEffect(() => {
    const url = `${STAMPEDE_URL}/rooms/${code}/ws${create ? "?create=1" : ""}`;
    const socket = new WebSocket(url);
    socketRef.current = socket;
    const send = (message: ClientMessage) => socket.send(JSON.stringify(message));

    socket.onopen = () => {
      setStatus("open");
      setError(null);
      send({ type: "join", playerId: myId, name });
      if (create) window.history.replaceState(null, "", `/stampede/${code}`);
    };
    socket.onmessage = (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      if (message.type === "state") {
        const phaseKey = `${message.room.phase}:${message.room.round}`;
        if (phaseKey !== lastPhaseKey.current) {
          lastPhaseKey.current = phaseKey;
          setFeedback(null);
          setInput("");
        }
        setRoom(message.room);
        setEndsAt(message.room.endsInMs === null ? null : Date.now() + message.room.endsInMs);
      } else if (message.type === "feedback") {
        setFeedback({ feedback: message.feedback, result: message.result });
        if (message.feedback === "wrong") setInput("");
      } else {
        setError(message.message);
      }
    };
    socket.onclose = () => setStatus("closed");
    socket.onerror = () => setError("Couldn't reach the Stampede server.");

    return () => {
      socket.onclose = null;
      socket.close();
    };
  }, [code, create, name, myId, attempt]);

  useEffect(() => {
    if (endsAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [endsAt]);

  const send = (message: ClientMessage) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };

  if (error && !room) {
    return (
      <div className="card stack">
        <p>{error}</p>
        <Link href="/stampede" className="btn secondary">
          Back to Stampede
        </Link>
      </div>
    );
  }

  if (status === "closed") {
    return (
      <div className="card stack">
        <p>{error ?? "Disconnected from the room."}</p>
        <button
          className="btn"
          onClick={() => {
            setStatus("connecting");
            setError(null);
            setAttempt((n) => n + 1);
          }}
        >
          Reconnect
        </button>
      </div>
    );
  }

  if (!room) return <div className="card muted">Connecting to room {code}…</div>;

  const me = room.players.find((p) => p.id === myId);
  const isHost = room.hostId === myId;
  const secondsLeft = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
  const ranked = [...room.players].sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name),
  );

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="code" aria-label="Room code">
          {room.code}
        </span>
        {room.phase !== "lobby" && room.phase !== "finished" && (
          <span className="pill">
            Round {room.round + 1} of {room.totalRounds}
          </span>
        )}
      </div>

      {room.phase === "lobby" && (
        <div className="card stack">
          <p style={{ margin: 0 }}>
            Share the code <strong>{room.code}</strong> or this page&apos;s link with friends.
          </p>
          {isHost ? (
            <button className="btn block" onClick={() => send({ type: "start" })}>
              Start the Stampede ({room.players.filter((p) => p.connected).length} playing)
            </button>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Waiting for the host to start…
            </p>
          )}
        </div>
      )}

      {room.phase === "question" && room.prompt && (
        <div className="card stack">
          <span className="eyebrow">{room.prompt.category}</span>
          <p className="prompt">{room.prompt.prompt}</p>
          <span className="muted">{secondsLeft}s left</span>
          {me?.answered ? (
            <div>
              {feedback?.result && (
                <div className="row">
                  <strong>{feedback.result.display}</strong>
                  <TierChip tier={feedback.result.tier} />
                </div>
              )}
              <p className="muted">Locked in. Waiting for everyone else…</p>
            </div>
          ) : (
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                if (input.trim()) send({ type: "answer", text: input });
              }}
            >
              <input
                className="input"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Type an answer…"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={80}
                autoFocus
              />
              <button className="btn block" disabled={!input.trim()}>
                Submit
              </button>
            </form>
          )}
          {feedback && feedback.feedback !== "correct" && (
            <p className="feedback warn" role="status">
              {FEEDBACK_TEXT[feedback.feedback]}
            </p>
          )}
        </div>
      )}

      {room.phase === "reveal" && room.prompt && (
        <div className="card stack">
          <span className="eyebrow">Results · next round in {secondsLeft}s</span>
          <p className="prompt">{room.prompt.prompt}</p>
          <ul className="list">
            {room.players.map((p) => (
              <li key={p.id}>
                <span>
                  <strong>{p.name}</strong>
                  <span className="muted" style={{ display: "block" }}>
                    {p.result ? p.result.display : "No answer"}
                  </span>
                </span>
                {p.result ? (
                  <span className="row">
                    <TierChip tier={p.result.tier} />
                    {p.result.bonus > 0 && <span className="pill">+{p.result.bonus} solo</span>}
                  </span>
                ) : (
                  <span className="pill">0</span>
                )}
              </li>
            ))}
          </ul>
          {room.reveal && (
            <div>
              {[...room.reveal]
                .reverse()
                .filter((r) => r.examples.length > 0)
                .map((r) => (
                  <div key={r.tier} className="reveal-row">
                    <div>
                      <TierChip tier={r.tier} />
                    </div>
                    <span>{r.examples.join(", ")}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {room.phase === "finished" && (
        <div className="card stack">
          <div className="score-hero">
            <span className="eyebrow">Winner</span>
            <span className="points" style={{ fontSize: "2rem" }}>
              {ranked[0]?.name ?? "Nobody"}
            </span>
          </div>
          {isHost ? (
            <button className="btn block" onClick={() => send({ type: "start" })}>
              Play again
            </button>
          ) : (
            <p className="muted" style={{ textAlign: "center", margin: 0 }}>
              The host can start another round.
            </p>
          )}
        </div>
      )}

      <div>
        <h2>Players</h2>
        <ul className="list">
          {ranked.map((p) => (
            <li key={p.id} style={{ opacity: p.connected ? 1 : 0.5 }}>
              <span>
                {p.name}
                {p.id === room.hostId ? " 👑" : ""}
                {p.id === myId ? " (you)" : ""}
                {room.phase === "question" && p.answered ? " ✓" : ""}
              </span>
              <span className="points">{p.score}</span>
            </li>
          ))}
        </ul>
      </div>
      {error && <p className="feedback bad">{error}</p>}
    </div>
  );
}
