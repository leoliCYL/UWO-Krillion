import type { Metadata } from "next";
import { DailyGame } from "./DailyGame";

export const metadata: Metadata = { title: "Daily climb" };

export default function PlayPage() {
  return <DailyGame />;
}
