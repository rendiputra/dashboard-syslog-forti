import type { ExecutiveOverview, Site } from "@/lib/api/types";
import type {
  BandwidthRow,
  DestinationRow,
  MergedDeviceRow,
  SankeyData,
  TalkerRow,
} from "@/lib/api/moduleTypes";

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

export const sitesFixture: Site[] = [
  {
    id: 1,
    code: "JKT",
    name: "Jakarta",
    timezone: "Asia/Jakarta",
    is_active: true,
    created_at: "",
    updated_at: "",
  },
  {
    id: 2,
    code: "SBY",
    name: "Surabaya",
    timezone: "Asia/Jakarta",
    is_active: true,
    created_at: "",
    updated_at: "",
  },
];

export const devicesFixture: MergedDeviceRow[] = [
  {
    devid: "FGT-01",
    vd: "root",
    site_id: 1,
    executive_label: "Jakarta HQ",
    active_in_clickhouse: true,
    created_at: "",
    updated_at: "",
  },
  {
    devid: "FGT-01",
    vd: "vdom2",
    site_id: 1,
    executive_label: "Jakarta HQ",
    active_in_clickhouse: true,
    created_at: "",
    updated_at: "",
  },
  {
    devid: "FGT-02",
    vd: "root",
    site_id: 2,
    executive_label: "Surabaya DC",
    active_in_clickhouse: true,
    created_at: "",
    updated_at: "",
  },
];

export function overviewFixture(overrides: Partial<ExecutiveOverview> = {}): ExecutiveOverview {
  const totalSent = 4 * GIB;
  const totalRcvd = 6 * GIB;
  return {
    active_devices: 4,
    active_device_vdoms: ["FGT-01/root", "FGT-01/vdom2", "FGT-02/root", "FGT-03/root"],
    total_sent_bytes: totalSent,
    total_rcvd_bytes: totalRcvd,
    total_bytes: totalSent + totalRcvd,
    wan_interfaces: [
      {
        devid: "FGT-01",
        vd: "root",
        interface_name: "wan1",
        display_label: "Jakarta HQ — Primary ISP",
        capacity_mbps: 1000,
        tx_mbps: 120.5,
        rx_mbps: 420.25,
        total_mbps: 540.75,
        utilization_pct: 42,
        peak_utilization_pct: 68.4,
      },
      {
        devid: "FGT-02",
        vd: "root",
        interface_name: "wan2",
        display_label: "Surabaya DC — Backup ISP",
        capacity_mbps: 500,
        tx_mbps: 85.2,
        rx_mbps: 360.8,
        total_mbps: 446,
        utilization_pct: 72.2,
        peak_utilization_pct: 86.5,
      },
    ],
    threats_high_critical: 3,
    sdwan: {
      healthchecks: [
        {
          healthcheck: "INET-HQ",
          status: "up",
          latency_ms: 18.4,
          jitter_ms: 2.1,
          packetloss_pc: 0,
          last_ts: "2026-12-18T08:00:00.000Z",
        },
        {
          healthcheck: "MPLS-DC",
          status: "up",
          latency_ms: 24.7,
          jitter_ms: 3.4,
          packetloss_pc: 0.2,
          last_ts: "2026-12-18T08:00:00.000Z",
        },
      ],
    },
    conserve_mode_active: false,
    config_changes_non_system: 7,
    device_site_labels: {
      "FGT-01\u0000root": { site_id: 1, executive_label: "Jakarta HQ" },
      "FGT-01\u0000vdom2": { site_id: 1, executive_label: "Jakarta HQ" },
      "FGT-02\u0000root": { site_id: 2, executive_label: "Surabaya DC" },
    },
    calculation_note:
      "Utilization uses syslog Traffic Volume Accounting (eff_sentbyte/eff_rcvdbyte), not wire-rate SNMP; peak compares per-minute max(tx, rx) against provisioned capacity.",
    geoip_city_available: true,
    ...overrides,
  };
}

export function emptyOverviewFixture(): ExecutiveOverview {
  return overviewFixture({
    active_devices: 0,
    active_device_vdoms: [],
    total_sent_bytes: 0,
    total_rcvd_bytes: 0,
    total_bytes: 0,
    wan_interfaces: [],
    threats_high_critical: 0,
    sdwan: { healthchecks: [] },
    conserve_mode_active: false,
    config_changes_non_system: 0,
    device_site_labels: {},
  });
}

export function bandwidthFixture(): BandwidthRow[] {
  return [
    {
      bucket: "2026-12-18T00:00:00.000Z",
      devid: "FGT-01",
      vd: "root",
      vwlname: "INET-HQ",
      sent_bytes: 400 * MIB,
      rcvd_bytes: 800 * MIB,
      closed_cnt: 1240,
      log_cnt: 1800,
    },
    {
      bucket: "2026-12-18T00:05:00.000Z",
      devid: "FGT-01",
      vd: "root",
      vwlname: "INET-HQ",
      sent_bytes: 520 * MIB,
      rcvd_bytes: 700 * MIB,
      closed_cnt: 1320,
      log_cnt: 1900,
    },
    {
      bucket: "2026-12-18T00:10:00.000Z",
      devid: "FGT-02",
      vd: "root",
      vwlname: "INET-DC",
      sent_bytes: 640 * MIB,
      rcvd_bytes: 1024 * MIB,
      closed_cnt: 980,
      log_cnt: 1400,
    },
  ];
}

