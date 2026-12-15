import type { Metadata } from "next";
import { HistoryView } from "./HistoryView";

export const metadata: Metadata = { title: "Geçmiş veriler" };

export default function Page() {
  return <HistoryView />;
}
