import type { Metadata } from "next";
import { ImportPage } from "@/components/analysis/import-page";

export const metadata: Metadata = { title: "Upload a file" };

export default function TransactionsImportPage() {
  return <ImportPage />;
}
