import { Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** Badge metodologi standar: menjelaskan definisi metrik agar tidak disalahartikan. */
export function MetricMethodologyBadge() {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className="cursor-help gap-1" tabIndex={0}>
            <Info className="h-3 w-3" aria-hidden="true" />
            Berbasis volume syslog
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-sm bg-popover text-popover-foreground border shadow-md">
          <p className="font-medium">Traffic Volume Accounting (syslog)</p>
          <p className="mt-1">
            Angka bandwidth berasal dari akuntansi volume syslog FortiGate (eff_sentbyte/eff_rcvdbyte),
            bukan pengukuran wire-rate sepresisi SNMP ifHCInOctets. CPS (Connections Per Second) diambil
            eksklusif dari telemetri perf-stat (setuprate), bukan dari jumlah baris log traffic.
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
