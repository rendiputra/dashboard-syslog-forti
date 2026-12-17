import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, SlidersHorizontal, X } from "lucide-react";
import {
  RANGE_PRESETS,
  useGlobalFilters,
  type RangePreset,
  type RefreshInterval,
} from "@/hooks/useGlobalFilters";
import { useLastUpdated } from "@/hooks/useLastUpdated";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useMergedDevices, useSites } from "@/lib/api/moduleQueries";
import { browserTimezone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { LastUpdated } from "@/components/feedback/LastUpdated";

const ALL = "__all__";

interface SelectControlProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  options: { value: string; label: string }[];
  helper?: string;
}

function FilterSelect({ id, label, value, onChange, placeholder, options, helper }: SelectControlProps) {
  return (
    <div className="min-w-36 space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} aria-label={label}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {helper ? <p className="max-w-56 text-xs text-muted-foreground text-pretty">{helper}</p> : null}
    </div>
  );
}

interface CustomRangeFieldsProps {
  idPrefix: string;
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onApply: () => void;
}

function CustomRangeFields({ idPrefix, from, to, onFromChange, onToChange, onApply }: CustomRangeFieldsProps) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:col-span-2">
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-from`}>From</Label>
        <Input
          id={`${idPrefix}-from`}
          type="datetime-local"
          value={from}
          onChange={(event) => onFromChange(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-to`}>To</Label>
        <Input
          id={`${idPrefix}-to`}
          type="datetime-local"
          value={to}
          onChange={(event) => onToChange(event.target.value)}
        />
      </div>
      <div className="sm:col-span-2">
        <Button type="button" size="sm" onClick={onApply} disabled={!from || !to}>
          Apply range
        </Button>
      </div>
    </div>
  );
}

interface AppliedChip {
  id: string;
  label: string;
  onRemove: () => void;
}

function FilterChips({ chips }: { chips: AppliedChip[] }) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2" aria-label="Applied filters">
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          onClick={chip.onRemove}
          aria-label={`Remove ${chip.label} filter`}
          className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-secondary px-3 text-xs font-medium text-secondary-foreground transition-colors hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {chip.label}
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

