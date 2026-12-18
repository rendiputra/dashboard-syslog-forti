import { CopyButton } from "@/components/primitives/CopyButton";
import { cn } from "@/lib/utils";

export interface MonoTextProps {
  value: string;
  label?: string;
  copyable?: boolean;
  className?: string;
}

export function MonoText({ value, label, copyable = false, className }: MonoTextProps) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1">
      <code
        className={cn("type-mono-data min-w-0 truncate", className)}
        translate="no"
        title={label ? `${label}: ${value}` : value}
      >
        {value}
      </code>
      {copyable ? <CopyButton value={value} label={label ?? "value"} /> : null}
    </span>
  );
}
