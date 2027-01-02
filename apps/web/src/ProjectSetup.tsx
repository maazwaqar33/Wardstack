import { ReplayPolicyForm } from "./ReplayPolicyForm";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Settings2 } from "lucide-react";
import {
  captureKinds,
  capturePolicy,
  type CapturePolicy,
} from "../../../packages/observability";
import {
  vitalPolicy,
  type VitalPolicy,
} from "../../../packages/observability/browserVitals";
import { Modal } from "./Primitives";
import { ProjectMembers } from "./ProjectMembers";

const fields = {
  error: "Errors · Fault type, numeric symbols and lines",
  span: "Timing · Category, duration, optional span and parent IDs",
  profile: "Profiles · Mode, numeric stack, sample count and interval",
  log: "Logs · Level and numeric code",
  job: "Jobs · Result and duration",
  uptime: "Uptime · Result and duration",
  deploy: "Deployments · Common fields only",
};

function deployment(form: HTMLFormElement) {
  const data = new FormData(form);
  const runtime = data.get("runtime") as CapturePolicy["runtime"];
  const kinds = data.getAll("kind") as CapturePolicy["kinds"];
  return {
    project: Number(data.get("project")),
    service: Number(data.get("service")),
    runtime,
    environment: data.get("environment") as CapturePolicy["environment"],
    release: String(data.get("release")),
    samplePercent: Number(data.get("sample")),
    kinds:
      runtime === "php" || runtime === "go"
        ? kinds.filter((k) => k !== "profile")
        : kinds,
  };
}

type SetupPreset = Partial<
  Pick<
    CapturePolicy,
    "project" | "service" | "environment" | "runtime" | "release"
  >
>;
type SetupProps = { preset: SetupPreset };
export function ProjectSetup({ preset }: SetupProps) {
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={trigger}
        className="ah-setup"
        aria-label={
          preset.service
            ? `Set up ${preset.runtime} service ${preset.service}, ${preset.environment}, version ${preset.release}`
            : undefined
        }
        type="button"
        onClick={() => show(true)}
      >
        <Settings2 size={15} /> {preset.service ? "Set up" : "Project setup"}
      </button>
      {open && (
        <Modal
          title="Project setup"
          close={() => {
            show(false);
            requestAnimationFrame(() => trigger.current?.focus());
          }}
        >
          <p>
            Sample deployment · Verify the prefilled values before approving a
            policy.
          </p>
          <PolicyChooser preset={preset} />
        </Modal>
      )}
    </>
  );
}

function PolicyChooser({ preset }: SetupProps) {
  const [section, choose] = useState<
    "events" | "performance" | "members" | "replay"
  >("events");
  const { project, environment, release, runtime, service } = preset;
  const deployment =
    project && environment && release && runtime && service
      ? { project, environment, release, runtime, service }
      : null;
  const browser = !runtime || runtime === "browser";
  return (
    <>
      <div className="ah-tabs" role="group" aria-label="Setup section">
        <button
          type="button"
          aria-pressed={section === "events"}
          onClick={() => choose("events")}
        >
          Events
        </button>
        {browser && (
          <button
            type="button"
            aria-pressed={section === "performance"}
            onClick={() => choose("performance")}
          >
            Web Vitals
          </button>
        )}
        {browser && (
          <button
            type="button"
            aria-pressed={section === "replay"}
            onClick={() => choose("replay")}
          >
            Replay
          </button>
        )}
        {deployment && (
          <button
            type="button"
            aria-pressed={section === "members"}
            onClick={() => choose("members")}
          >
            Members
          </button>
        )}
      </div>
      {browser && section === "replay" && <ReplayPolicyForm />}
      <div hidden={section !== "events"}>
        <PolicyForm preset={preset} />
      </div>
      {browser && (
        <div hidden={section !== "performance"}>
          <VitalForm preset={preset} />
        </div>
      )}
      {deployment && (
        <div hidden={section !== "members"}>
          <ProjectMembers deployment={deployment} />
        </div>
      )}
    </>
  );
}

const metricLabels = {
  LCP: "Largest contentful paint · ms",
  INP: "Interaction to next paint · ms",
  CLS: "Cumulative layout shift · score",
};

