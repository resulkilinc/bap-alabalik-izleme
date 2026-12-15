import type { Metadata } from "next";
import { PresentationView } from "./PresentationView";

export const metadata: Metadata = { title: "Sunum modu" };

export default function PresentationPage() {
  return <PresentationView />;
}
