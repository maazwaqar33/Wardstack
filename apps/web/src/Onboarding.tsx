import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import "./onboarding.css";

export type Review = {
  origin: string;
  workspace: string;
  location: string;
  management: string;
  agents: string;
  source?: string;
  certificate?: string;
};

export function verifyScope(
  review: Review | undefined,
  scope: { workspace?: string; location?: string },
  source?: FormDataEntryValue,
  certificate?: FormDataEntryValue,
) {
  if (
    !review ||
    review.origin !== window.location.origin ||
    !review.origin.startsWith("https://") ||
    !review.management ||
    !review.agents ||
    !review.workspace ||
    !review.location ||
    (source
      ? review.workspace !== scope.workspace ||
        review.location !== scope.location ||
        source !== review.source ||
        typeof certificate !== "string" ||
        certificate.toLowerCase() !== review.certificate
      : review.source || review.certificate)
  )
    throw Error(
      "The service couldn’t confirm this scope. Check the HTTPS address, service version and installation settings.",
    );
}

const guidance = {
  native:
    "Check the access service environment and dedicated Linux service accounts.",
  compose:
    "Check the core profile, role mounts and numeric service identities.",
  source: "Check the access process environment and private credential files.",
};

export function ScopeReview({
  review,
  busy,
}: {
  review: Review;
  busy: boolean;
}) {
  const [profile, setProfile] = useState<keyof typeof guidance | "">("");
  return (
    <div className="setup-review">
      <div className="scope-caption">
        <ShieldCheck size={17} />
        {review.source ? "Certificate scope" : "Step 2 of 3 · Primary passkey"}
      </div>
      <dl>
        <dt>Workspace</dt>
        <dd>
          {review.workspace} · Location {review.location}
        </dd>
        <dt>Console</dt>
        <dd>{review.origin}</dd>
        <dt>Management</dt>
        <dd>{review.management}</dd>
        <dt>Agent network</dt>
        <dd>{review.agents}</dd>
        {review.source && (
          <>
            <dt>Source</dt>
            <dd>{review.source}</dd>
          </>
        )}
      </dl>
      {review.source ? (
        <>
          <div className="scope-caption">Certificate fingerprint</div>
          <code>{review.certificate}</code>
          <p>
            Linux heartbeat and optional CPU, memory and queue disk readings.
          </p>
          <ul>
            <li>Unprivileged account · One sample per minute in watch mode.</li>
            <li>
              Encrypted queue up to 128 MiB. Packaged limits of 128 MiB RAM and
              ¼ CPU.
            </li>
            <li>
              Manual expiry unless held · Samples after 14 days, access audits
              after 180 days.
            </li>
          </ul>
          <small>
            Choose readings on the host. Grants cover all supported readings and
            never permit remote commands.
          </small>
        </>
      ) : (
        <>
          <label>
            Installed profile
            <select
              required
              disabled={busy}
              value={profile}
              onChange={(e) => setProfile(e.target.value as typeof profile)}
            >
              <option value="" disabled>
                Choose for guidance
              </option>
              <option value="native">Native Linux</option>
              <option value="compose">Docker Compose</option>
              <option value="source">Source build</option>
            </select>
          </label>
          <small aria-live="polite">
            {profile
              ? guidance[profile]
              : "Local guidance only. To correct the scope, update the service configuration."}
          </small>
          <p>
            Back up the vault key separately. Keep two authenticators apart.
            Losing both prevents owner recovery.
          </p>
        </>
      )}
      <label className="scope-consent">
        <input type="checkbox" required disabled={busy} />
        <span>
          {review.source
            ? "I verified the fingerprint, source and collection scope."
            : "The workspace, location and trusted networks match my organization."}
        </span>
      </label>
    </div>
  );
}
