import { behavior } from "./behaviorContext";
import type { sampleTimeline } from "./caseEvidence";
export function BehaviorSummary({
  data,
}: {
  data: ReturnType<typeof sampleTimeline>;
}) {
  const report = behavior(data);
  if (!report) return null;
  const { current, regular, planned, reference, state, interpretation } =
    report;
  return (
    <section className="case-behavior" aria-label="Activity comparison">
      <strong>
        {reference.metric} · {current ?? "Unknown"} in five minutes
      </strong>
      <p>{interpretation}</p>
      <dl>
        {[regular, planned].map((item, i) => (
          <div key={i}>
            <dt>
              {i ? "Planned work" : "Routine activity"} · {item.n}/7
            </dt>
            <dd>
              {item.median === null ? "No baseline" : "Median " + item.median}
              {item.ratio !== null
                ? " · " + item.ratio.toFixed(1) + "×"
                : item.delta !== null
                  ? " · " + item.label
                  : ""}
            </dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>Review basis · {state}</summary>
        <p>
          {reference.register} {reference.reference} · Reviewer{" "}
          {reference.reviewer}
        </p>
        <small>
          Reviewed {new Date(reference.reviewed).toISOString()} · Expires{" "}
          {new Date(reference.expires).toISOString()}
        </small>
        <p>{reference.note}</p>
        <small>
          At least five complete, comparable five-minute samples are required in
          each set. Context is evaluated at the end of this timeline. A
          difference alone does not establish a threat.
        </small>
      </details>
    </section>
  );
}
