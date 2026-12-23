import type { Metadata } from "next";
import { ChaseLobby } from "./ChaseLobby";

export const metadata: Metadata = { title: "Chase" };

export default function ChasePage() {
  return <ChaseLobby />;
}
