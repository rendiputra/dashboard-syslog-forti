import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useAuth } from "@/providers/AuthProvider";
import { useVpnBruteForce, useVpnSummary } from "@/lib/api/moduleQueries";
import { formatNumber } from "@/lib/format";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { KpiCard } from "@/components/primitives/KpiCard";
import { PageHeader } from "@/components/primitives/PageHeader";
import { VpnSummaryPanel } from "./components/VpnSummaryPanel";
import { BruteForcePanel } from "./components/BruteForcePanel";
import { VpnEventsPanel } from "./components/VpnEventsPanel";

export function VpnPage() {
  const filters = useGlobalFilters();
  const { user } = useAuth();
  const canEvents = user?.role === "admin" || user?.role === "network_engineer";

  const summary = useVpnSummary(filters);
  const brute = useVpnBruteForce(filters, 15);

  const summaryRows = summary.data ?? [];
  const bruteRows = brute.data ?? [];
  const total = summaryRows.reduce((sum, row) => sum + row.count, 0);
  const vpnIpsec = summaryRows
    .filter((row) => {
      const subtype = row.subtype.toLowerCase();
      return subtype.includes("vpn") || subtype.includes("ipsec");
    })
    .reduce((sum, row) => sum + row.count, 0);
  const sslFails = bruteRows.reduce((sum, row) => sum + row.fails, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="VPN, remote access & authentication"
        subtitle="SSL-VPN and IPsec activity, ssl-login-fail brute-force detection, and authentication events for the selected range."
        metadata={
          <InfoTooltip
            label="About VPN and authentication telemetry"
            content="VPN and authentication events come from FortiGate event logs. Brute-force detection filters ssl-login-fail actions or reasons, grouped by remote IP and user."
          />
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Total VPN & auth events"
          value={formatNumber(total)}
          description="All VPN and authentication event subtypes in the selected range."
          status="info"
          statusLabel="All subtypes"
          isLoading={summary.isPending}
        />
        <KpiCard
          title="VPN & IPsec events"
          value={formatNumber(vpnIpsec)}
          description="Events from VPN and IPsec telemetry subtypes."
          status="info"
          statusLabel="VPN telemetry"
          isLoading={summary.isPending}
        />
        <KpiCard
          title="SSL-VPN login failures"
          value={formatNumber(sslFails)}
          description="Cumulative ssl-login-fail attempts across the top 15 remote IP and user pairs."
          status={sslFails > 0 ? "warning" : "ok"}
          statusLabel={sslFails > 0 ? "Needs attention" : "None detected"}
          isLoading={brute.isPending}
        />
        <KpiCard
          title="Brute-force sources"
          value={formatNumber(bruteRows.length)}
          description="Remote IP and user combinations with failed SSL-VPN logins."
          status={bruteRows.length > 0 ? "warning" : "ok"}
          statusLabel={bruteRows.length > 0 ? "Review sources" : "None detected"}
          isLoading={brute.isPending}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <VpnSummaryPanel filters={filters} query={summary} />
        <BruteForcePanel filters={filters} query={brute} />
      </div>

      {canEvents ? (
        <VpnEventsPanel />
      ) : (
        <p className="text-sm text-muted-foreground text-pretty" role="note">
          Detailed VPN event records are available to network engineers and administrators.
          Summary cards and brute-force detection remain visible.
        </p>
      )}
    </div>
  );
}