export function talkersFixture(): TalkerRow[] {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      srcip: "10.10.20.15",
      user: "alice",
      app: "Web browsing",
      appcat: "Web",
      apprisk: "medium",
      dstcountry: "United States",
      action: "accept",
      sent_bytes: 420_000_000,
      rcvd_bytes: 1_800_000_000,
      closed_cnt: 1240,
      uniq_dst_ips: 24,
      uniq_dst_ports: 48,
      scan_suspected: false,
    },
    {
      devid: "FGT-01",
      vd: "vdom2",
      srcip: "10.20.30.40",
      user: "bob",
      app: "Remote access",
      appcat: "Remote Access",
      apprisk: "high",
      dstcountry: "Singapore",
      action: "accept",
      sent_bytes: 1_200_000_000,
      rcvd_bytes: 900_000_000,
      closed_cnt: 420,
      uniq_dst_ips: 310,
      uniq_dst_ports: 540,
      scan_suspected: true,
    },
    {
      devid: "FGT-02",
      vd: "root",
      srcip: "192.168.50.12",
      user: "carol",
      app: "File sharing",
      appcat: "File Sharing",
      apprisk: "low",
      dstcountry: "Japan",
      action: "accept",
      sent_bytes: 350_000_000,
      rcvd_bytes: 410_000_000,
      closed_cnt: 88,
      uniq_dst_ips: 12,
      uniq_dst_ports: 20,
      scan_suspected: false,
    },
  ];
}

export function destinationsFixture(): DestinationRow[] {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      dstip: "203.0.113.10",
      dhost: "api.example.com",
      dstcountry: "United States",
      iso2: "US",
      iso3: "USA",
      service: "HTTPS",
      dstport: 443,
      proto: 6,
      action: "accept",
      sent_bytes: 320_000_000,
      rcvd_bytes: 1_500_000_000,
      closed_cnt: 980,
      uniq_src_ips: 42,
      city: {
        ip: "203.0.113.10",
        city: "Ashburn",
        country: "United States",
        iso2: "US",
        lat: 39.04,
        lon: -77.48,
      },
    },
    {
      devid: "FGT-02",
      vd: "root",
      dstip: "198.51.100.24",
      dhost: "cdn.example.net",
      dstcountry: "Singapore",
      iso2: "SG",
      iso3: "SGP",
      service: "HTTPS",
      dstport: 443,
      proto: 6,
      action: "accept",
      sent_bytes: 210_000_000,
      rcvd_bytes: 800_000_000,
      closed_cnt: 512,
      uniq_src_ips: 18,
      city: null,
    },
    {
      devid: "FGT-01",
      vd: "vdom2",
      dstip: "192.0.2.53",
      dhost: "",
      dstcountry: "Reserved",
      iso2: null,
      iso3: null,
      service: "DNS",
      dstport: 53,
      proto: 17,
      action: "accept",
      sent_bytes: 50_000_000,
      rcvd_bytes: 30_000_000,
      closed_cnt: 250,
      uniq_src_ips: 12,
      city: null,
    },
  ];
}

export function sankeyFixture(): SankeyData {
  return {
    nodes: [
      "port1",
      "port2",
      "Web",
      "Remote Access",
      "wan1/INET-HQ",
      "wan2/INET-DC",
      "accept",
      "deny",
    ],
    links: [
      { source: "port1", target: "Web", value_bytes: 900 * MIB, closed_cnt: 2000 },
      { source: "Web", target: "wan1/INET-HQ", value_bytes: 900 * MIB, closed_cnt: 2000 },
      { source: "wan1/INET-HQ", target: "accept", value_bytes: 900 * MIB, closed_cnt: 2000 },
      { source: "port1", target: "Remote Access", value_bytes: 450 * MIB, closed_cnt: 800 },
      { source: "Remote Access", target: "wan2/INET-DC", value_bytes: 450 * MIB, closed_cnt: 800 },
      { source: "wan2/INET-DC", target: "accept", value_bytes: 400 * MIB, closed_cnt: 720 },
      { source: "wan2/INET-DC", target: "deny", value_bytes: 50 * MIB, closed_cnt: 80 },
      { source: "port2", target: "Web", value_bytes: 250 * MIB, closed_cnt: 600 },
      { source: "Web", target: "wan2/INET-DC", value_bytes: 250 * MIB, closed_cnt: 600 },
    ],
  };
}

export const emptySankeyFixture = (): SankeyData => ({ nodes: [], links: [] });
