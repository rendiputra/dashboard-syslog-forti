import type { AlertRule, ExecutiveOverview, HAGroup, InterfaceCapacity, Site } from "@/lib/api/types";
import type {
  AppUser,
  AttackMapRow,
  AuditLogRow,
  BandwidthRow,
  ClockSkewRow,
  ConfigAuditRow,
  DestinationRow,
  EndpointTraceRow,
  HealthPoint,
  MergedDeviceRow,
  PolicyRow,
  RawLogRow,
  SankeyData,
  SdwanPoint,
  ServiceRow,
  TalkerRow,
  UtmCountryRow,
  UtmEventRow,
  UtmSummaryRow,
  UtmTopDhostRow,
  VpnBruteForceRow,
  VpnEventRow,
  VpnSummaryRow,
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

export function servicesFixture(): ServiceRow[] {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      service: "HTTPS",
      app: "Web browsing",
      appcat: "Web",
      apprisk: "low",
      dstport: 443,
      proto: 6,
      action: "accept",
      sent_bytes: 300 * MIB,
      rcvd_bytes: 900 * MIB,
      closed_cnt: 1200,
    },
    {
      devid: "FGT-01",
      vd: "root",
      service: "SSH",
      app: "Remote access",
      appcat: "Remote Access",
      apprisk: "high",
      dstport: 22,
      proto: 6,
      action: "accept",
      sent_bytes: 120 * MIB,
      rcvd_bytes: 80 * MIB,
      closed_cnt: 40,
    },
    {
      devid: "FGT-02",
      vd: "root",
      service: "QUIC",
      app: "Video streaming",
      appcat: "Video/Audio",
      apprisk: "medium",
      dstport: 443,
      proto: 17,
      action: "accept",
      sent_bytes: 200 * MIB,
      rcvd_bytes: 700 * MIB,
      closed_cnt: 300,
    },
  ];
}

export function policiesFixture(): PolicyRow[] {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      policyid: 101,
      policyname: "Allow web outbound",
      srcintf: "port1",
      dstintf: "wan1",
      status: "enabled",
      hit_count: 1500,
      total_bytes: 4 * GIB,
      zero_hit: false,
    },
    {
      devid: "FGT-01",
      vd: "root",
      policyid: 102,
      policyname: "Unused guest rule",
      srcintf: "guest",
      dstintf: "wan1",
      status: "enabled",
      hit_count: 0,
      total_bytes: 0,
      zero_hit: true,
    },
    {
      devid: "FGT-02",
      vd: "root",
      policyid: 103,
      policyname: "Disabled legacy rule",
      srcintf: "port2",
      dstintf: "wan2",
      status: "disabled",
      hit_count: 0,
      total_bytes: 0,
      zero_hit: true,
    },
  ];
}

export function rawLogFixture(overrides: Partial<RawLogRow> = {}): RawLogRow {
  return {
    ts: "2026-12-18T08:00:00.000Z",
    ingest_ts: "2026-12-18T08:00:01.250Z",
    devid: "FGT-01",
    devname: "fgt-jkt-01",
    vd: "root",
    logid: "0000000013",
    type: "traffic",
    subtype: "forward",
    level: "notice",
    action: "accept",
    sessionid: 4321,
    srcip: "10.10.20.15",
    srcport: 51234,
    srcintf: "port1",
    dstip: "203.0.113.10",
    dstport: 443,
    dstintf: "wan1",
    vwlname: "INET-HQ",
    policyid: 101,
    policyname: "Allow web outbound",
    service: "HTTPS",
    app: "Web browsing",
    apprisk: "low",
    user: "alice",
    srcmac: "aa:bb:cc:dd:ee:01",
    mastersrcmac: "aa:bb:cc:dd:ee:ff",
    dstmac: "ff:ee:dd:cc:bb:aa",
    dhost: "api.example.com",
    proto: 6,
    sentbyte: 1200,
    rcvdbyte: 4800,
    eff_sentbyte: 800,
    eff_rcvdbyte: 3200,
    duration: 42,
    msg: "session closed",
    ...overrides,
  };
}

