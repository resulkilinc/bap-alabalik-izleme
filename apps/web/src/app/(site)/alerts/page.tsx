import type { Metadata } from "next";
import { AlertsView } from "./AlertsView";

export const metadata: Metadata = { title: "Alarm geçmişi" };

export default function Page() {
  return <AlertsView />;
}
