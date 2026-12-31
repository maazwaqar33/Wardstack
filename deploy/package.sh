#!/usr/bin/env bash
# Assemble a Linux amd64 package from a fresh stage. No service starts at install.
set -euo pipefail
export LC_ALL=C
if [[ $# != 3 || ! $1 =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo 'Usage: package.sh MAJOR.MINOR.PATCH STAGE OUTPUT_DIRECTORY' >&2
  exit 2
fi
version=$1
stage=$(realpath -e -- "$2")
out=$(realpath -e -- "$3")
here=$(cd "$(dirname "$0")" && pwd)
deb="$out/wardstack_${version}_amd64.deb"
[[ ! -e $deb && ! -L $deb ]] || { echo 'Release already exists' >&2; exit 1; }
umask 022
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
app=$root/usr/lib/wardstack
units=$root/usr/lib/systemd/system
users=$root/usr/lib/sysusers.d/wardstack.conf
install -d -m 0755 "$root/DEBIAN" "$app/bin" "$app/web/assets" "$units" "$(dirname "$users")"
cat > "$root/DEBIAN/control" <<EOF
Package: wardstack
Version: $version
Architecture: amd64
Maintainer: Wardstack contributors <maazwaqar33@users.noreply.github.com>
Section: admin
Priority: optional
Description: Wardstack owner console, Linux agent and local operators
EOF
for cmd in access agent archive control-plane coverage delivery-alert detect enroll migrate notify; do
  src=$stage/bin/$cmd
  [[ -f $src && ! -L $src ]] || exit 1
  readelf -h "$src" | grep 'Machine:.*X86-64' >/dev/null
  install -m 0755 "$src" "$app/bin/$cmd"
done
install -m 0644 "$stage/GO_NOTICES.txt" "$here/Dockerfile" "$app/"
install -m 0644 "$here/container.ignore" "$app/.dockerignore"
sed "s/@VERSION@/$version/g" "$here/compose.yaml" > "$app/compose.yaml"
install -m 0644 "$stage/web/"{LICENSE,THIRD_PARTY_NOTICES.txt,mark.svg,access.html} "$app/web/"
install -m 0644 "$stage/web/assets/"*.{js,css,woff2} "$app/web/assets/"
install -Dm 0644 "$stage/web/LICENSE" "$root/usr/share/doc/wardstack/copyright"

service() {
  local name=$1 memory=$2 cpu=$3 args=$4
  local user=wardstack-$name file=$units/wardstack-$name.service
  echo "u $user - \"Wardstack $name\"" >> "$users"
  cat > "$file" <<EOF
[Unit]
Description=Wardstack $name
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=120
StartLimitBurst=4

[Service]
Type=exec
User=$user
Group=$user
EnvironmentFile=/etc/wardstack/$name/service.env
ExecStart=/usr/lib/wardstack/bin/$name$args
UMask=0077
Restart=on-failure
RestartSec=10
TimeoutStopSec=30
MemoryMax=$memory
CPUQuota=$cpu
TasksMax=64
LimitNOFILE=1024
LimitCORE=0
NoNewPrivileges=yes
CapabilityBoundingSet=
AmbientCapabilities=
ProtectSystem=strict
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
PrivateDevices=yes
PrivateTmp=yes
RestrictSUIDSGID=yes
RestrictNamespaces=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
LockPersonality=yes
MemoryDenyWriteExecute=yes
EOF
  case "$name" in
    access) echo 'Environment=WARDSTACK_WEB_DIR=/usr/lib/wardstack/web' >> "$file" ;;
    agent) printf 'StateDirectory=wardstack-agent\nStateDirectoryMode=0700\n' >> "$file" ;;
  esac
  printf '\n[Install]\nWantedBy=multi-user.target\n' >> "$file"
}
service access 512M 100% ''
service control-plane 256M 100% ''
service agent 128M 25% ' -watch'
for worker in detect notify; do
  service "$worker" 128M 50% ' -watch -workspace ${WARDSTACK_WORKSPACE} -location ${WARDSTACK_LOCATION}'
done
# A local supervisor runs the check on demand and collects its JSON and exit code.
echo 'u wardstack-notify-check - "Wardstack delivery monitor"' >> "$users"
echo 'u wardstack-delivery-alert - "Wardstack delivery alerts"' >> "$users"
chmod 0755 "$root"
dpkg-deb --root-owner-group -Zgzip -z6 --build "$root" "$deb"
