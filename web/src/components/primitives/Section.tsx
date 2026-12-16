import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SectionProps {
  id?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Section({ id, title, description, actions, children, className }: SectionProps) {
  const generatedId = useId();
  const headingId = `${id ?? generatedId}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("space-y-4", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id={headingId} className="type-section-title">
            {title}
          </h2>
          {description ? (
            <div className="max-w-3xl text-sm text-muted-foreground text-pretty">{description}</div>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
