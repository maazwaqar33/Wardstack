import { useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import {
  approvedReadings,
  optionalReadings,
  readingSummary,
} from "./readingPermissions";
import { validPolicy, type RetentionPolicy } from "./RetentionPreview";
import "./onboarding.css";

const profiles = {
  native: "Native Linux",
  compose: "Docker Compose",
  source: "Source build",
};
const guidance = {
  native:
    "Check the access service environment and dedicated Linux service accounts.",
  compose:
    "Check the core profile, role mounts and numeric service identities.",
  source: "Check the access process environment and private credential files.",
};
export type Installation = {
  organization: string;
  workspace: string;
  location: string;
  profile: keyof typeof profiles;
};
export type Review = {
  origin: string;
  workspace: string;
  location: string;
  management: string;
  agents: string;
  accountFiles: boolean;
  installation?: Installation | null;
  source?: string;
  certificate?: string;
  readings?: number;
  retention?: RetentionPolicy;
};
const draftKey = "wardstack.installation.v1";
const fields = ["organization", "workspace", "location", "profile"] as const;
function validProfile(v: Installation) {
  return (
    v &&
    Object.hasOwn(profiles, v.profile) &&
    fields.every(
      (k) =>
        typeof v[k] === "string" &&
        v[k].length <= 80 &&
        v[k].trim() === v[k] &&
        v[k].length > 0 &&
        !/[\p{C}]/u.test(v[k]),
    )
  );
}
export function forgetDraft() {
  try {
    sessionStorage.removeItem(draftKey);
  } catch {
    /* Browser storage may be disabled. */
  }
}
function savedDraft() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? "null");
    if (validProfile(saved)) return saved as Installation;
  } catch {
    /* Drafts are optional. */
  }
}
export function SetupProgress({ current }: { current: number }) {
  const steps = ["Organization", "Owner", "Review", "Recovery"];
  return (
    <ol aria-label="Installation progress" className="setup-progress">
      {steps.map((name, i) => (
        <li
          key={name}
          aria-current={current === i + 1 ? "step" : undefined}
          data-complete={current > i + 1}
        >
          {name}
        </li>
      ))}
    </ol>
  );
}
export function InstallationForm({
  initial,
  first,
  busy,
  submit,
}: {
  initial?: Installation | null;
  first: boolean;
  busy: boolean;
  submit: (value: Installation) => void;
}) {
  const [draft] = useState(() => (first ? savedDraft() : undefined));
  const value = initial ?? draft;
  const [profile, choose] = useState<Installation["profile"] | "">(
    value?.profile ?? "",
  );
  const [warn, notice] = useState("");
  return (
    <form
      className="setup-fields"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !profile) return;
        const form = new FormData(e.currentTarget);
        const read = (key: string) => String(form.get(key) ?? "").trim();
        const labels = {
          organization: read("organization"),
          workspace: read("workspace"),
          location: read("location"),
          profile,
        };
        if (!validProfile(labels)) {
          notice("Use 1–80 visible characters for each name.");
          return;
        }
        if (first) {
          if (form.has("remember")) {
            try {
              sessionStorage.setItem(draftKey, JSON.stringify(labels));
            } catch {
              notice(
                "This browser cannot save a draft. Uncheck resume to continue.",
              );
              return;
            }
          } else forgetDraft();
        }
        submit(labels);
      }}
    >
      <p>
        {first
          ? "Name this installation. Have your setup code and two separate authenticators ready."
          : "Update the names shown in this console. The service controls scope IDs and network access."}
      </p>
      <label>
        Organization
        <input
          required
          maxLength={80}
          name="organization"
          defaultValue={value?.organization}
          autoComplete="organization"
          placeholder="Example Company"
        />
      </label>
      <label>
        Workspace
        <input
          required
          maxLength={80}
          name="workspace"
          defaultValue={value?.workspace}
          autoComplete="off"
          placeholder="Production"
        />
      </label>
      <label>
        Location
        <input
          required
          maxLength={80}
          name="location"
          defaultValue={value?.location}
          autoComplete="off"
          placeholder="Main office"
        />
      </label>
      <label>
        Installed profile
        <select
          required
          value={profile}
          onChange={(e) => choose(e.target.value as Installation["profile"])}
        >
          <option value="" disabled>
            Choose installation type
          </option>
          {Object.entries(profiles).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {profile && <small aria-live="polite">{guidance[profile]}</small>}
      {first && (
        <label className="scope-consent">
          <input type="checkbox" name="remember" defaultChecked={!!draft} />
          <span>
            Remember these names and profile in this tab until setup finishes.
          </span>
        </label>
      )}
      {warn && <p role="alert">{warn}</p>}
      <button className="primary" disabled={busy}>
        {first ? "Continue to owner" : "Review changes"}
        <ArrowRight />
      </button>
    </form>
  );
}

