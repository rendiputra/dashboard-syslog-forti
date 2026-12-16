import { Info } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * Standard metric-methodology disclosure. Compatible with existing pages:
 * renders a token-styled trigger button with a 44px hit area.
 */
export function MetricMethodologyBadge() {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            Syslog volume accounting
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-sm">
          <p className="font-semibold">Traffic volume accounting (syslog)</p>
          <p className="mt-1 text-pretty">
            Bandwidth comes from FortiGate syslog volume accounting (eff_sentbyte/eff_rcvdbyte),
            not wire-rate or SNMP ifHCInOctets precision. CPS (connections per second) comes
            exclusively from perf-stat telemetry (setup_rate_cps), never from traffic log row counts.
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
