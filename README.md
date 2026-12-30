# Wardstack

A self-hosted security and observability workspace in development. Wardstack brings incident review, asset coverage and event history into one place.

**Development status** — the dashboard uses synthetic data. A separate [owner console and Linux agent](docs/integrations.md#owner-console-and-linux-agent) support passkey onboarding, certificate enrollment, buffered heartbeat delivery and reporting gap history in an isolated environment. The [incident guide](docs/incidents.md) covers detection rules and investigation. The [operator guide](docs/recovery.md) covers retention, encrypted exports and backup recovery. No enforcement engine is enabled.

The [Linux deployment guide](docs/integrations.md#package-and-install-on-linux) covers building a Debian amd64 package, verifying signed offline releases, systemd and optional Compose profiles. Use these in an isolated environment while deployment acceptance is in progress.

**Continuing development?** Start with the [contributor handoff](docs/progress.md#contributor-handoff) for the latest implementation, the next milestone, code entry points and pending deployment steps. The [five-phase checklist](docs/progress.md#how-to-read-this-tracker) tracks verified work and open release checks. The [application health guide](docs/application-health.md) covers project policies, browser, Node and PHP adapters, offline diagnostics and optional Linux Node journals.

## Try it locally

Use Node.js 24 and npm. From the repository root, run

```sh
cd apps/web
npm ci --ignore-scripts
npm run dev
```

Open [the local preview](http://127.0.0.1:5173). Select **Guided tour** in the navigation or press **Ctrl K** or **⌘ K** to find an incident or asset. Sample decisions reset on a full browser reload. The theme stays in browser storage.

## What to explore

- Select **Critical incidents** and use the **Open** control on a row to start a review or dismiss the case. From **In review**, choose **Blocked**, select a reason and confirm. Use **Resume review** to continue.
- Open **Unknown** in asset coverage to see which signals need verification.
- Change the activity window and use the chart arrow keys or open **Event explorer** for the table.
- Select **Access reviews → Compare Linux accounts** to review synthetic administrator and group changes.
- Open **App health** for grouped errors. Select a checkout occurrence to review its stack, request timeline, sample replay and CPU profile. Expand **Compare releases** to inspect deployments and observed failures.
- Try **Settings** to see empty and disconnected states. Restore sample data from either state.

## Build the preview

Run these commands from `apps/web`.

```sh
npm run build
npm run preview
```

The build generates a static preview in `dist`, local fonts, license notices and verified Brotli sidecars. The preview server listens on loopback. Do not use it to serve a production deployment.

## Project information

See the [milestone tracker](docs/progress.md) for implementation and validation status. The [local notification guide](docs/notifications.md) covers optional SMTP delivery and retries.

Read the [project context](docs/context.md) for the intended scope, [preview guide](docs/preview.md) for setup and troubleshooting, [integration status](docs/integrations.md) for permissions, and [security policy](SECURITY.md) for reporting. See [contributing](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md) before opening a change.

Original code is licensed under [Apache 2.0](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md).
