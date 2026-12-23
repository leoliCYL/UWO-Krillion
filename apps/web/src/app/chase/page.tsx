import type { Metadata } from "next";
import { ChaseLobby } from "./ChaseLobby";

export const metadata: Metadata = { title: "Goose Chase" };

export default function ChasePage() {
  return <ChaseLobby />;
}
