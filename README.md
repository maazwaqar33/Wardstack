# Wardstack

A self-hosted security and observability workspace in development. Wardstack brings incident review, asset coverage and event history into one place.

**Current release stage — interactive design preview.** All examples are synthetic. There is no collector, authentication service or enforcement engine. Keep the preview on your own computer and use sample data only.

## Try it locally

Use Node.js 24 and npm. From the repository root, run

```sh
cd apps/web
npm ci --ignore-scripts
npm run dev
```

Open [the local preview](http://127.0.0.1:5173). Select **Guided tour** in the navigation or press **Ctrl K** or **⌘ K** to find an incident or asset. Review marks reset on a full browser reload. The theme stays in browser storage.

## What to explore

- Select **Critical incidents**, inspect the evidence and undo a review.
- Open **Unknown** in asset coverage to see which signals need verification.
- Change the activity window and use the chart arrow keys or open **Event explorer** for the table.
- Try **Settings** to see empty and disconnected states. Restore sample data from either state.

## Build and test

Run these commands from `apps/web`. The local browser tests use installed Google Chrome.

```sh
npm run build
npm test
npm run preview
```

The build generates a static preview in `dist`, local fonts, license notices and verified Brotli sidecars. The preview server listens on loopback. Do not use it to serve a production deployment.

## Project information

Read the [project context](docs/context.md) for the intended scope, [preview guide](docs/preview.md) for setup and troubleshooting, [integration status](docs/integrations.md) for permissions, and [security policy](SECURITY.md) for reporting. See [contributing](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md) before opening a change.

Original code is licensed under [Apache 2.0](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md).
