"use client";

import { useEffect, useId, useRef, useState } from "react";

function Cog() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20">
      <path
        d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M19.4 13.1a7.7 7.7 0 0 0 .05-2.2l1.7-1.3-1.6-2.8-2 .6a7.8 7.8 0 0 0-1.9-1.1L15.2 4h-3.2l-.4 2.3a7.8 7.8 0 0 0-1.9 1.1l-2-.6-1.6 2.8 1.7 1.3a7.7 7.7 0 0 0 0 2.2l-1.7 1.3 1.6 2.8 2-.6c.6.46 1.22.84 1.9 1.1l.4 2.3h3.2l.4-2.3c.68-.26 1.3-.64 1.9-1.1l2 .6 1.6-2.8-1.7-1.3Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SpaceSettings({ children }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();


  const dialog=useRef(null);
  useEffect(()=>{if(open)dialog.current?.showModal()},[open]);
  return <div className="space-settings">
    <button type="button" className="icon-btn" aria-expanded={open} aria-controls={panelId} aria-label="Space settings" onClick={()=>setOpen(true)}><Cog/></button>
    <dialog ref={dialog} id={panelId} className="studio-drawer" aria-label="Space settings" onClose={()=>setOpen(false)}>
      <button type="button" className="btn btn-secondary" onClick={()=>dialog.current.close()}>Close settings</button>
      {open&&children}
    </dialog>
  </div>
}
