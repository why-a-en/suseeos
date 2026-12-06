import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

// "/" has no content of its own — each role lands on its own dedicated
// screen (PRD §4): its leading tab in (dashboard)/layout.tsx.
const LANDING = { admin: "/insights", support_agent: "/orders", supplier: "/purchase-queue" } as const;

export default async function DashboardHome() {
  const user = await requireUser();
  redirect(LANDING[user.role]);
}
