// Command agent-windows sends one heartbeat from an already enrolled lab machine.
package main

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"flag"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"time"
	"unsafe"

	"github.com/maazwaqar33/Wardstack/internal/checkin"
	"github.com/maazwaqar33/Wardstack/internal/secure"
	"golang.org/x/sys/windows"
)

// Require a local regular file owned by the current user, with a single
// allow entry for that same user. Check and read through the same handle.
func privateFile(path string) ([]byte, error) {
	bad := errors.New("expected a local owner-only credential file")
	if !filepath.IsAbs(path) || len(filepath.VolumeName(path)) != 2 || strings.Contains(path[2:], ":") {
		return nil, bad
	}
	drive, err := windows.UTF16PtrFromString(filepath.VolumeName(path) + "\\")
	if err != nil || windows.GetDriveType(drive) != windows.DRIVE_FIXED {
		return nil, bad
	}
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, bad
	}
	h, err := windows.CreateFile(name, windows.GENERIC_READ, windows.FILE_SHARE_READ, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return nil, bad
	}
	file := os.NewFile(uintptr(h), path)
	defer file.Close()
	var info windows.ByHandleFileInformation
	if windows.GetFileInformationByHandle(h, &info) != nil || info.FileAttributes&(windows.FILE_ATTRIBUTE_DIRECTORY|windows.FILE_ATTRIBUTE_REPARSE_POINT) != 0 || info.NumberOfLinks != 1 {
		return nil, bad
	}
	sd, err := windows.GetSecurityInfo(h, windows.SE_FILE_OBJECT, windows.OWNER_SECURITY_INFORMATION|windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		return nil, bad
	}
	defer runtime.KeepAlive(sd)
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return nil, bad
	}
	owner, _, err := sd.Owner()
	if err != nil || owner == nil || !owner.Equals(user.User.Sid) {
		return nil, bad
	}
	acl, _, err := sd.DACL()
	if err != nil || acl == nil || acl.AceCount != 1 {
		return nil, bad
	}
	var ace *windows.ACCESS_ALLOWED_ACE
	if windows.GetAce(acl, 0, &ace) != nil || ace == nil || ace.Header.AceType != windows.ACCESS_ALLOWED_ACE_TYPE || ace.Header.AceFlags != 0 {
		return nil, bad
	}
	if !owner.Equals((*windows.SID)(unsafe.Pointer(&ace.SidStart))) {
		return nil, bad
	}
	data, err := io.ReadAll(io.LimitReader(file, 65537))
	if err != nil || len(data) == 0 || len(data) > 65536 {
		clear(data)
		return nil, bad
	}
	return data, nil
}

func run() error {
	once := flag.Bool("heartbeat", false, "send one authenticated heartbeat and exit")
	flag.Parse()
	if !*once || flag.NArg() != 0 || os.Getenv("WARDSTACK_SPOOL_DIR") != "" || os.Getenv("WARDSTACK_SPOOL_KEY") != "" {
		return errors.New("only -heartbeat is supported, without queue settings")
	}
	addr, err := secure.Address(os.Getenv("WARDSTACK_CONTROLLER"))
	if err != nil {
		return err
	}
	ca, err := privateFile(os.Getenv("WARDSTACK_SERVER_CA"))
	if err != nil {
		return err
	}
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM(ca) {
		return errors.New("invalid controller trust bundle")
	}
	cert, err := privateFile(os.Getenv("WARDSTACK_CERT"))
	if err != nil {
		return err
	}
	key, err := privateFile(os.Getenv("WARDSTACK_KEY"))
	if err != nil {
		return err
	}
	defer clear(key)
	pair, err := tls.X509KeyPair(cert, key)
	if err != nil {
		return errors.New("invalid agent certificate or key")
	}
	client := &http.Client{
		Transport:     &http.Transport{TLSClientConfig: &tls.Config{RootCAs: roots, Certificates: []tls.Certificate{pair}, MinVersion: tls.VersionTLS13}},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Timeout:       6 * time.Second,
	}
	defer client.CloseIdleConnections()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	return checkin.Once(ctx, client, "https://"+addr.String())
}
func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
