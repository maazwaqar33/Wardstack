# Third-party notices

The web preview uses React, Radix UI, Floating UI and supporting libraries, Lucide icons and the Inter typeface. The package lock in `apps/web` records exact versions. Lucide includes ISC and MIT notices. Inter retains the SIL Open Font License.

The build copies the project license and collects installed runtime dependency license texts in `dist/THIRD_PARTY_NOTICES.txt`. Preserve both files when redistributing the preview. Build and test tools have their own licenses and are excluded from the preview distribution.

## Linux development tools

The Go module pins the MySQL driver (MPL-2.0), go-webauthn, bbolt (MIT), age and its HPKE dependency (BSD-style licenses), the Go crypto and time packages and their dependencies. See go.mod and go.sum for versions and checksums. The lab expects a separately installed MySQL Community 8.4 distribution. The checkout contains no database binaries, Go toolchains or compiled agents. The Linux build collects Go and module license texts in `GO_NOTICES.txt` alongside the owner bundle and its web notices. Preserve them in native and image distributions. Review all applicable module and distribution notices before shipping binaries.