export function rawLogsFixture(): RawLogRow[] {
  return [
    rawLogFixture(),
    rawLogFixture({
      ts: "2026-12-18T08:05:00.000Z",
      ingest_ts: "2026-12-18T08:05:00.900Z",
      logid: "0000000015",
      action: "deny",
      sessionid: 4322,
      srcip: "10.10.20.16",
      srcport: 51444,
      dstip: "198.51.100.24",
      dstport: 53,
      dstintf: "wan2",
      vwlname: "INET-DC",
      policyid: 102,
      policyname: "Unused guest rule",
      service: "DNS",
      app: "DNS",
      apprisk: "medium",
      user: "",
      srcmac: "",
      mastersrcmac: "",
      dstmac: "",
      dhost: "cdn.example.net",
      proto: 17,
      sentbyte: 64,
      rcvdbyte: 128,
      eff_sentbyte: 64,
      eff_rcvdbyte: 128,
      duration: 0,
      msg: "blocked by policy",
    }),
  ];
}

export function endpointTraceFixture(): EndpointTraceRow[] {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      srcintf: "port1",
      srcip: "10.20.30.40",
      effective_mac: "aa:bb:cc:dd:ee:ff",
      mastersrcmac: "aa:bb:cc:dd:ee:ff",
      srcmac: "aa:bb:cc:dd:ee:01",
      user: "bob",
      unauthuser: "",
      srcname: "laptop-bob",
      osname: "Windows 11",
      devtype: "Laptop",
      hw_vendor: "Dell",
      first_seen: "2026-12-17T08:00:00.000Z",
      last_seen: "2026-12-18T08:00:00.000Z",
      closed_cnt: 120,
      total_bytes: 2 * GIB,
    },
    {
      devid: "FGT-02",
      vd: "root",
      srcintf: "port2",
      srcip: "192.168.50.12",
      effective_mac: "00:00:00:00:00:00",
      mastersrcmac: "",
      srcmac: "",
      user: "",
      unauthuser: "guest",
      srcname: "",
      osname: "",
      devtype: "",
      hw_vendor: "",
      first_seen: "2026-12-18T09:00:00.000Z",
      last_seen: "2026-12-18T10:00:00.000Z",
      closed_cnt: 5,
      total_bytes: 5000,
    },
  ];
}

export function configAuditFixture(): ConfigAuditRow[] {
  return [
    {
      ts: "2026-12-18T08:30:00.000Z",
      ingest_ts: "2026-12-18T08:30:01.000Z",
      devid: "FGT-01",
      devname: "fgt-jkt-01",
      vd: "root",
      logid: "0100044544",
      admin_user: "admin",
      ui_raw: "GUI",
      ui_channel: "GUI",
      admin_ip: "10.10.1.50",
      is_system_event: false,
      action: "edit",
      cfgpath: "firewall.policy",
      cfgobj: "101",
      cfgattr_raw: "edit firewall.policy 101: action deny -> accept; logtraffic disable -> all",
      cfgattr_parse_ok: true,
      changes: [
        { attr: "action", old_val: "deny", new_val: "accept" },
        { attr: "logtraffic", old_val: "disable", new_val: "all" },
      ],
      cli_command: "config firewall policy",
      msg: "Policy edited by admin",
    },
    {
      ts: "2026-12-18T08:35:00.000Z",
      ingest_ts: "2026-12-18T08:35:01.000Z",
      devid: "FGT-02",
      devname: "fgt-sby-01",
      vd: "root",
      logid: "0100044546",
      admin_user: "ops",
      ui_raw: "CLI",
      ui_channel: "CLI",
      admin_ip: "10.10.1.60",
      is_system_event: false,
      action: "edit",
      cfgpath: "system.interface",
      cfgobj: "wan1",
      cfgattr_raw: 'edit "wan1"\n set alias "ISP Primary"\nnext',
      cfgattr_parse_ok: false,
      changes: [],
      cli_command: "config system interface",
      msg: "Interface edited by ops",
    },
    {
      ts: "2026-12-18T08:40:00.000Z",
      ingest_ts: "2026-12-18T08:40:01.000Z",
      devid: "FGT-01",
      devname: "fgt-jkt-01",
      vd: "root",
      logid: "0100044547",
      admin_user: "",
      ui_raw: "SYSTEM",
      ui_channel: "SYSTEM",
      admin_ip: "0.0.0.0",
      is_system_event: true,
      action: "system",
      cfgpath: "system.global",
      cfgobj: "global",
      cfgattr_raw: "system event",
      cfgattr_parse_ok: true,
      changes: [],
      cli_command: "",
      msg: "System event",
    },
  ];
}

