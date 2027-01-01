// Command windows assembles an unsigned lab package. Run from the repository root.
package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
)

func main() {
	if err := build(); err != nil {
		log.Fatal(err)
	}
}

func build() error {
	if len(os.Args) != 3 || !regexp.MustCompile("^[0-9]+[.][0-9]+[.][0-9]+$").MatchString(os.Args[1]) {
		return errors.New("usage: go run ./deploy/windows VERSION OUTPUT_DIRECTORY")
	}
	name := "wardstack-agent-windows-amd64-" + os.Args[1] + "-lab.zip"
	out := filepath.Join(os.Args[2], name)
	tmp, err := os.MkdirTemp("", "wardstack-build-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	goTool := func(args ...string) (string, error) {
		cmd := exec.Command(filepath.Join(runtime.GOROOT(), "bin", "go"), args...)
		cmd.Env = append(os.Environ(), "GOOS=windows", "GOARCH=amd64", "GOAMD64=v1", "CGO_ENABLED=0", "GOWORK=off", "GOFLAGS=", "GOTOOLCHAIN=local")
		cmd.Stderr = os.Stderr
		result, err := cmd.Output()
		return strings.TrimSpace(string(result)), err
	}
	const target = "./cmd/agent-windows"
	exe := filepath.Join(tmp, "wardstack-agent.exe")
	if _, err := goTool("build", "-mod=readonly", "-trimpath", "-buildvcs=false", "-o", exe, target); err != nil {
		return err
	}
	dir, err := goTool("list", "-mod=readonly", "-m", "-f", "{{.Dir}}", "golang.org/x/sys")
	if err != nil || dir == "" {
		return errors.New("cannot locate the Windows dependency license")
	}
	var payload bytes.Buffer
	archive := zip.NewWriter(&payload)
	files := [][2]string{{"wardstack-agent.exe", exe}, {"LICENSE", "LICENSE"}, {"GO_LICENSE.txt", filepath.Join(runtime.GOROOT(), "LICENSE")}, {"SYS_LICENSE.txt", filepath.Join(dir, "LICENSE")}, {"READ-ME.txt", "deploy/windows/READ-ME.txt"}}
	var manifest bytes.Buffer
	fmt.Fprintf(&manifest, "Wardstack %s lab build · %s\n", os.Args[1], runtime.Version())
	for _, item := range files {
		data, err := os.ReadFile(item[1])
		if err != nil {
			return err
		}
		file, err := archive.Create(item[0])
		if err != nil {
			return err
		}
		if _, err = file.Write(data); err != nil {
			return err
		}
		fmt.Fprintf(&manifest, "%x  %s\n", sha256.Sum256(data), item[0])
	}
	file, err := archive.Create("MANIFEST.txt")
	if err != nil {
		return err
	}
	if _, err = file.Write(manifest.Bytes()); err != nil {
		return err
	}
	if err = archive.Close(); err != nil {
		return err
	}
	dest, err := os.OpenFile(out, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, err = dest.Write(payload.Bytes())
	closeErr := dest.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	fmt.Printf("%x  %s\n", sha256.Sum256(payload.Bytes()), name)
	return nil
}
