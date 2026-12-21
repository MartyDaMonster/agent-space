"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { signOutAction, signOutEverywhereAction } from "@/app/actions";
import { SpaceChoices } from "./PrivateHandoff";
import { Wordmark } from "./Wordmark";
import { Person } from "./Person";
import { PageFade } from "./PageFade";
import { ProjectDialog } from "./ProjectDialog";
import { RenameProject } from "./RenameProject";
import { Toaster } from "./Toaster";
import { requestCompose } from "./compose-bus";
import { SideFoot } from "./SideFoot";
import { AccountLinks } from "./AccountLinks";
import { StartHere } from "./StartHere";
import { MentionBell } from "./MentionBell";
import { declinePersonInviteAction } from "@/app/spaces/actions";

function current(pathname, href) {
  if (href === "/") return pathname === "/";
  if (href === "/projects") return pathname === "/projects" || pathname.startsWith("/p/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SpaceLinks({ spaces, pathname }) {
  const active = spaces.filter((space) => !space.archived);
  const archived = spaces.filter((space) => space.archived);
  const link = (space) => (
    <a className="side-space" key={space.slug} href={`/s/${space.slug}`}
      title={space.name} aria-current={pathname === `/s/${space.slug}` ? "page" : undefined}>
      <span>{space.name}</span>
    </a>
  );
  return (
    <>
      {active.length ? active.map(link) : <p className="side-empty">No active spaces</p>}
      {archived.length > 0 && (
        <details className="side-archive" open={archived.some((space) => pathname === `/s/${space.slug}`)}>
          <summary>Archived ({archived.length})</summary>
          {archived.map(link)}
        </details>
      )}
    </>
  );
}

export function AppShell({ name, image, projects = [], spaces = [], personInvites = [], canCreateSpace = false, activePath = "", showAdmin = false, workspaceId = "", botCount = null, children }) {
  const livePath = usePathname() || "/";
  const pathname = activePath || livePath;
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    function close(event) {
      if (!event.target.closest?.(".account-menu, .me-sheet, .tab-me")) setMenu(false);
    }
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  const links = (
    <>
      <AccountLinks showAdmin={showAdmin} pathname={pathname} />
      <form action={signOutAction}>
        <button type="submit">Sign out</button>
      </form>
      <form action={signOutEverywhereAction}>
        <button type="submit">Sign out of all devices</button>
      </form>
    </>
  );

  return (
    <div className="app-shell">
      <header className="app-bar">
        <a className="brand" href="/">
          <Wordmark heading={false} />
        </a>
        <div className="app-tools">
        <MentionBell />
        <div className="account-menu">
          <button type="button" className="account-trigger" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu((open) => !open)}>
            <Person name={name} image={image} />
            <span className="account-name">{name}</span>
          </button>
          {menu ? <div className="menu-panel" role="menu">{links}</div> : null}
        </div>
        </div>
      </header>
      <div className="app-body">
        <aside className="side-nav" aria-label="App">
          <a className="side-link" href="/" aria-current={current(pathname, "/") ? "page" : undefined}>Private feed</a>
          <div className="side-scroll">
            <p className="side-label">Spaces</p>
            <SpaceLinks spaces={spaces} pathname={pathname} />
            <p className="side-label">Projects</p>
            {projects.length ? projects.map((project) => (
              <div className="side-project" key={project.slug}>
                <a title={project.name} href={`/p/${project.slug}`} aria-current={pathname === `/p/${project.slug}` ? "page" : undefined}>
                  <span>{project.emoji ? `${project.emoji} ` : ""}{project.name}</span>
                  {project.unread ? <span className="activity-dot" /> : null}
                </a>
                {pathname === `/p/${project.slug}` ? (
                  <RenameProject slug={project.slug} name={project.name} className="text-btn side-rename" />
                ) : null}
              </div>
            )) : <p className="side-empty">No projects yet</p>}
          </div>
          <SideFoot pathname={pathname} showAdmin={showAdmin}>
            {canCreateSpace && <a className="btn new-space-btn" href="/s/new">New space</a>}
            <ProjectDialog label="Start a new project" />
          </SideFoot>
        </aside>
        <main className="app-main" id="content">
          {personInvites.length ? (
            <div className="space-invite-banner" role="status">
              {personInvites.map((invite) => (
                <div className="space-row" key={invite.id}>
                  <p>{invite.ownerName} invited you to {invite.spaceName}.</p>
                  <a className="btn" href={`/s/invite/${invite.id}`}>Accept</a>
                  <form action={declinePersonInviteAction}>
                    <input type="hidden" name="inviteId" value={invite.id} />
                    <button className="btn btn-secondary" type="submit">Decline</button>
                  </form>
                </div>
              ))}
            </div>
          ) : null}
          <details className="space-strip"><summary>Shared spaces · {spaces.filter((s) => !s.archived).length}</summary>
            <SpaceLinks spaces={spaces} pathname={pathname} />
            {canCreateSpace ? <a className="btn new-space-btn" href="/s/new">New space</a> : null}
          </details>
          <SpaceChoices.Provider value={spaces}><PageFade>{children}</PageFade></SpaceChoices.Provider>
        </main>
      </div>
      <nav className="tab-bar" aria-label="App">
        <a href="/" aria-label="Private feed" aria-current={current(pathname, "/") ? "page" : undefined}>Private</a>
        <a href="/projects" aria-current={current(pathname, "/projects") ? "page" : undefined}>Projects</a>
        <button type="button" className="tab-post" onClick={() => /^\/s\/[^/]+$/.test(pathname)&&pathname!=="/s/new"?window.location.assign(pathname+"?tab=chat#space-compose"):requestCompose("text")} aria-label="Post">+</button>
        <a href="/bots" data-add-bot="fallback" aria-current={current(pathname, "/bots") ? "page" : undefined}>Bots</a>
        <button type="button" className="tab-me" aria-expanded={menu} onClick={() => setMenu((open) => !open)}>Me</button>
      </nav>
      {menu ? <div className="me-sheet">{links}</div> : null}
      <Toaster />
      {pathname !== "/admin" && <StartHere workspaceId={workspaceId} botCount={botCount} />}
    </div>
  );
}
