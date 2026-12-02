'use client';

import { useId, useState } from 'react';
import { Info } from 'lucide-react';

export function ProfileHelp({ label, text }: { label: string; text: string }) {
  const id = useId();
  const [open,setOpen] = useState(false);
  return <span className="ccp-help" data-open={open}>
    <button type="button" className="ccp-info" aria-label={'Información: ' + label} aria-expanded={open} aria-describedby={id}
      onPointerEnter={e=>{if(e.pointerType==='mouse')setOpen(true);}} onPointerLeave={e=>{if(e.pointerType==='mouse')setOpen(false);}} onClick={()=>setOpen(v=>!v)} onBlur={()=>setOpen(false)} onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);e.preventDefault();}}}>
      <Info size={19} aria-hidden="true"/>
    </button>
    <span className="ccp-help-text" id={id} role="tooltip">{text}</span>
  </span>;
}
