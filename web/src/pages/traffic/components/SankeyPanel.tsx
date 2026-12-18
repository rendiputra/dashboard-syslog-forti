import { useMemo } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import type { SankeyData } from "@/lib/api/moduleTypes";
import { ChartCard } from "@/components/primitives/ChartCard";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { SankeyChart, buildSankeyTableData } from "@/components/charts/SankeyChart";
import { emptyGuidance } from "../traffic-utils";

interface SankeyPanelProps {
  filters: GlobalFilters;
  isEngineer: boolean;
  query: UseQueryResult<SankeyData>;
}

const EMPTY_SANKEY: SankeyData = { nodes: [], links: [] };

export function SankeyPanel({ filters, isEngineer, query }: SankeyPanelProps) {
  const maxLinks = isEngineer ? 50 : 8;
  const tableData = useMemo(
    () => buildSankeyTableData(query.data ?? EMPTY_SANKEY, maxLinks),
    [query.data, maxLinks],
  );
  const guidance = emptyGuidance(filters, () => void query.refetch());
  const isEmpty =
    !query.isPending && !query.isError && tableData.rows.length === 0;

  return (
    <section aria-label="Traffic flows">
      <ChartCard
        title="Traffic flows (Sankey)"
        description="Source interface → application category → destination or SD-WAN rule → action. Self-loops and cycles are removed before rendering."
        info={
          <InfoTooltip
            label="About traffic flows"
            content="Flow paths combine source interface, application category, destination interface or SD-WAN link, and action, ranked by syslog traffic volume."
          />
        }
        isLoading={query.isPending}
        isError={query.isError}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={isEmpty}
        emptyMessage="No traffic flows matched this range and filters."
        emptyActionLabel={guidance.label}
        onEmptyAction={guidance.onAction}
        tableData={tableData}
      >
        {query.data ? (
          <SankeyChart
            data={query.data}
            compact={!isEngineer}
            maxLinks={maxLinks}
            height={isEngineer ? 320 : 280}
            ariaLabel="Sankey diagram of traffic flows"
          />
        ) : null}
      </ChartCard>
    </section>
  );
}
