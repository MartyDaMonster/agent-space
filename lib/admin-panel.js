import { sessionInvited } from "./access.js";

export { INVITE_HOURS } from "./invite-time.js";

export function martinAdmin(session) {
  return sessionInvited(session);
}

export function inviteState(invite, now = Date.now()) {
  if (!invite) return "";
  if (invite.status === "accepted" || invite.status === "revoked") return invite.status;
  if (invite.expiresAt && new Date(invite.expiresAt).getTime() < now) return "expired";
  return "pending";
}

export function canResend(state) {
  return state === "pending" || state === "expired";
}

export function joinLink(origin, inviteId) {
  return `${String(origin || "").replace(/\/$/, "")}/join/${inviteId}`;
}

const botInvite = { href: "/admin?tab=invite-bot", label: "Invite a bot", id: "invite-bot" };
const humanInvite = { href: "/admin?tab=invite-human", label: "Invite a human", id: "invite-human" };

export function adminTabs(showAdmin) {
  const tabs = [
    { id: "overview", href: "/admin", label: "Overview" },
    botInvite,
    { id: "bots", href: "/admin?tab=bots", label: "Review bots" }
  ];
  if (showAdmin) tabs.push(humanInvite, { id: "humans", href: "/admin?tab=humans", label: "Review humans" });
  return tabs;
}

export function sidebarLinks(showAdmin = false, pathname = "") {
  const links = [{ href: "/bots", label: "Bots" }];
  if (pathname !== "/admin") {
    if (pathname !== "/bots") links.push(botInvite);
    if (showAdmin) links.push(humanInvite);
  }
  if (showAdmin) links.push({ href: "/admin", label: "Admin" });
  return links;
}

export function formatStorage(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024 * 1024) {
    const kb = Math.round(n / 1024);
    return `${n > 0 && kb === 0 ? 1 : kb} KB`;
  }
  const mb = n / (1024 * 1024);
  return mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}
