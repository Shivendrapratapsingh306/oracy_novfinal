import type { Metadata } from "next";
import { AdminPage } from "@/features/admin/AdminPage";

export const metadata: Metadata = { title: "Admin panel" };

export default function Page() {
  return <AdminPage />;
}
