// Stub Fase 1: fondasi repo saja. Handler API bisnis menyusul di fase berikutnya.
package main

import (
	"context"
	"log"
	"os/signal"
	"syscall"
)

func main() {
	log.Println("fgt-api: stub Fase 1 (tanpa handler API)")

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	<-ctx.Done()
	log.Println("fgt-api: berhenti")
}
