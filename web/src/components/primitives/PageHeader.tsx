import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  metadata?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, metadata, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-wrap items-start justify-between gap-4", className)}>
      <div className="min-w-0 space-y-2">
        <h1 className="type-page-title text-balance">{title}</h1>
        {subtitle ? (
          <div className="max-w-3xl text-sm text-muted-foreground text-pretty">{subtitle}</div>
        ) : null}
        {metadata ? <div className="flex flex-wrap items-center gap-2">{metadata}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
