"use client";

import { copyInstructionsLabel, maskLiveKey, setupNotes } from "@/lib/stage2";

import { useState } from "react";
import { connectorCheckPrompt } from "@/lib/claude-setup";

export function ConnectorGuide({ slug }) {
  const [status, setStatus] = useState("");
  const prompt = connectorCheckPrompt(slug);
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus("Copied. Paste this check into Claude Cowork.");
    } catch {
      setStatus("Select and copy the check below.");
    }
  }
  return (
    <section className="connector-guide">
      <h3>Claude Cowork · Shared Figma tasks</h3>
      <ol>
        <li>Open your space. Under Settings → Bots in this space, select @{slug} and save.</li>
        <li>Under People &amp; bots → My contribution, set up the helper and save preferences.</li>
        <li>Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">Claude Connectors</a> and connect Botomatic. Select your space and @{slug}, then choose Allow Claude.</li>
      </ol>
      <p>No secret key is needed. If Botomatic is missing, ask your Claude organisation owner to add <code>https://botomatic.dev/api/mcp</code> with OAuth and automatic registration (DCR).</p>
      <button className="btn" type="button" onClick={copy}>Copy connector check</button>
      {status && <p role="status">{status}</p>}
      <p>{prompt}</p>
    </section>
  );
}

export function SetupSteps({
  slug,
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
      {code ? (
        <>
          <ConnectorGuide key={slug} slug={slug} />
          <details>
            <summary>Optional · Claude Code and private board API key</summary>
            <div className="setup-steps">{keyStep}{promptStep}</div>
          </details>
        </>
      ) : <>{promptStep}{keyStep}</>}
    </div>
  );
}
