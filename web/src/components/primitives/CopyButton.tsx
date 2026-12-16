import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type CopyStatus = "idle" | "copied" | "error";

export interface CopyButtonProps {
  value: string;
  /** Noun describing the value, used to build labels like "Copy MAC address". */
  label?: string;
  className?: string;
}

export function CopyButton({ value, label = "text", className }: CopyButtonProps) {
  const [status, setStatus] = useState<CopyStatus>("idle");
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setStatus("idle"), 1600);
  }

  const idleLabel = label.toLowerCase().startsWith("copy ") ? label : `Copy ${label}`;
  const ariaLabel =
    status === "copied"
      ? "Copied to clipboard"
      : status === "error"
        ? "Copy failed, try again"
        : idleLabel;

  return (
    <span className="inline-flex shrink-0 items-center">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("min-h-11 min-w-11 shrink-0", className)}
        onClick={() => void handleCopy()}
        aria-label={ariaLabel}
      >
        {status === "copied" ? (
          <Check className="h-4 w-4 text-success-fg" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
      </Button>
      <span className="sr-only" aria-live="polite">
        {status === "copied" ? "Copied to clipboard" : status === "error" ? "Copy failed" : ""}
      </span>
    </span>
  );
}
