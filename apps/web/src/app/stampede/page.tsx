import type { Metadata } from "next";
import { StampedeLobby } from "./StampedeLobby";

export const metadata: Metadata = { title: "Stampede" };

export default function StampedePage() {
  return <StampedeLobby />;
}