export function ReadingChoices({ initial = 0 }: { initial?: number }) {
  return (
    <fieldset className="reading-choices">
      <legend>Optional readings</legend>
      <small>
        Heartbeat and delivery counters are included. Only select readings
        approved for this source.
      </small>
      {optionalReadings.map((r) => (
        <label key={r.bit} className="scope-consent">
          <input
            type="checkbox"
            name="reading"
            value={r.bit}
            defaultChecked={Boolean(initial & r.bit)}
          />
          <span>
            {r.label}
            <small>{r.detail}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function verifyScope(
  review: Review | undefined,
  scope: { workspace?: string; location?: string },
  source?: FormDataEntryValue,
  certificate?: FormDataEntryValue,
  installation?: Installation,
  readings?: number,
) {
  if (
    !review ||
    review.origin !== window.location.origin ||
    !review.origin.startsWith("https://") ||
    !review.management ||
    !review.agents ||
    !review.workspace ||
    !review.location ||
    (scope.workspace !== undefined &&
      (scope.workspace !== review.workspace ||
        scope.location !== review.location)) ||
    (installation &&
      fields.some((k) => installation[k] !== review.installation?.[k])) ||
    (source
      ? !validPolicy(review.retention) ||
        source !== review.source ||
        typeof certificate !== "string" ||
        certificate.toLowerCase() !== review.certificate ||
        readings !== review.readings
      : review.source || review.certificate)
  ) {
    throw Error(
      "The service couldn’t confirm these settings. Check the HTTPS address, installation and service version.",
    );
  }
}

export function ScopeReview({
  review,
  busy,
  first,
}: {
  review: Review;
  busy: boolean;
  first: boolean;
}) {
  const info = review.installation;
  const mask = review.readings ?? 0;
  const flags = approvedReadings(mask)
    .map((r) => r.flag)
    .join(" ");
  return (
    <div className="setup-review">
      <div className="scope-caption">
        <ShieldCheck size={17} />
        {review.source ? "Certificate scope" : "Installation scope"}
      </div>
      <dl>
        {info && (
          <>
            <dt>Organization</dt>
            <dd>{info.organization}</dd>
            <dt>Profile</dt>
            <dd>{profiles[info.profile]}</dd>
          </>
        )}
        <dt>Workspace</dt>
        <dd>
          {info?.workspace} #{review.workspace}
        </dd>
        <dt>Location</dt>
        <dd>
          {info?.location} #{review.location}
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
            <b>Approved readings</b>
          </p>
          <div>{readingSummary(mask)}</div>
          <ul>
            <li>
              One heartbeat per minute in watch mode for reporting gaps and
              queue health. No remote commands or account files.
            </li>
            <li>
              Unprivileged agent · Encrypted queue up to 128 MiB. Packaged
              limits of 128 MiB RAM and ¼ CPU.
            </li>
            <li>
              {review.retention?.held ? "Deletion on hold" : "Manual expiry"} ·
              Samples after {review.retention?.days.heartbeats} days, access
              audits after {review.retention?.days.access_audit}{" "}
              {review.retention?.days.access_audit === 1 ? "day" : "days"}.
            </li>
          </ul>
          <small>
            Set the matching flags on the host. Extra readings cause the whole
            sample to be quarantined.
          </small>
          <code>agent -watch{flags && " " + flags}</code>
        </>
      ) : (
        <>
          <small>
            Correct any unexpected IDs, HTTPS address or networks in the service
            configuration.
          </small>
          <p>
            <b>Collection permissions</b>
          </p>
          <ul>
            <li>
              {first
                ? "No agents are enrolled. Each source needs its own approval."
                : "Existing permissions are unchanged. Review each source in Inventory history."}
            </li>
            <li>
              Account exports ·{" "}
              {review.accountFiles
                ? "Directory configured. Each schedule needs owner approval."
                : "Scheduled intake off."}
            </li>
            <li>
              Setup grants no remote command access. Optional integrations can
              wait.
            </li>
          </ul>
          <p>
            Back up the vault key separately. Keep both authenticators apart.
            Losing both prevents owner recovery.
          </p>
        </>
      )}
      <label className="scope-consent">
        <input type="checkbox" required disabled={busy} />
        <span>
          {review.source
            ? "I verified the fingerprint, source and collection permissions."
            : "I verified the installation scope, trusted networks and recovery plan."}
        </span>
      </label>
    </div>
  );
}
