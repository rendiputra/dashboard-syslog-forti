import { useState } from "react";
import { useAuth } from "@/providers/AuthProvider";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import {
  useBandwidth,
  useDestinations,
  usePolicies,
  useSankey,
  useServices,
  useTalkers,
} from "@/lib/api/moduleQueries";
import { Badge } from "@/components/ui/badge";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { MetricMethodologyBadge } from "@/components/primitives/MetricMethodologyBadge";
import { PageHeader } from "@/components/primitives/PageHeader";
import { BandwidthPanel, type BandwidthGroupBy } from "./components/BandwidthPanel";
import { TalkersPanel } from "./components/TalkersPanel";
import { DestinationsPanel } from "./components/DestinationsPanel";
import { ServicesPanel } from "./components/ServicesPanel";
import { SankeyPanel } from "./components/SankeyPanel";
import { PoliciesPanel } from "./components/PoliciesPanel";

export { filteredPolicies } from "./traffic-utils";

export function TrafficPage() {
  const filters = useGlobalFilters();
  const { user } = useAuth();
  const [groupBy, setGroupBy] = useState<BandwidthGroupBy>("");

  const canUseEngineerView = user?.role === "admin" || user?.role === "network_engineer";
  const isEngineer = filters.view === "eng" && canUseEngineerView;

  const bandwidth = useBandwidth(filters, groupBy || undefined);
  const talkers = useTalkers(filters, 20);
  const destinations = useDestinations(filters, 20);
  const services = useServices(filters, 20);
  const sankey = useSankey(filters, 50);
  const policies = usePolicies(filters, 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Traffic & endpoint tracing"
        subtitle="Syslog-based traffic volume, top talkers, destinations, services, flows, and policy hygiene for the selected range."
        metadata={
          <>
            <Badge variant="secondary" className="min-h-11 px-3">
              {isEngineer ? "Engineer view" : "Executive view"}
            </Badge>
            <MetricMethodologyBadge />
            <InfoTooltip
              label="About traffic volume and session metrics"
              content="Traffic volume uses syslog-based accounting (eff_sentbyte/eff_rcvdbyte), not wire-rate SNMP. Closed sessions exclude session-start and keep-alive log IDs. CPS is sourced only from device health setup_rate_cps telemetry, never from traffic log counts."
            />
          </>
        }
      />

      <BandwidthPanel
        filters={filters}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
        query={bandwidth}
      />

      <div className="grid min-w-0 gap-6 xl:grid-cols-2">
        <TalkersPanel filters={filters} isEngineer={isEngineer} query={talkers} />
        <DestinationsPanel filters={filters} isEngineer={isEngineer} query={destinations} />
      </div>

      <ServicesPanel filters={filters} query={services} />

      <SankeyPanel filters={filters} isEngineer={isEngineer} query={sankey} />

      <PoliciesPanel filters={filters} isEngineer={isEngineer} query={policies} />
    </div>
  );
}
