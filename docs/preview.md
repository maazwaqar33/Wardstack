# Preview guide

From the repository root, change to `apps/web`. Use Node 24 and npm 11. Install the locked dependencies with `npm ci --ignore-scripts` and start `npm run dev`. The default port is 5173. To choose a different development port, set the shell variable `WARDSTACK_PREVIEW_PORT` before starting. No configuration file or credentials are required.

For an offline demonstration, prepare the build on a connected development machine with `npm run build`. Transfer only the generated `dist` directory including its notices. Serve it at the root of an existing loopback HTTP server. Opening the HTML file directly can prevent modules from loading. The application needs no external assets. A server using precompressed files must negotiate Brotli and send the correct content type, Content-Encoding and Vary headers.

If the port is busy, change the development port or stop the earlier preview you started. If navigation fails after rebuilding, reload the browser to pick up the new asset names. For a disconnected or empty workspace, choose **Load sample data**. The preview intentionally has no live refresh feed. Try the [incident review workflow](incidents.md#try-the-preview) with the bundled cases.

To update, stop the server, review changes, reinstall from the lockfile and rebuild. To remove the preview, stop the server, clear site data for the local origin and remove the local build and dependencies when no longer needed. There is no service or database to uninstall.

Native Linux packages, Compose deployments, signed offline installers and upgrades are planned. No production install procedure has been validated.
