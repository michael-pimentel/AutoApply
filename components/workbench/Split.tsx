'use client';

import { useEffect, useState } from 'react';

/** A side panel you can resize by dragging its inner edge (or with the arrow keys). Width is remembered. */
export default function SidePanel({ id, side, width, min, max, label, children }: { id: string; side: 'left' | 'right'; width: number; min: number; max: number; label: string; children: React.ReactNode }) {
    const [w, setW] = useState(width);
    const key = `panel:${id}`;
    useEffect(() => { const saved = Number(localStorage.getItem(key)); if (saved) setW(Math.min(max, Math.max(min, saved))); }, [key, min, max]);
    const set = (n: number) => { const v = Math.min(max, Math.max(min, n)); setW(v); localStorage.setItem(key, String(v)); };
    return (
        <aside aria-label={label} style={{ width: w }} className={`relative flex h-full min-h-0 shrink-0 flex-col bg-wb-side ${side === 'left' ? 'border-r' : 'border-l'} border-wb-line`}>
            {children}
            <div role="separator" aria-orientation="vertical" aria-label={`Resize ${label}`} aria-valuenow={w} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
                onKeyDown={e => { const d = e.key === 'ArrowLeft' ? -16 : e.key === 'ArrowRight' ? 16 : 0; if (d) { e.preventDefault(); set(w + (side === 'left' ? d : -d)); } }}
                onPointerDown={e => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const from = e.clientX, start = w, el = e.currentTarget;
                    el.onpointermove = m => set(start + (side === 'left' ? m.clientX - from : from - m.clientX));
                    el.onpointerup = () => { el.onpointermove = null; el.onpointerup = null; };
                }}
                className={`absolute inset-y-0 z-20 w-1 cursor-col-resize hover:bg-wb-accent focus-visible:bg-wb-accent focus:outline-none ${side === 'left' ? '-right-0.5' : '-left-0.5'}`} />
        </aside>
    );
}
