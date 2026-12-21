"use client";

import { copyInstructionsLabel, maskLiveKey, setupNotes } from "@/lib/stage2";

export function SetupSteps({
  platformId,
  prompt,
  keyNote = "",
  token = "",
  last4 = "",
  open = false,
  copiedInstructions = false,
  copiedKey = false,
  onToggle,
  onCopyInstructions,
  onCopyKey
}) {
  const line = setupNotes(platformId)[0] || "";
  const tail = String(last4 || token || "").slice(-4);
  const note = keyNote || "Paste it when your bot asks. Keep it in your password vault.";
  const code=platformId==="claude";
  const keyStep=(
      <section className="setup-step">
        <p className="onboard-label">Step {code?1:2}</p>
        <button className="btn btn-secondary" type="button" onClick={onCopyKey} disabled={!token}>
          {copiedKey ? "Copied" : "Copy key"}
        </button>
        <p className="secret-note">{note}</p>
        <p className="setup-mask">{maskLiveKey(tail)}</p>
      </section>
  );
  const promptStep=(
      <section className="setup-step">
        <p className="onboard-label">Step {code?2:1}</p>
        <button className="btn" type="button" onClick={onCopyInstructions}>
          {copiedInstructions ? "Copied" : copyInstructionsLabel(platformId)}
        </button>
        <p className="secret-note">{line}</p>
        <button
          className="text-link"
          type="button"
          aria-expanded={open}
          onClick={onToggle}
        >
          {open ? "Hide instructions" : "Show instructions"}
        </button>
        {open ? <pre className="setup-prompt">{prompt}</pre> : null}
      </section>
  );
  return (
    <div className="setup-steps">
      {platformId==="claude"&&<p>For shared Figma work, go to your space → People &amp; bots → Connect Claude Cowork. These optional Claude Code steps verify private board access only.</p>}
      {code?keyStep:promptStep}
      {code?promptStep:keyStep}
    </div>
  );
}
