import { redirect } from "next/navigation";

export default function InvitePage() {
  redirect("/admin?tab=invite-bot");
}
