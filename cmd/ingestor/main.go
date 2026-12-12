// Stub Fase 1: fondasi repo saja. Logika UDP ingestor menyusul di fase berikutnya.
package main

import (
	"context"
	"log"
	"os/signal"
	"syscall"
)

func main() {
	log.Println("fgt-ingestor: stub Fase 1 (tanpa logika ingestor)")

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	<-ctx.Done()
	log.Println("fgt-ingestor: berhenti")
}
