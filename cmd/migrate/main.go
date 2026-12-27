package main

import (
	"context"
	"log"
	"time"

	"github.com/maazwaqar33/Wardstack/db/migrations"
	"github.com/maazwaqar33/Wardstack/internal/store"
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db, err := store.Open(ctx, "wardstack_migrate")
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	if err = migrations.Apply(ctx, db); err != nil {
		log.Fatal("migration failed, inspect schema journal and backups before retrying")
	}
	log.Print("schema is current")
}
