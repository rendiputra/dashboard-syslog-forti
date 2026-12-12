import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface CopyableMonoProps {
  value: string;
  label?: string;
  className?: string;
}

/** Teks monospace (IP/MAC/UUID/sessionid) dengan tombol salin 1-klik + aria-live. */
export function CopyableMono({ value, label, className }: CopyableMonoProps) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard tidak tersedia — nilai tetap terlihat untuk disalin manual */
    }
  }

  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      <code className="truncate font-mono text-xs" translate="no" title={label ?? value}>
        {value}
      </code>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-6 w-6 shrink-0"
        onClick={copy}
        aria-label={copied ? "Tersalin" : `Salin ${label ?? value}`}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </Button>
      <span aria-live="polite" className="sr-only">
        {copied ? "Tersalin ke papan klip" : ""}
      </span>
    </span>
  );
}
