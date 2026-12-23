import type { Metadata } from "next";
import { DailyGame } from "./DailyGame";

export const metadata: Metadata = { title: "Daily run" };

export default function PlayPage() {
  return <DailyGame />;
}
