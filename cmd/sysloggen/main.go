// Command sysloggen mengirim paket UDP syslog FortiOS sintetis ke ingestor.
// Berguna untuk smoke test dan E2E: tidak menyentuh FortiGate asli.
package main

import (
	"flag"
	"fmt"
	"log"
	"net"
	"os"
	"time"

	"dashboard-syslogd-forti/internal/sysloggen"
)

func main() {
	target := flag.String("target", "127.0.0.1:5142", "alamat UDP ingestor (host:port)")
	eps := flag.Int("eps", 100, "paket per detik (ticker sender)")
	count := flag.Int("count", 0, "total paket yang dikirim (0 = sampai --duration habis)")
	duration := flag.Duration("duration", 0, "durasi kirim (0 = tanpa batas bila --count=0)")
	devid := flag.String("devid", "FG01", "devid FortiGate sintetis")
	only := flag.String("only", "", "hanya kirim templat ini (nama di templates.go: traffic-close, perf-stat, config-policy, dst.)")
	flag.Parse()

	if err := run(*target, *eps, *count, *duration, *devid, *only); err != nil {
		log.Fatal(err)
	}
}

func run(target string, eps, count int, duration time.Duration, devid, only string) error {
	if eps <= 0 {
		eps = 100
	}
	conn, err := net.Dial("udp", target)
	if err != nil {
		return fmt.Errorf("dial %s: %w", target, err)
	}
	defer conn.Close()

	templates := choose(sysloggen.All(time.Now().UTC(), devid), only)
	if len(templates) == 0 {
		return fmt.Errorf("tidak ada templat cocok untuk --only=%q", only)
	}

	interval := time.Second / time.Duration(eps)
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	deadline := time.Time{}
	if duration > 0 {
		deadline = time.Now().Add(duration)
	}

	sent := 0
	for {
		if count > 0 && sent >= count {
			break
		}
		if !deadline.IsZero() && time.Now().After(deadline) {
			break
		}
		<-ticker.C
		p := templates[sent%len(templates)]
		if _, err := conn.Write(p.Data); err != nil {
			return fmt.Errorf("kirim paket ke %s: %w", target, err)
		}
		sent++
	}
	fmt.Fprintf(os.Stderr, "sysloggen: terkirim %d paket ke %s (eps=%d, templat=%d)\n", sent, target, eps, len(templates))
	return nil
}

func choose(all []sysloggen.Payload, only string) []sysloggen.Payload {
	if only == "" {
		return all
	}
	out := make([]sysloggen.Payload, 0, 1)
	for _, p := range all {
		if p.Name == only {
			out = append(out, p)
		}
	}
	return out
}
