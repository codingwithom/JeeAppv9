import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Folder, FolderOpen, X, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ContextMenuItem {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
}

export interface ContextMenuState {
  x: number;
  y: number;
  title?: string;
  items: ContextMenuItem[];
}

export const LONG_PRESS_MS = 2000;
const MOVE_CANCEL_PX = 10;

/**
 * Returns event handlers supporting:
 * - Desktop PC: Right-click (onContextMenu)
 * - Phone / Touch: 2-second hold (onTouchStart/Move/End/Cancel), cancelled automatically if user scrolls
 */
export function makeContextMenuTriggers(
  onOpen: (x: number, y: number) => void,
  stopPropagation = true
): {
  onContextMenu: (e: React.MouseEvent) => void;
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
  onTouchEnd: () => void;
  onTouchCancel: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let startX = 0;
  let startY = 0;

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      if (stopPropagation) e.stopPropagation();
      onOpen(e.clientX, e.clientY);
    },
    onTouchStart: (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (stopPropagation) e.stopPropagation();
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      clear();
      timer = setTimeout(() => {
        timer = null;
        try {
          if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
            navigator.vibrate(25);
          }
        } catch {}
        onOpen(startX, startY);
      }, LONG_PRESS_MS);
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (timer === null || e.touches.length !== 1) return;
      const touch = e.touches[0];
      if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > MOVE_CANCEL_PX) {
        clear();
      }
    },
    onTouchEnd: clear,
    onTouchCancel: clear,
  };
}

interface FloatingContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

/**
 * Portal-rendered floating context menu that clamps inside the viewport
 * and closes on outside click, Escape, or scroll.
 */
export function FloatingContextMenu({ menu, onClose }: FloatingContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!menu) return;
    const el = ref.current;
    const mw = el?.offsetWidth ?? 210;
    const mh = el?.offsetHeight ?? 200;
    const pad = 10;
    const left = Math.min(Math.max(pad, menu.x), window.innerWidth - mw - pad);
    const top = Math.min(Math.max(pad, menu.y), window.innerHeight - mh - pad);
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onScroll = () => onClose();

    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  return createPortal(
    <div
      ref={ref}
      style={{ left: pos.left, top: pos.top }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[9999] min-w-[205px] rounded-xl bg-popover/95 backdrop-blur-md border border-border shadow-2xl p-1.5 text-popover-foreground animate-in fade-in zoom-in-95 duration-100 select-none"
    >
      {menu.title && (
        <div className="px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider truncate border-b border-border/60 mb-1">
          {menu.title}
        </div>
      )}
      {menu.items.map((item, idx) => {
        const Icon = item.icon;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {item.dividerBefore && <div className="h-px bg-border/60 my-1" />}
            <button
              type="button"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                onClose();
                item.onClick();
              }}
              className={cn(
                "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors text-left cursor-pointer",
                item.destructive
                  ? "text-red-500 hover:bg-red-500/10"
                  : "text-foreground hover:bg-accent",
                item.disabled && "opacity-40 cursor-not-allowed hover:bg-transparent"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          </React.Fragment>
        );
      })}
    </div>,
    document.body
  );
}

export interface MoveDestination {
  id: string;
  label: string;
  subLabel?: string;
  depth?: number;
}

interface DestinationPickerModalProps {
  open: boolean;
  title: string;
  itemName: string;
  destinations: MoveDestination[];
  onClose: () => void;
  onSelect: (destId: string) => void;
}

/**
 * Clean folder picker modal used by Move actions across PDF, Saves, and Video pages.
 */
export function DestinationPickerModal({
  open,
  title,
  itemName,
  destinations,
  onClose,
  onSelect,
}: DestinationPickerModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (open) setSelectedId(destinations[0]?.id ?? null);
  }, [open, destinations]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9998] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border/70">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-foreground truncate">{title}</h3>
            <p className="text-xs text-muted-foreground truncate mt-0.5">
              Moving: <span className="font-semibold text-foreground">{itemName}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {destinations.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No other folders available. Create a folder first.
            </p>
          ) : (
            destinations.map((dest) => {
              const active = selectedId === dest.id;
              return (
                <button
                  key={dest.id}
                  type="button"
                  onClick={() => setSelectedId(dest.id)}
                  style={{ paddingLeft: `${12 + (dest.depth ?? 0) * 18}px` }}
                  className={cn(
                    "w-full flex items-center gap-2.5 pr-3 py-2.5 rounded-xl text-left text-sm transition-all cursor-pointer border",
                    active
                      ? "bg-primary/10 border-primary/40 text-primary font-semibold"
                      : "border-transparent hover:bg-muted text-foreground"
                  )}
                >
                  {active ? (
                    <FolderOpen className="h-4 w-4 shrink-0 text-primary" />
                  ) : (
                    <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{dest.label}</div>
                    {dest.subLabel && (
                      <div className="text-xs text-muted-foreground truncate font-normal">
                        {dest.subLabel}
                      </div>
                    )}
                  </div>
                  {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-border/70 bg-muted/20">
          <Button variant="outline" size="sm" onClick={onClose} className="rounded-xl text-xs">
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!selectedId}
            onClick={() => {
              if (selectedId) onSelect(selectedId);
              onClose();
            }}
            className="rounded-xl text-xs font-semibold"
          >
            Move Here
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