export function GlobalFilterBar() {
  const filters = useGlobalFilters();
  const queryClient = useQueryClient();
  const { lastUpdatedAt, isRefreshing } = useLastUpdated();
  const isMobile = useMediaQuery("(max-width: 639px)");
  const isTablet = useMediaQuery("(min-width: 640px) and (max-width: 1023px)");
  const isDesktop = !isMobile && !isTablet;

  const sitesQuery = useSites();
  const devicesQuery = useMergedDevices();
  const sites = useMemo(() => sitesQuery.data ?? [], [sitesQuery.data]);
  const devices = useMemo(() => devicesQuery.data ?? [], [devicesQuery.data]);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [tabletOpen, setTabletOpen] = useState(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const selectedSite = sites.find((site) => site.name === filters.site);
  const siteScopedDevices = useMemo(() => {
    if (!filters.site) return devices;
    if (!selectedSite) return [];
    return devices.filter((device) => device.site_id === selectedSite.id);
  }, [devices, filters.site, selectedSite]);

  const deviceOptions = useMemo(() => {
    const byDevid = new Map<string, (typeof siteScopedDevices)[number]>();
    for (const device of siteScopedDevices) {
      if (!byDevid.has(device.devid)) byDevid.set(device.devid, device);
    }
    return [...byDevid.values()];
  }, [siteScopedDevices]);

  const vdomOptions = useMemo(() => {
    const source = filters.devid
      ? siteScopedDevices.filter((device) => device.devid === filters.devid)
      : siteScopedDevices;
    return [...new Set(source.map((device) => device.vd).filter(Boolean))];
  }, [filters.devid, siteScopedDevices]);

  const selectRangeValue =
    filters.isPreset && !customMode ? (filters.rangePreset ?? "24h") : "custom";

  function onPresetChange(value: string) {
    if (value === "custom") {
      setCustomMode(true);
      if (isDesktop) setDesktopMoreOpen(true);
      if (isTablet) setTabletOpen(true);
      return;
    }
    setCustomMode(false);
    filters.setPreset(value as RangePreset);
  }

  function applyCustomRange() {
    if (!customFrom || !customTo) return;
    const fromDate = new Date(customFrom);
    const toDate = new Date(customTo);
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) return;
    filters.setCustomRange(fromDate.toISOString(), toDate.toISOString());
    setCustomMode(false);
    if (isMobile) setMobileOpen(false);
    if (isTablet) setTabletOpen(false);
  }

  const chips: AppliedChip[] = [];
  if (!filters.isPreset) {
    chips.push({
      id: "range",
      label: "Custom range",
      onRemove: () => {
        filters.setPreset("24h");
        setCustomMode(false);
      },
    });
  } else if (filters.rangePreset && filters.rangePreset !== "24h") {
    const preset = RANGE_PRESETS.find((item) => item.value === filters.rangePreset);
    chips.push({
      id: "range",
      label: preset?.label ?? filters.rangePreset,
      onRemove: () => filters.setPreset("24h"),
    });
  }
  if (filters.site) {
    chips.push({
      id: "site",
      label: `Site: ${filters.site}`,
      onRemove: () => filters.setSite(""),
    });
  }
  if (filters.devid) {
    chips.push({
      id: "devid",
      label: `Device: ${filters.devid}`,
      onRemove: () => filters.setDevid(""),
    });
  }
  if (filters.vd) {
    chips.push({
      id: "vd",
      label: `VDOM: ${filters.vd}`,
      onRemove: () => filters.setVd(""),
    });
  }
  if (filters.refreshSeconds > 0) {
    chips.push({
      id: "refresh",
      label: `Auto-refresh: ${filters.refreshSeconds}s`,
      onRemove: () => filters.setRefresh(0),
    });
  }

  const timeRangeControl = (id: string) => (
    <FilterSelect
      id={id}
      label="Time range"
      value={selectRangeValue}
      onChange={onPresetChange}
      placeholder="Select time range"
      options={[
        ...RANGE_PRESETS.map((preset) => ({ value: preset.value, label: preset.label })),
        { value: "custom", label: "Custom range…" },
      ]}
    />
  );

  const deviceControl = (id: string) => (
    <FilterSelect
      id={id}
      label="Device"
      value={filters.devid || ALL}
      onChange={(value) => filters.setDevid(value === ALL ? "" : value)}
      placeholder="All devices"
      options={[
        { value: ALL, label: "All devices" },
        ...deviceOptions.map((device) => ({
          value: device.devid,
          label: device.executive_label
            ? `${device.executive_label} (${device.devid})`
            : device.devid,
        })),
      ]}
    />
  );

  const siteControl = (id: string) => (
    <FilterSelect
      id={id}
      label="Site"
      value={filters.site || ALL}
      onChange={(value) => filters.setSite(value === ALL ? "" : value)}
      placeholder="All sites"
      helper="Filters the device list by site; select a device to scope analytics queries."
      options={[
        { value: ALL, label: "All sites" },
        ...sites.map((site) => ({ value: site.name, label: `${site.name} (${site.code})` })),
      ]}
    />
  );

  const vdomControl = (id: string) => (
    <FilterSelect
      id={id}
      label="VDOM"
      value={filters.vd || ALL}
      onChange={(value) => filters.setVd(value === ALL ? "" : value)}
      placeholder="All VDOMs"
      options={[
        { value: ALL, label: "All VDOMs" },
        ...vdomOptions.map((vd) => ({ value: vd, label: vd })),
      ]}
    />
  );

  const refreshIntervalControl = (id: string) => (
    <FilterSelect
      id={id}
      label="Auto-refresh"
      value={String(filters.refreshSeconds)}
      onChange={(value) => filters.setRefresh(Number(value) as RefreshInterval)}
      placeholder="Off"
      options={[
        { value: "0", label: "Off" },
        { value: "30", label: "30 seconds" },
        { value: "60", label: "1 minute" },
        { value: "300", label: "5 minutes" },
      ]}
    />
  );

  const customRangeControl = (idPrefix: string) => (
    <CustomRangeFields
      idPrefix={idPrefix}
      from={customFrom}
      to={customTo}
      onFromChange={setCustomFrom}
      onToChange={setCustomTo}
      onApply={applyCustomRange}
    />
  );

  const refreshButton = (
    <Button
      type="button"
      variant="outline"
      onClick={() => void queryClient.invalidateQueries()}
      disabled={isRefreshing}
      aria-busy={isRefreshing || undefined}
      aria-label="Refresh data now"
      className={isMobile ? "min-h-11 min-w-11 px-3" : undefined}
    >
      <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} aria-hidden="true" />
      {!isMobile ? "Refresh" : null}
    </Button>
  );

  if (isMobile) {
    return (
      <section aria-label="Global filters" className="border-b border-border bg-card px-4 py-3">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button type="button" variant="outline" aria-haspopup="dialog" aria-expanded={mobileOpen}>
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  Filters
                </Button>
              </SheetTrigger>
              <SheetContent
                side="bottom"
                title="Filters"
                description="Adjust the time range, device, and data filters."
              >
                <div className="space-y-4">
                  {timeRangeControl("mobile-filter-range")}
                  {deviceControl("mobile-filter-device")}
                  {siteControl("mobile-filter-site")}
                  {vdomControl("mobile-filter-vdom")}
                  {refreshIntervalControl("mobile-filter-refresh")}
                  {customRangeControl("mobile-filter-custom")}
                </div>
              </SheetContent>
            </Sheet>
            {refreshButton}
          </div>
          <FilterChips chips={chips} />
          <p className="text-xs text-muted-foreground">
            Browser timezone: <span translate="no">{browserTimezone()}</span>
            {" · "}
            {filters.isPreset ? "preset range" : "custom range (auto-refresh paused)"}
          </p>
        </div>
      </section>
    );
  }

  if (isTablet) {
    return (
      <section aria-label="Global filters" className="border-b border-border bg-card px-6 py-3">
        <div className="mx-auto w-full max-w-7xl space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            {timeRangeControl("tablet-filter-range")}
            {deviceControl("tablet-filter-device")}
            {refreshButton}
            <Sheet open={tabletOpen} onOpenChange={setTabletOpen}>
              <SheetTrigger asChild>
                <Button type="button" variant="outline" aria-haspopup="dialog" aria-expanded={tabletOpen}>
                  More filters
                </Button>
              </SheetTrigger>
              <SheetContent
                side="right"
                title="More filters"
                description="Site, VDOM, auto-refresh, and custom range options."
              >
                <div className="space-y-4">
                  {siteControl("tablet-filter-site")}
                  {vdomControl("tablet-filter-vdom")}
                  {refreshIntervalControl("tablet-filter-refresh")}
                  {customRangeControl("tablet-filter-custom")}
                </div>
              </SheetContent>
            </Sheet>
          </div>
          <FilterChips chips={chips} />
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Global filters" className="border-b border-border bg-card px-8 py-3">
      <div className="mx-auto w-full max-w-7xl space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          {timeRangeControl("filter-range")}
          {deviceControl("filter-device")}
          {refreshButton}
          <Button
            type="button"
            variant="outline"
            aria-expanded={desktopMoreOpen}
            aria-controls="desktop-more-filters"
            onClick={() => setDesktopMoreOpen((previous) => !previous)}
          >
            More filters
          </Button>
          <div className="ml-auto">
            <LastUpdated updatedAt={lastUpdatedAt} isFetching={isRefreshing} />
          </div>
        </div>

        {desktopMoreOpen ? (
          <div
            id="desktop-more-filters"
            className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            {siteControl("filter-site")}
            {vdomControl("filter-vdom")}
            {refreshIntervalControl("filter-refresh")}
            {customRangeControl("filter-custom")}
          </div>
        ) : null}

        <FilterChips chips={chips} />
        <p className="text-xs text-muted-foreground">
          Browser timezone: <span translate="no">{browserTimezone()}</span>
          {" · "}
          {filters.isPreset ? "preset range" : "custom range (auto-refresh paused)"}
        </p>
      </div>
    </section>
  );
}
