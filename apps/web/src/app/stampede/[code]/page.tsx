import type { Metadata } from "next";
import Link from "next/link";
import { ROOM_CODE_PATTERN } from "@darkhorse/core";
import { StampedeRoom } from "./StampedeRoom";

export const metadata: Metadata = { title: "Stampede room" };

export default async function RoomPage(props: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ create?: string }>;
}) {
  const { code: rawCode } = await props.params;
  const { create } = await props.searchParams;
  const code = rawCode.toUpperCase();
  if (!ROOM_CODE_PATTERN.test(code)) {
    return (
      <div className="card stack">
        <p>That isn&apos;t a valid room code.</p>
        <Link href="/stampede" className="btn secondary">
          Back to Stampede
        </Link>
      </div>
    );
  }
  return <StampedeRoom code={code} create={create === "1"} />;
}
