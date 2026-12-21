import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { UI_COPY, type Lang } from './i18n';

export type SheetSnap = 'peek' | 'half' | 'full';

interface BottomSheetProps {
  lang: Lang;
  summaryLine: string;
  statusTone: 'free' | 'paid' | 'forbidden' | 'unknown';
  children: ReactNode;
}

const SNAP_ORDER: SheetSnap[] = ['peek', 'half', 'full'];

export function BottomSheet({
  lang,
  summaryLine,
  statusTone,
  children,
}: BottomSheetProps) {
  const t = UI_COPY[lang];
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const dragStartY = useRef<number | null>(null);

  function cycleSnap() {
    setSnap((prev) => {
      if (prev === 'peek') return 'half';
      if (prev === 'half') return 'full';
      return 'peek';
    });
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    dragStartY.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (dragStartY.current === null) return;
    const delta = e.clientY - dragStartY.current;
    setDragOffsetY(Math.max(-140, Math.min(180, delta)));
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    if (dragStartY.current === null) return;
    const delta = e.clientY - dragStartY.current;
    dragStartY.current = null;
    setDragOffsetY(0);

    if (Math.abs(delta) < 18) {
      cycleSnap();
      return;
    }

    const idx = SNAP_ORDER.indexOf(snap);
    if (delta < -40 && idx < SNAP_ORDER.length - 1) {
      setSnap(SNAP_ORDER[idx + 1]);
    } else if (delta > 40 && idx > 0) {
      setSnap(SNAP_ORDER[idx - 1]);
    }
  }

  return (
    <section
      className={`mobile-bottom-sheet snap-${snap}`}
      style={
        dragOffsetY !== 0
          ? { transform: `translateY(calc(var(--sheet-y) + ${dragOffsetY}px))` }
          : undefined
      }
      aria-label={summaryLine}
    >
      <div
        className="sheet-handle-area"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <button
          type="button"
          className="sheet-handle-btn"
          aria-label={snap === 'full' ? t.sheetCollapse : t.sheetExpand}
          onClick={(e) => {
            e.stopPropagation();
            cycleSnap();
          }}
        >
          <span className="sheet-grip" aria-hidden="true" />
        </button>
        <div className="sheet-summary-row">
          <span className={`sheet-status-dot tone-${statusTone}`} aria-hidden="true" />
          <span className="sheet-summary-text">{summaryLine}</span>
        </div>
      </div>

      <div className="sheet-scroll-body">{children}</div>
    </section>
  );
}