/* ---- Phase 6: Security, VPN, SD-WAN, System, Admin ---- */

export function utmSummaryFixture(): UtmSummaryRow[] {
  return [
    { subtype: "ips", severity: "critical", count: 4 },
    { subtype: "ips", severity: "high", count: 9 },
    { subtype: "webfilter", severity: "high", count: 6 },
    { subtype: "dns", severity: "medium", count: 11 },
    { subtype: "app-ctrl", severity: "low", count: 5 },
    { subtype: "dos", severity: "info", count: 2 },
  ];
}

export function utmTopDhostFixture(): UtmTopDhostRow[] {
  return [
    { dhost: "malware.example", category: "Malware", severity: "critical", count: 42 },
    { dhost: "phishing.example", category: "Phishing", severity: "high", count: 17 },
    { dhost: "ads.example", category: "Advertising", severity: "low", count: 8 },
  ];
}

export function utmCountriesFixture(): UtmCountryRow[] {
  return [
    { country_name: "Indonesia", iso2: "ID", iso3: "IDN", handled: true, count: 30 },
    { country_name: "United States", iso2: "US", iso3: "USA", handled: true, count: 8 },
    { country_name: "Singapore", iso2: "SG", iso3: "SGP", handled: true, count: 4 },
    { country_name: "Reserved", iso2: null, iso3: null, handled: false, count: 3 },
  ];
}

export function utmAttackMapFixture(withCities = true): AttackMapRow[] {
  return [
    {
      srcip: "203.0.113.20",
      count: 12,
      city: withCities
        ? { ip: "203.0.113.20", city: "Amsterdam", country: "Netherlands", iso2: "NL", lat: 52.37, lon: 4.9 }
        : null,
    },
    {
      srcip: "198.51.100.30",
      count: 5,
      city: withCities
        ? { ip: "198.51.100.30", city: "Singapore", country: "Singapore", iso2: "SG", lat: 1.35, lon: 103.82 }
        : null,
    },
    { srcip: "10.10.1.9", count: 2, city: null },
  ];
}

export function utmEventsFixture(): UtmEventRow[] {
  return [
    {
      ts: "2026-12-18T08:00:00.000Z",
      devid: "FGT-01",
      vd: "root",
      subtype: "ips",
      severity: "critical",
      action: "blocked",
      srcip: "203.0.113.20",
      dstip: "10.10.20.15",
      dstport: 443,
      user: "alice",
      srccountry: "Netherlands",
      dstcountry: "Indonesia",
      policyid: 101,
      attack_name: "Apache Log4j RCE",
      cve: "CVE-2021-44228",
      category: "Malware",
      dhost: "malware.example",
      url: "https://malware.example/exploit",
      filename: "",
      direction: "incoming",
      sessionid: 9001,
      msg: "IPS signature matched",
    },
    {
      ts: "2026-12-18T08:05:00.000Z",
      devid: "FGT-01",
      vd: "root",
      subtype: "webfilter",
      severity: "high",
      action: "blocked",
      srcip: "198.51.100.30",
      dstip: "10.10.20.16",
      dstport: 80,
      user: "bob",
      srccountry: "Singapore",
      dstcountry: "Indonesia",
      policyid: 101,
      attack_name: "",
      cve: "",
      category: "Phishing",
      dhost: "phishing.example",
      url: "http://phishing.example/login",
      filename: "",
      direction: "outgoing",
      sessionid: 9002,
      msg: "Web filter blocked category",
    },
  ];
}

export function vpnSummaryFixture(): VpnSummaryRow[] {
  return [
    { subtype: "vpn", action: "tunnel-up", count: 12 },
    { subtype: "vpn", action: "tunnel-down", count: 3 },
    { subtype: "user", action: "login-success", count: 20 },
    { subtype: "user", action: "ssl-login-fail", count: 7 },
  ];
}

