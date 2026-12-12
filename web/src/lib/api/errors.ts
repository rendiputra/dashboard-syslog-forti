/**
 * Pemetaan kode error backend Fase 3 -> pesan ramah pengguna.
 * Kode ClickHouse berasal dari clickhouse.MapCHError (query.go):
 * 504 clickhouse_timeout, 422 clickhouse_limit, 400 validation.
 */
export function friendlyMessage(code: string, fallback: string): string {
  switch (code) {
    case "clickhouse_timeout":
      return "Query terlalu berat untuk rentang terpilih. Persempit rentang waktu atau tambahkan filter perangkat (devid/vd), lalu coba lagi.";
    case "clickhouse_limit":
      return "Hasil query melebihi batas aman. Persempit rentang waktu atau filter perangkat, lalu coba lagi.";
    case "forbidden":
      return "Akses ditolak untuk role Anda pada halaman ini.";
    case "unauthorized":
      return "Sesi berakhir atau belum login. Silakan masuk kembali.";
    case "validation":
      return fallback || "Input tidak valid. Periksa rentang waktu dan filter perangkat.";
    case "not_found":
      return "Data tidak ditemukan untuk filter terpilih.";
    case "conflict":
      return fallback || "Data sudah ada (duplikat).";
    default:
      return fallback || "Terjadi kesalahan. Coba lagi beberapa saat.";
  }
}
