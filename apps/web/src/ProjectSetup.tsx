import { useState, type FormEvent } from "react";
import { Settings2 } from "lucide-react";
import {
  captureKinds,
  capturePolicy,
  type CapturePolicy,
} from "../../../packages/observability";
import { Modal } from "./Primitives";

const fields = {
  error: "Errors · Numeric frames",
  span: "Timing · Duration and trace IDs",
  profile: "Profiles · Numeric stacks",
  log: "Logs · Level and code",
  job: "Jobs · Result and duration",
  uptime: "Uptime · Result and duration",
  deploy: "Deployments · Release marker",
};

export function ProjectSetup() {
  const [open, show] = useState(false);
  const [policy, setPolicy] = useState("");
  const [error, fail] = useState("");
  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      if (!data.has("approved")) throw Error();
      const config = capturePolicy({
        project: Number(data.get("project")),
        service: Number(data.get("service")),
        runtime: data.get("runtime") as CapturePolicy["runtime"],
        environment: data.get("environment") as CapturePolicy["environment"],
        release: String(data.get("release")),
        samplePercent: Number(data.get("sample")),
        approved: true,
        kinds: data.getAll("kind") as CapturePolicy["kinds"],
      });
      setPolicy(JSON.stringify(config));
      fail("");
    } catch {
      fail("Choose at least one signal and check the deployment details.");
    }
  }
  return (
    <>
      <button className="ah-setup" type="button" onClick={() => show(true)}>
        <Settings2 size={15} /> Project setup
      </button>
      {open && (
        <Modal
          title="Project setup"
          close={() => {
            show(false);
            setPolicy("");
            fail("");
          }}
        >
          <form
            className="ah-project"
            onSubmit={generate}
            onChange={() => {
              if (policy) setPolicy("");
              if (error) fail("");
            }}
          >
            <p>
              Create a local adapter policy. Nothing is saved or connected here.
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
              <legend>Allow collection of</legend>
              {captureKinds.map((kind) => (
                <label key={kind}>
                  <input type="checkbox" name="kind" value={kind} />{" "}
                  {fields[kind]}
                </label>
              ))}
            </fieldset>
            <p>
              Selected jobs, uptime checks and deployment markers always report.
              Sampling applies to the other signals.
            </p>
            <label>
              <input name="approved" type="checkbox" required />I have
              permission for these fields and this deployment.
            </label>
            {!policy && <button className="primary">Generate policy</button>}
            {error && <p role="alert">{error}</p>}
            {policy && (
              <label className="ah-policy">
                <span role="status">
                  Local policy · Use with projectMonitor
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
        </Modal>
      )}
    </>
  );
}
