// Command rollout reviews a staged offline Linux plan. No installation or
// rollback mode is reachable from this command.
package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var invalid = errors.New("upgrade review blocked")
var digest = regexp.MustCompile("^[a-f0-9]{64}$")
var version = regexp.MustCompile("^(0|[1-9][0-9]{0,8})([.](0|[1-9][0-9]{0,8})){2}$")

type review struct {
	Stage     int                 `json:"stage"`
	Candidate string              `json:"candidate_sha256"`
	Fallback  string              `json:"fallback_sha256"`
	Earlier   int                 `json:"earlier_sites"`
	Current   int                 `json:"current_sites"`
	Later     int                 `json:"later_sites"`
	Restore   int                 `json:"current_sites_requiring_restore"`
	Blocked   map[string][]string `json:"blocked_sites"`
}

func number(v string) int {
	n, err := strconv.Atoi(v)
	if err != nil || n < 1 || strconv.Itoa(n) != v {
		return 0
	}
	return n
}

func plan(input io.Reader) (review, error) {
	var out review
	limited := &io.LimitedReader{R: input, N: 65537}
	scan := bufio.NewScanner(limited)
	scan.Buffer(make([]byte, 512), 512)
	if !scan.Scan() {
		return out, invalid
	}
	header := strings.Split(scan.Text(), ",")
	if len(header) != 5 || header[0] != "WUP1" || !digest.MatchString(header[3]) || !digest.MatchString(header[4]) || header[3] == header[4] {
		return out, invalid
	}
	count := number(header[1])
	out.Stage = number(header[2])
	if count == 0 || count > 256 || out.Stage == 0 || out.Stage > count {
		return out, invalid
	}
	out.Candidate, out.Fallback = header[3], header[4]
	out.Blocked = map[string][]string{}
	sites := map[string]bool{}
	stages := map[int]bool{}
	for scan.Scan() {
		f := strings.Split(scan.Text(), ",")
		if len(f) != 7 || number(f[0]) == 0 || sites[f[0]] || len(sites) >= count {
			return out, invalid
		}
		site, stage, state := f[0], number(f[1]), f[2]
		if stage == 0 || stage > count || (state != "verified" && state != "prepared" && state != "waiting" && state != "failed") {
			return out, invalid
		}
		sites[site] = true
		stages[stage] = true
		for _, v := range f[3:6] {
			if v != "yes" && v != "no" && v != "unknown" {
				return out, invalid
			}
		}
		if f[6] != "compatible" && f[6] != "restore" && f[6] != "unknown" {
			return out, invalid
		}
		block := func(reason string) { out.Blocked[site] = append(out.Blocked[site], reason) }
		switch {
		case stage < out.Stage:
			out.Earlier++
			if state != "verified" {
				block("earlier_stage_unverified")
			}
		case stage == out.Stage:
			out.Current++
			if state != "prepared" {
				block("site_not_prepared")
			}
			if f[6] == "restore" {
				out.Restore++
			}
		default:
			out.Later++
			if state != "waiting" {
				block("later_stage_not_waiting")
			}
			continue
		}
		for i, reason := range []string{"backup_unverified", "queues_unreconciled", "recovery_unverified"} {
			if f[i+3] != "yes" {
				block(reason)
			}
		}
		if f[6] == "unknown" {
			block("schema_unknown")
		}
	}
	if scan.Err() != nil || limited.N == 0 || len(sites) != count || out.Current == 0 {
		return out, invalid
	}
	for i := 1; i <= len(stages); i++ {
		if !stages[i] {
			return out, invalid
		}
	}
	return out, nil
}

func run() error {
	if len(os.Args) != 8 {
		return invalid
	}
	verifier := os.Args[1]
	if !filepath.IsAbs(verifier) || !version.MatchString(os.Args[2]) || !version.MatchString(os.Args[5]) {
		return invalid
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	r, err := plan(os.Stdin)
	if err != nil {
		return invalid
	}
	if exec.CommandContext(ctx, "dpkg", "--compare-versions", os.Args[2], "gt", os.Args[5]).Run() != nil {
		return invalid
	}
	for i, expected := range []string{r.Candidate, r.Fallback} {
		args := os.Args[2+i*3 : 5+i*3]
		if !filepath.IsAbs(args[1]) || !filepath.IsAbs(args[2]) {
			return invalid
		}
		data, err := exec.CommandContext(ctx, "bash", verifier, "verify-digest", args[0], args[1], args[2]).Output()
		if err != nil || string(data) != expected+"\n" {
			return invalid
		}
	}
	if json.NewEncoder(os.Stdout).Encode(r) != nil || len(r.Blocked) > 0 {
		return invalid
	}
	return nil
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, invalid)
		os.Exit(1)
	}
}
