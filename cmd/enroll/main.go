// Command enroll redeems an owner-approved certificate grant over mutual TLS.
package main

import (
	"bytes"
	"crypto/sha256"
	"crypto/tls"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/secure"
)

func main() {
	printID := flag.Bool("fingerprint", false, "show the leaf certificate fingerprint and exit")
	flag.Parse()
	cert, err := secure.Certificate(os.Getenv("WARDSTACK_CERT"), os.Getenv("WARDSTACK_KEY"))
	if err != nil {
		log.Fatal(err)
	}
	if *printID {
		fmt.Printf("%x\n", sha256.Sum256(cert.Certificate[0]))
		return
	}
	addr, err := secure.Address(os.Getenv("WARDSTACK_ENROLL_ADDR"))
	if err != nil {
		log.Fatal(err)
	}
	roots, err := secure.CA(os.Getenv("WARDSTACK_SERVER_CA"))
	if err != nil {
		log.Fatal(err)
	}
	token, err := secure.Password(os.Getenv("WARDSTACK_ENROLL_TOKEN_FILE"))
	if err != nil || len(token) != 43 {
		log.Fatal("a private enrollment token file is required")
	}
	client := http.Client{Timeout: 8 * time.Second,
		Transport:     &http.Transport{TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS13, Certificates: []tls.Certificate{cert}, RootCAs: roots}},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	data, err := json.Marshal(map[string]string{"token": token})
	if err != nil {
		log.Fatal("cannot prepare enrollment")
	}
	defer clear(data)
	res, err := client.Post("https://"+addr.String()+"/v1/enroll", "application/json", bytes.NewReader(data))
	if err != nil {
		log.Fatal("cannot reach verified enrollment service")
	}
	res.Body.Close()
	if res.StatusCode != 204 {
		log.Fatal("enrollment was not confirmed")
	}
	log.Print("agent certificate registered")
}
