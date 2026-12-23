import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import Responses from "./responses";

export const dynamic = "force-dynamic";

export default async function ResponsesPage() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");
  const { data: member } = await db.from("wedding_members").select("wedding_id").eq("user_id", user.id).maybeSingle();
  if (!member?.wedding_id) redirect("/setup");
  let rows = [];
  let failed = false;
  try {
    const { data, error } = await createAdminClient().rpc("wedding_read_general_rsvps", { p_wedding_id: member.wedding_id, p_user_id: user.id });
    if (error) throw error;
    rows = data || [];
  } catch { failed = true; }
  return <Responses rows={rows} failed={failed} />;
}