function readVitalForm(form: HTMLFormElement) {
  const fields = new FormData(form);
  const aliases = String(fields.get("pages"))
    .split(",")
    .map((value) => value.trim());
  if (!aliases.every((value) => /^[1-9][0-9]{0,4}$/.test(value))) return;
  try {
    return vitalPolicy({
      project: Number(fields.get("project")),
      environment: fields.get("environment") as VitalPolicy["environment"],
      runtime: "browser",
      release: String(fields.get("release")),
      approved: true,
      pages: aliases.map(Number),
      metrics: fields.getAll("metric") as VitalPolicy["metrics"],
    });
  } catch {
    return;
  }
}

function VitalForm({ preset }: SetupProps) {
  const [preview, show] = useState<VitalPolicy>();
  const [approved, approve] = useState(false);
  const [output, publish] = useState("");
  const [error, fail] = useState("");
  const result = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (output) result.current?.focus();
  }, [output]);
  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = readVitalForm(event.currentTarget);
    if (
      !approved ||
      !current ||
      JSON.stringify(current) !== JSON.stringify(preview)
    ) {
      approve(false);
      show(current);
      publish("");
      fail("Review the current page IDs and metrics before approving.");
      return;
    }
    publish(JSON.stringify(current));
  }
  return (
    <form
      className="ah-project"
      autoComplete="off"
      onSubmit={generate}
      onChange={(event) => {
        if (
          event.target instanceof HTMLInputElement &&
          event.target.name === "approved"
        )
          return;
        publish("");
        approve(false);
        fail("");
        show(readVitalForm(event.currentTarget));
      }}
    >
      <p>
        Browser only · Final values from an approved provider. Capture stays
        off.
      </p>
      <div className="ah-project-fields">
        <label>
          Project ID
          <input
            type="number"
            required
            min="1"
            max="65535"
            placeholder="1"
            name="project"
            defaultValue={preset.project}
          />
        </label>
        <label>
          Environment
          <select name="environment" defaultValue={preset.environment}>
            <option value="development">Development</option>
            <option value="staging">Staging</option>
            <option value="production">Production</option>
          </select>
        </label>
        <label>
          Release
          <input
            required
            name="release"
            defaultValue={preset.release}
            pattern="[0-9]{1,6}[.][0-9]{1,6}[.][0-9]{1,6}"
            maxLength={20}
            placeholder="1.0.0"
          />
        </label>
        <label>
          Page IDs
          <input
            name="pages"
            required
            maxLength={448}
            placeholder="1, 2, 3"
            aria-describedby="vital-page-hint"
          />
        </label>
      </div>
      <p id="vital-page-hint">
        Up to 64 unique IDs from 1 to 65535, separated by commas.
      </p>
      <fieldset>
        <legend>Final readings</legend>
        {Object.entries(metricLabels).map(([metric, label]) => (
          <label key={metric}>
            <input type="checkbox" name="metric" value={metric} />
            <span>
              {metric} · {label}
            </span>
          </label>
        ))}
      </fieldset>
      <div role="status" className="ah-preview">
        {preview ? (
          <>
            <strong>
              Project {preview.project} · {preview.environment} · v
              {preview.release}
            </strong>
            <span>
              Pages {preview.pages.join(", ")} · {preview.metrics.join(", ")}
            </span>
            <p>Includes collection time. Each navigation needs consent.</p>
          </>
        ) : (
          "Check the deployment, page IDs and at least one metric."
        )}
      </div>
      <label>
        <input
          required
          type="checkbox"
          name="approved"
          disabled={!preview}
          checked={approved}
          onChange={(event) => {
            approve(event.target.checked);
            publish("");
          }}
        />
        I have approval for these browser pages and metrics.
      </label>
      {error && <p role="alert">{error}</p>}
      {output ? (
        <label className="ah-policy">
          <span role="status">Local policy · Use with browserVitals</span>
          <textarea
            ref={result}
            readOnly
            rows={5}
            value={output}
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      ) : (
        <button className="primary" disabled={!approved}>
          Generate policy
        </button>
      )}
    </form>
  );
}

