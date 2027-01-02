import { useEffect, useRef, useState } from "react";
import {
  replayPolicy,
  type ReplayPolicy,
  type ReplayStep,
} from "../../../packages/observability/diagnostics";

const kinds = [
  "view",
  "select",
  "submit",
  "request",
  "warning",
  "fault",
] as const;
function readPolicy(form: HTMLFormElement) {
  const fields = new FormData(form);
  const actions: [ReplayStep["action"], number][] = [];
  for (const kind of kinds) {
    const input = String(fields.get(kind)).trim();
    if (!input) continue;
    for (const item of input.split(",")) {
      const code = item.trim();
      if (!/^[1-9]\d{0,4}$/.test(code)) return;
      actions.push([kind, Number(code)]);
    }
  }
  try {
    const seconds = Number(fields.get("seconds"));
    if (!Number.isInteger(seconds)) return;
    return replayPolicy({
      actions,
      lifetimeMs: seconds * 1000,
      maxSteps: Number(fields.get("steps")),
    });
  } catch {
    return;
  }
}

export function ReplayPolicyForm() {
  const [preview, setPreview] = useState<ReplayPolicy>();
  const [approved, approve] = useState(false);
  const [output, show] = useState("");
  const result = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (output) result.current?.focus();
  }, [output]);
  function update(form: HTMLFormElement) {
    show("");
    approve(false);
    setPreview(readPolicy(form));
  }
  return (
    <form
      className="ah-project"
      autoComplete="off"
      onChange={(e) => {
        if (
          e.target instanceof HTMLInputElement &&
          e.target.name !== "approved"
        )
          update(e.currentTarget);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const policy = readPolicy(e.currentTarget);
        if (
          !approved ||
          !policy ||
          JSON.stringify(policy) !== JSON.stringify(preview)
        )
          return update(e.currentTarget);
        show(JSON.stringify(policy));
      }}
    >
      <p>Browser only · Coded actions in memory. Recording stays off.</p>
      <div className="ah-project-fields">
        <label>
          Lifetime (seconds)
          <input
            type="number"
            required
            name="seconds"
            min={1}
            max={300}
            defaultValue={60}
          />
        </label>
        <label>
          Step limit
          <input
            type="number"
            required
            name="steps"
            min={1}
            max={256}
            defaultValue={32}
          />
        </label>
      </div>
      <p id="action-code-help">
        Enter comma-separated codes from 1 to 65535. Leave an action blank to
        exclude it.
      </p>
      <div className="ah-project-fields">
        {kinds.map((kind) => (
          <label key={kind}>
            {kind.charAt(0).toUpperCase() + kind.slice(1)} codes
            <input
              name={kind}
              placeholder="e.g. 1, 2"
              maxLength={896}
              aria-describedby="action-code-help"
            />
          </label>
        ))}
      </div>
      <div className="ah-preview" role="status">
        {preview ? (
          <>
            <strong>
              {preview.actions.length} allowed pairs · {preview.maxSteps} steps
              · {preview.lifetimeMs / 1000} s
            </strong>
            <span>Requires separate consent and reviewer access checks.</span>
          </>
        ) : (
          "Allow 1–128 unique action and code pairs. Use 1–300 seconds and 1–256 steps."
        )}
      </div>
      <label>
        <input
          name="approved"
          type="checkbox"
          required
          disabled={!preview}
          checked={approved}
          onChange={(e) => {
            approve(e.target.checked);
            show("");
          }}
        />
        I have approval for these codes and limits.
      </label>
      {output ? (
        <label className="ah-policy">
          <span role="status">Local policy · Use with interactionHistory</span>
          <textarea
            ref={result}
            readOnly
            value={output}
            rows={5}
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
