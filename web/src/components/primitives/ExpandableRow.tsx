import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ExpandableRowProps {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  toggleLabel?: string;
  className?: string;
  contentClassName?: string;
}

/** Accessible forensic-detail disclosure with a 44px toggle target. */
export function ExpandableRow({
  summary,
  children,
  defaultOpen = false,
  open,
  onOpenChange,
  toggleLabel,
  className,
  contentClassName,
}: ExpandableRowProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : internalOpen;
  const regionId = useId();

  function toggle() {
    const next = !isOpen;
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  }

  return (
    <div className={cn("rounded-lg border border-border bg-card", className)}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={regionId}
        aria-label={toggleLabel}
        onClick={toggle}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-4 py-2 text-left text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span className="min-w-0">{summary}</span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      <div
        id={regionId}
        hidden={!isOpen}
        className={cn("border-t border-border px-4 py-3", contentClassName)}
      >
        {children}
      </div>
    </div>
  );
}
