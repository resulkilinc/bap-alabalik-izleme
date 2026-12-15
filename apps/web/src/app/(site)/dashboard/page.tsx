import type { Metadata } from "next";
import { DashboardView } from "./DashboardView";

export const metadata: Metadata = { title: "Canlı panel" };

export default function DashboardPage() {
  return <DashboardView />;
}
