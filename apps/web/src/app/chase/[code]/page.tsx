import type { Metadata } from "next";
import Link from "next/link";
import { ROOM_CODE_PATTERN } from "@goose/core";
import { ChaseRoom } from "./ChaseRoom";

export const metadata: Metadata = { title: "Goose Chase" };

export default async function RoomPage(props: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ create?: string }>;
}) {
  const { code: rawCode } = await props.params;
  const { create } = await props.searchParams;
  const code = rawCode.toUpperCase();
  if (!ROOM_CODE_PATTERN.test(code)) {
    return (
      <div className="screen" style={{ display: "grid", placeItems: "center" }}>
        <div className="panel dark stack" style={{ maxWidth: 420, margin: 12 }}>
          <p className="prompt">That isn&apos;t a valid room code.</p>
          <Link href="/chase" className="btn block">
            Back to Goose Chase
          </Link>
        </div>
      </div>
    );
  }
  return <ChaseRoom code={code} create={create === "1"} />;
}