export function vpnBruteForceFixture(): VpnBruteForceRow[] {
  return [
    {
      remip: "203.0.113.20",
      user: "bob",
      remcountry: "Netherlands",
      iso2: "NL",
      fails: 12,
      city: { ip: "203.0.113.20", city: "Amsterdam", country: "Netherlands", iso2: "NL", lat: 52.37, lon: 4.9 },
    },
    {
      remip: "198.51.100.30",
      user: "",
      remcountry: "Singapore",
      iso2: "SG",
      fails: 4,
      city: null,
    },
    {
      remip: "192.0.2.44",
      user: "alice",
      remcountry: "Reserved",
      iso2: null,
      fails: 1,
      city: null,
    },
  ];
}

export function vpnEventsFixture(): VpnEventRow[] {
  return [
    {
      ts: "2026-12-18T08:01:00.000Z",
      devid: "FGT-01",
      vd: "root",
      subtype: "vpn",
      action: "ssl-login-fail",
      tunneltype: "ssl",
      tunnelname: "SSL-VPN",
      user: "bob",
      user_group: "remoteusers",
      remip: "203.0.113.20",
      remcountry: "Netherlands",
      tunnelip: "10.20.0.5",
      duration: 0,
      sentbyte: 0,
      rcvdbyte: 0,
      reason: "ssl-login-fail",
      msg: "SSL VPN login failed",
    },
    {
      ts: "2026-12-18T08:10:00.000Z",
      devid: "FGT-02",
      vd: "root",
      subtype: "vpn",
      action: "tunnel-up",
      tunneltype: "ipsec",
      tunnelname: "HQ-DC",
      user: "carol",
      user_group: "ipsec-users",
      remip: "198.51.100.40",
      remcountry: "Singapore",
      tunnelip: "10.30.0.2",
      duration: 120,
      sentbyte: 4096,
      rcvdbyte: 8192,
      reason: "tunnel established",
      msg: "IPsec tunnel established",
    },
  ];
}

export function sdwanSeriesFixture(): SdwanPoint[] {
  return [
    {
      ts: "2026-12-18T08:00:00.000Z",
      devid: "FGT-01",
      vd: "root",
      healthcheck: "INET-HQ",
      interface: "wan1",
      eventtype: "probe",
      status: "up",
      latency_ms: 18,
      jitter_ms: 2,
      packetloss_pc: 0,
    },
    {
      ts: "2026-12-18T08:05:00.000Z",
      devid: "FGT-01",
      vd: "root",
      healthcheck: "INET-HQ",
      interface: "wan1",
      eventtype: "probe",
      status: "down",
      latency_ms: 120,
      jitter_ms: 30,
      packetloss_pc: 5,
    },
    {
      ts: "2026-12-18T08:10:00.000Z",
      devid: "FGT-01",
      vd: "root",
      healthcheck: "INET-HQ",
      interface: "wan1",
      eventtype: "probe",
      status: "up",
      latency_ms: 20,
      jitter_ms: 3,
      packetloss_pc: 0,
    },
    {
      ts: "2026-12-18T08:00:00.000Z",
      devid: "FGT-02",
      vd: "root",
      healthcheck: "MPLS-DC",
      interface: "wan2",
      eventtype: "probe",
      status: "up",
      latency_ms: 25,
      jitter_ms: 4,
      packetloss_pc: 0,
    },
    {
      ts: "2026-12-18T08:10:00.000Z",
      devid: "FGT-02",
      vd: "root",
      healthcheck: "MPLS-DC",
      interface: "wan2",
      eventtype: "failover",
      status: "down",
      latency_ms: 80,
      jitter_ms: 20,
      packetloss_pc: 2,
    },
  ];
}

export function healthFixture(overrides: Partial<HealthPoint> = {}): HealthPoint[] {
  return [
    {
      ts: "2026-12-18T07:50:00.000Z",
      devid: "FGT-01",
      devname: "FGT-JKT-01",
      vd: "root",
      cpu_pct: 48,
      mem_pct: 60,
      disk_pct: 42,
      total_sessions: 900,
      setup_rate_cps: 60,
      conserve_mode: 0,
      ...overrides,
    },
    {
      ts: "2026-12-18T08:00:00.000Z",
      devid: "FGT-01",
      devname: "FGT-JKT-01",
      vd: "root",
      cpu_pct: 62,
      mem_pct: 70,
      disk_pct: 44,
      total_sessions: 1200,
      setup_rate_cps: 84,
      conserve_mode: 0,
      ...overrides,
    },
    {
      ts: "2026-12-18T08:00:00.000Z",
      devid: "FGT-02",
      devname: "FGT-SBY-01",
      vd: "root",
      cpu_pct: 38,
      mem_pct: 52,
      disk_pct: 30,
      total_sessions: 400,
      setup_rate_cps: 25,
      conserve_mode: 0,
      ...overrides,
    },
  ];
}

