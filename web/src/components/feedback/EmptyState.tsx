import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  title?: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({ title, description, actionLabel, onAction, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center gap-3 py-10 text-center", className)}>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="h-12 w-12 text-muted-foreground"
      >
        <rect x="12" y="14" width="40" height="36" rx="6" />
        <path d="M22 26h20M22 34h14M22 42h10" />
        <path d="M44 46l6 6M50 46l-6 6" />
      </svg>
      {title ? <p className="type-card-title">{title}</p> : null}
      <p className="max-w-md text-sm text-muted-foreground text-pretty">{description}</p>
      {actionLabel && onAction ? (
        <Button type="button" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