function PolicyForm({ preset }: SetupProps) {
  const [runtime, setRuntime] = useState<CapturePolicy["runtime"]>(
    preset.runtime ?? "node",
  );
  const limited = runtime === "php" || runtime === "go";
  const [preview, setPreview] = useState<ReturnType<typeof deployment>>();
  const [approved, approve] = useState(false);
  const [policy, setPolicy] = useState("");
  const [error, fail] = useState("");
  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = deployment(event.currentTarget);
    if (!approved || JSON.stringify(current) !== JSON.stringify(preview)) {
      approve(false);
      setPolicy("");
      setPreview(current);
      fail("Review the current settings before approving.");
      return;
    }
    try {
      const config = capturePolicy({ ...current, approved: true });
      setPolicy(JSON.stringify(config));
      fail("");
    } catch {
      fail("Choose at least one signal and check the deployment details.");
    }
  }
  return (
    <form
      className="ah-project"
      onSubmit={generate}
      autoComplete="off"
      onChange={(event) => {
        if (policy) setPolicy("");
        if (error) fail("");
        if (
          event.target instanceof HTMLInputElement &&
          event.target.name === "approved"
        )
          return;
        approve(false);
        const form = event.currentTarget;
        const current = deployment(form);
        setRuntime(current.runtime);
        const valid = !form.querySelector(
          'input:invalid:not([name="approved"])',
        );
        setPreview(valid && current.kinds.length ? current : undefined);
      }}
    >
      <p>
        Create a local policy for one application and service. This form leaves
        monitoring off and saves nothing.
      </p>
      <div className="ah-project-fields">
        <label>
          Project ID
          <input
            required
            name="project"
            defaultValue={preset.project}
            type="number"
            min="1"
            max="65535"
            placeholder="1"
          />
        </label>
        <label>
          Service ID
          <input
            required
            name="service"
            defaultValue={preset.service}
            type="number"
            min="1"
            max="65535"
            placeholder="1"
          />
        </label>
        <label>
          Environment
          <select name="environment" defaultValue={preset.environment}>
            <option value="development">Development</option>
            <option value="staging">Staging</option>
            <option value="production">Production</option>
          </select>
        </label>
        <label>
          Runtime
          <select name="runtime" defaultValue={runtime}>
            <option value="node">Node</option>
            <option value="browser">Browser</option>
            <option value="php">PHP</option>
            <option value="go">Go</option>
          </select>
        </label>
        <label>
          Release
          <input
            required
            name="release"
            defaultValue={preset.release}
            placeholder="1.0.0"
            maxLength={20}
            pattern="[0-9]{1,6}[.][0-9]{1,6}[.][0-9]{1,6}"
          />
        </label>
        <label>
          Sampling %
          <input
            required
            name="sample"
            type="number"
            min="0"
            max="100"
            defaultValue="10"
          />
        </label>
      </div>
      <fieldset>
        <legend>Signals and included fields</legend>
        <p>
          Every signal includes project, environment, runtime, release,
          operation ID, signal type and time. Service ID belongs to the policy.
        </p>
        {captureKinds
          .filter((kind) => !limited || kind !== "profile")
          .map((kind) => (
            <label key={kind}>
              <input type="checkbox" name="kind" value={kind} />{" "}
              <span>
                {limited && kind === "span"
                  ? "Timing · Category and duration"
                  : fields[kind]}
              </span>
            </label>
          ))}
      </fieldset>
      <div className="ah-preview">
        <strong role="status">
          {preview
            ? `Project ${preview.project} · Service ${preview.service} · ${preview.environment} · ${preview.runtime} · v${preview.release}`
            : "Complete the deployment and select at least one signal."}
        </strong>
        {preview && (
          <p>
            {preview.kinds.length} selected · {preview.samplePercent}% of
            errors, timing, {limited ? "" : "profiles "}and logs. Selected jobs,
            uptime checks and deployments always report, even at 0%.
          </p>
        )}
        <p>
          {limited
            ? (runtime === "go" ? "Go" : "PHP") +
              " supports optional trace IDs on errors, timing and logs. Profiles are unavailable."
            : "Trace IDs are optional except for transaction profiles (required), continuous profiles and deployments (excluded)."}
        </p>
        <p>
          Excludes messages, URLs, request bodies, headers, cookies and raw
          stack traces.
        </p>
      </div>
      <label>
        <input
          name="approved"
          type="checkbox"
          disabled={!preview}
          checked={approved}
          onChange={(event) => approve(event.target.checked)}
          required
        />
        I have permission for these fields and this deployment.
      </label>
      {!policy && (
        <button className="primary" disabled={!approved}>
          Generate policy
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {policy && (
        <label className="ah-policy">
          <span role="status">
            Local policy · Use with{" "}
            {runtime === "go"
              ? "gomonitor.New"
              : runtime === "php"
                ? "Monitor::fromPolicy"
                : preview?.runtime === "browser"
                  ? "browserMonitor"
                  : "openNodeMonitor"}
          </span>
          <textarea
            rows={5}
            readOnly
            value={policy}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </form>
  );
}