export function clockSkewFixture(): ClockSkewRow[] {
  return [
    { devid: "FGT-01", p95_abs_skew_sec: 1.2, max_abs_skew_sec: 2.5, avg_signed_skew_sec: -0.4, samples: 120 },
    { devid: "FGT-02", p95_abs_skew_sec: 8.4, max_abs_skew_sec: 12.1, avg_signed_skew_sec: 3.2, samples: 90 },
  ];
}

export function alertRulesFixture(): AlertRule[] {
  return [
    {
      id: 1,
      name: "UTM high spike",
      module: "security",
      condition: { threshold: 10, severity: "high" },
      severity: "warning",
      is_enabled: true,
      created_by: 1,
      created_at: "2026-12-17T08:00:00.000Z",
      updated_at: "2026-12-17T08:00:00.000Z",
    },
    {
      id: 2,
      name: "VPN brute force",
      module: "vpn",
      condition: { fails: 5 },
      severity: "critical",
      is_enabled: false,
      created_by: 1,
      created_at: "2026-12-17T09:00:00.000Z",
      updated_at: "2026-12-17T09:00:00.000Z",
    },
  ];
}

export function haGroupsFixture(): HAGroup[] {
  return [
    { id: 1, site_id: 1, name: "HQ-HA", created_at: "", updated_at: "" },
    { id: 2, site_id: 2, name: "DC-HA", created_at: "", updated_at: "" },
  ];
}

export function interfacesFixture(): InterfaceCapacity[] {
  return [
    {
      devid: "FGT-01",
      vd: "root",
      interface_name: "wan1",
      vwlname: "INET-HQ",
      capacity_mbps: 1000,
      display_label: "Jakarta HQ — Primary ISP",
      is_wan: true,
    },
    {
      devid: "FGT-01",
      vd: "root",
      interface_name: "port1",
      vwlname: null,
      capacity_mbps: 1000,
      display_label: "LAN core",
      is_wan: false,
    },
  ];
}

export function adminUsersFixture(): AppUser[] {
  return [
    {
      id: 1,
      username: "admin",
      role: "admin",
      display_name: "Platform Admin",
      is_active: true,
      created_at: "2026-12-01T08:00:00.000Z",
      updated_at: "2026-12-01T08:00:00.000Z",
    },
    {
      id: 2,
      username: "engineer",
      role: "network_engineer",
      display_name: "Network Engineer",
      is_active: true,
      created_at: "2026-12-02T08:00:00.000Z",
      updated_at: "2026-12-02T08:00:00.000Z",
    },
    {
      id: 3,
      username: "executive",
      role: "executive",
      display_name: "Board Executive",
      is_active: false,
      created_at: "2026-12-03T08:00:00.000Z",
      updated_at: "2026-12-03T08:00:00.000Z",
    },
  ];
}

export function auditLogFixture(): AuditLogRow[] {
  return [
    {
      id: 1,
      user_id: 1,
      action: "alert_rule.create",
      target_type: "alert_rule",
      target_id: "1",
      details: { name: "UTM high spike", module: "security" },
      ip: "10.10.1.50",
      created_at: "2026-12-18T08:00:00.000Z",
    },
    {
      id: 2,
      user_id: 2,
      action: "metadata.site.update",
      target_type: "site",
      target_id: "1",
      details: null as unknown as Record<string, unknown>,
      ip: "10.10.1.60",
      created_at: "2026-12-18T08:05:00.000Z",
    },
    {
      id: 3,
      user_id: 3,
      action: "user.deactivate",
      target_type: "user",
      target_id: "3",
      details: "legacy detail text" as unknown as Record<string, unknown>,
      ip: "10.10.1.70",
      created_at: "2026-12-18T08:10:00.000Z",
    },
  ];
}
