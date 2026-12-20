import type { Metadata } from "next";
import { SourcesView } from "@/components/income/sources-view";

export const metadata: Metadata = { title: "Earnings sources" };

export default function EarningsSourcesPage() {
  return <SourcesView />;
}
