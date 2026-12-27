# Integration status

The preview reads bundled examples. It needs no credentials or external permissions. Do not connect it to a production network.

| Planned source | Evidence expected | Permission boundary |
| --- | --- | --- |
| Linux | Inventory, heartbeat and selected audit events | Dedicated read-only agent with explicit enrollment |
| Applications | Sanitized errors, request timings and release markers | Optional project-scoped ingestion, no repository access |
| Identity provider | Users, roles and access changes | Selected directory read permissions |
| Database | Changes to selected tables and separate audit events | Independent read, change-stream and action accounts |
| Mail and network gateway | Approved metadata and delivery status | Explicit policy and source selection |

A change stream alone cannot establish who read a record or which roles an application enforced. Each connector will need verified permissions, field mapping, a test event, rotation and removal instructions. External connectors and application SDKs are still planned.

## Owner console and Linux agent

This is an experimental single-owner installation for an isolated Linux environment. Access management has its own HTTPS listener. The sample dashboard reads no operational data.

### Prepare an installation

Build the web bundle as described in the README. From the repository root, use Go 1.27 to build the commands with `go build -o bin/ ./cmd/...`. Set up an empty MySQL Community 8.4 database named `wardstack` on a private address with verified TLS. Configure private DNS and a trusted certificate covering the owner hostname and enrollment IP. Use a separate trusted issuer for agent certificates.

Each command that uses MySQL takes `WARDSTACK_DB_ADDR` (private IP and port), `WARDSTACK_DB_CA` and its own `WARDSTACK_DB_PASSWORD_FILE`. The database certificate must cover the IP. Keep secrets in restricted files outside the checkout. Use dedicated database accounts restricted to the appropriate host and encrypted transport.

| Command and database account | Required access |
| --- | --- |
| migrate · wardstack_migrate | CREATE and REFERENCES on the schema. SELECT, INSERT and UPDATE on wardstack_schema. |
| access · wardstack_access | SELECT, INSERT, UPDATE on installation_owner. SELECT, INSERT, DELETE on enrollment_grants. SELECT and INSERT on access_audit. SELECT and INSERT on sources with UPDATE limited to cert_sha256, revoked_at and last_seen. |
| control-plane · wardstack_ingest | SELECT on sources and UPDATE on last_seen. SELECT and INSERT on heartbeats. |
| coverage · wardstack_reader | SELECT on workspace_id, location_id, source_id, last_seen and revoked_at in sources. This account can read all lab locations. |

Run `bin/migrate` before granting application access. Back up before schema changes. A changed or incomplete journal requires inspection and recovery before retrying.

### Start the owner console

Set the following environment variables for the access command. Address values use numeric private or loopback IPs and nonzero ports. Networks use explicit CIDR prefixes. Certificate and key settings are file paths.

| Variable | Meaning |
| --- | --- |
| WARDSTACK_ORIGIN | Exact HTTPS origin with the private DNS name and any nonstandard port. Omit the trailing slash. |
| WARDSTACK_ACCESS_ADDR, WARDSTACK_MANAGEMENT_NETWORK | Console listener and permitted browser network |
| WARDSTACK_ENROLL_ADDR, WARDSTACK_AGENT_NETWORK | Separate enrollment listener and permitted agent network |
| WARDSTACK_WORKSPACE, WARDSTACK_LOCATION | Fixed positive numeric scope IDs |
| WARDSTACK_WEB_DIR | Absolute path to the built apps/web/dist directory |
| WARDSTACK_CERT, WARDSTACK_KEY, WARDSTACK_AGENT_CA | Server certificate, private key and trusted agent CA |
| WARDSTACK_VAULT_KEY, WARDSTACK_BOOTSTRAP_FILE | Separate private files for the encryption key and one-time setup code |

1. Run `bin/access -init-key` once. Back up the resulting key separately from MySQL. The owner record depends on this key, the origin and the configured scope.
2. Run `bin/access -init-setup` and start `bin/access`. The private code expires 15 minutes after creation. The initialization commands refuse to overwrite files.
3. Open the configured origin. In a browser with WebAuthn JSON support, enter the setup code, a named owner and a password of at least 15 characters. Register two distinct passkeys. Keep them on separate authenticators. The service verifies distinct credentials and cannot guarantee physical separation.
4. Remove the setup file and unset WARDSTACK_BOOTSTRAP_FILE after registration. Sign in using the password and either key. A new sign-in replaces the previous session. Each session expires after 15 minutes. Sensitive operations require another passkey verification.

If one key is lost, sign in with the other and use **Replace a passkey**. A forgotten password requires both registered passkeys. Either change ends the session and cancels unused grants. There is no bypass for loss of both keys. Keep recovery materials independently protected.

### Enroll an agent

Use an independently issued client certificate. On the agent, set WARDSTACK_CERT and WARDSTACK_KEY to its own certificate and owner-only private key. Run `bin/enroll -fingerprint`. Compare the displayed fingerprint over a trusted channel before approving the source ID in **Enroll an agent**.

Transfer the five-minute single-use code privately to an owner-only file named by WARDSTACK_ENROLL_TOKEN_FILE. Set WARDSTACK_SERVER_CA and WARDSTACK_ENROLL_ADDR, run `bin/enroll`, then remove the code file. Rotation follows the same procedure with the replacement certificate. Revoking the source cancels pending grants and stops future accepted heartbeats.

Start `bin/control-plane` with the server certificate and key, agent CA, agent network, ingest database settings and a separate WARDSTACK_LISTEN address. Set WARDSTACK_CONTROLLER on the agent to that listener and run `bin/agent` to send one heartbeat. The trusted local reader can use `bin/coverage -workspace 1 -location 1` with the configured IDs. A signal older than two minutes is marked missed. Freshness alone cannot establish host integrity.

No scheduled collector, production installer, external identity provider, distributed session store or tamper-resistant audit witness is included yet.
