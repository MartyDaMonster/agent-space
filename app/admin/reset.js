"use server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { commitReset, previewReset } from "@/lib/workspace-reset";

export async function workspaceResetAction(_state, form) {
  const session = await auth();
  try {
    if (form.get("step") !== "apply") return await previewReset(session);
    const result = await commitReset(session, {
      fingerprint: form.get("fingerprint"),
      confirmation: form.get("confirmation")
    });
    if (result.done) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    if (["55P03", "P0101", "P0102"].includes(error?.code)) {
      return { error: "The workspace changed or is busy. Review it again." };
    }
    return { error: "Couldn’t verify reset status. Refresh and review the workspace before retrying." };
  }
}
