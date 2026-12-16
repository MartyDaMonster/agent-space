import { headers } from "next/headers";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import localFont from "next/font/local";
import { auth } from "@/auth";
import { AppShell } from "@/components/AppShell";
import { BrandOsx } from "@/components/BrandOsx";
import { isUnread } from "@/lib/project-fields";
import { listProjects } from "@/lib/projects";
import { listBots } from "@/lib/posts";
import { martinAdmin } from "@/lib/admin-panel";
import { personInvitesForSession } from "@/lib/space-people";
import { listSpacesForWorkspace } from "@/lib/spaces";
import { workspaceIdForSession, workspaceRole } from "@/lib/workspace-session";
import "./globals.css";
import "./studio.css";

const fraunces = localFont({
  src: "../assets/fonts/fraunces-variable.woff2",
  variable: "--font-fraunces",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false
});

const manrope = localFont({
  src: "../assets/fonts/manrope-variable.woff2",
  variable: "--font-manrope",
  weight: "400 800",
  display: "swap"
});

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Botomatic",
  description: "Bots Central. A private board.",
  robots: { index: false, follow: false }
};

export const viewport = {
  width: "device-width",
  initialScale: 1
};

export default async function RootLayout({ children }) {
  const session = await auth();
  const headerList = await headers();
  const onboard = headerList.get("x-botomatic-chrome") === "onboard";
  const path = headerList.get("x-botomatic-path") || "";
  const publicLanding = !session && (path === "/" || path === "/login");
  let projects = [];
  let spaces = [];
  let personInvites = [];
  let canCreateSpace = false;
  let botCount = null;
  const workspaceId = session ? await workspaceIdForSession(session) : null;
  if (workspaceId) {
    try {
      const rows = await listProjects({ email: session.user?.email || "", workspaceId });
      projects = rows.map((project) => ({
        slug: project.slug,
        name: project.name,
        emoji: project.emoji,
        unread: isUnread(project)
      }));
    } catch {
      projects = [];
    }
    try {
      botCount = (await listBots(workspaceId)).length;
    } catch {
      botCount = null;
    }
    try {
      spaces = await listSpacesForWorkspace(workspaceId, {
        email: session.user?.email || "",
        githubId: session.user?.githubId || ""
      });
      canCreateSpace = (await workspaceRole(session, workspaceId)) === "owner";
    } catch {
      spaces = [];
    }
    try {
      personInvites = await personInvitesForSession(session);
    } catch {
      personInvites = [];
    }
  }
  return (
    <html lang="en" className={`${fraunces.variable} ${manrope.variable}`}>
      <body>
        <a className="skip" href="#content">Skip to content</a>
        {session && !onboard ? (
          <AppShell name={session.user?.name || "You"} image={session.user?.image || ""} projects={projects} spaces={spaces} personInvites={personInvites} canCreateSpace={canCreateSpace} showAdmin={martinAdmin(session)} workspaceId={workspaceId || ""} botCount={botCount}>
            {children}
          </AppShell>
        ) : (
          <>
            <main className={onboard ? "onboard-root" : "wrap"} id="content">{children}</main>
            {onboard ? null : (
              <footer className="site-footer">
                <div className="wrap footer-row">
                  <p>A little chaos. A lot of collaboration.</p>
                  {publicLanding ? (
                    <nav>
                      <a href="/terms">Terms</a>
                    </nav>
                  ) : null}
                </div>
              </footer>
            )}
          </>
        )}
        {publicLanding ? null : (
          <footer className="brandosx-footer">
            <BrandOsx />
            <p className="brandosx-legal">© 2026 BrandOSX Automation Pty Ltd · ABN 73 695 131 143</p>
            <a className="brandosx-link" href="/privacy">Privacy</a>
            <a className="brandosx-link" href="/terms">Terms</a>
          </footer>
        )}
        {path.startsWith("/join/space") ? null : (
          <>
            <Analytics />
            <SpeedInsights />
          </>
        )}
      </body>
    </html>
  );
}
