import { useState, type FormEvent } from "react";
import { Settings2 } from "lucide-react";
import {
  captureKinds,
  capturePolicy,
  type CapturePolicy,
} from "../../../packages/observability";
import { Modal } from "./Primitives";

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

export function ProjectSetup() {
  const [open, show] = useState(false);
  return (
    <>
      <button className="ah-setup" type="button" onClick={() => show(true)}>
        <Settings2 size={15} /> Project setup
      </button>
      {open && (
        <Modal title="Project setup" close={() => show(false)}>
          <PolicyForm />
        </Modal>
      )}
    </>
  );
}

function PolicyForm() {
  const [runtime, setRuntime] = useState<CapturePolicy["runtime"]>("node");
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
            type="number"
            min="1"
            max="65535"
            placeholder="1"
          />
        </label>
        <label>
          Environment
          <select name="environment">
            <option value="development">Development</option>
            <option value="staging">Staging</option>
            <option value="production">Production</option>
          </select>
        </label>
        <label>
          Runtime
          <select name="runtime">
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
