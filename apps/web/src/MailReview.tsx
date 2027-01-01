import { useRef, useState } from "react";
import { Mail } from "lucide-react";
import {
  checks,
  mailSummary,
  reasons,
  type MailScope,
  type MailItem,
  type MailReport,
} from "../../../packages/observability/mail";
import { Modal } from "./Primitives";

const categories = {
  impersonation: "Impersonation",
  unexpected: "Unexpected request",
  suspicious: "Other concern",
};
const warnings = {
  impersonation: "Possible impersonation",
  attachment: "Attachment warning",
  link: "Link warning",
  none: "No warning supplied",
};

function example(scope: MailScope, to: number): MailItem[] {
  if (scope.environment !== "production") return [];
  return [
    {
      ...scope,
      reference: 71,
      at: to - 600000,
      spf: "fail",
      dkim: "unknown",
      dmarc: "fail",
      outcome: "held",
      warning: "impersonation",
    },
    {
      ...scope,
      reference: 72,
      at: to - 1800000,
      spf: "pass",
      dkim: "pass",
      dmarc: "pass",
      outcome: "delivered",
      warning: "none",
    },
    {
      ...scope,
      reference: 73,
      at: to - 3600000,
      spf: "unknown",
      dkim: "fail",
      dmarc: "unknown",
      outcome: "held",
      warning: "link",
    },
    {
      ...scope,
      reference: 74,
      at: to - 7200000,
      spf: "fail",
      dkim: "fail",
      dmarc: "fail",
      outcome: "rejected",
      warning: "attachment",
    },
  ];
}

export function MailReview({
  environment,
  from,
  to,
}: Pick<MailScope, "environment"> & { from: number; to: number }) {
  const scope: MailScope = { project: 1, environment, source: 31 };
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  const [filter, setFilter] = useState("All");
  const [reports, save] = useState<MailReport[]>([]);
  const [notice, announce] = useState("");
  const data = mailSummary(scope, example(scope, to), reports, from, to);
  const visible = data.rows.filter(
    (row) =>
      filter === "All" ||
      (filter === "Reported" ? row.report : row.outcome === "held"),
  );
  function update(reference: number, reason?: MailReport["reason"]) {
    save((previous) => {
      const rest = previous.filter((row) => row.reference !== reference);
      return reason ? [...rest, { ...scope, reference, reason }] : rest;
    });
    announce(
      "Item #" +
        reference +
        (reason ? " reported in this sample." : " report removed."),
    );
  }
  return (
    <>
      <button
        className="ah-setup"
        disabled={!data.rows.length}
        aria-haspopup="dialog"
        ref={trigger}
        onClick={() => show(true)}
      >
        <Mail size={15} /> Mail review · {data.held} held
      </button>
      {open && (
        <Modal
          title="Mail review"
          close={() => {
            show(false);
            announce("");
            requestAnimationFrame(() => trigger.current?.focus());
          }}
        >
          <div className="ah-project">
            <p>
              Sample gateway #{scope.source} · {environment} · All releases.
              Reports stay in memory. No messages are read or sent.
            </p>
            <table className="ws-mail">
              <caption>
                Authentication results · {data.rows.length} items
              </caption>
              <thead>
                <tr>
                  <th scope="col">Check</th>
                  <th scope="col">Pass</th>
                  <th scope="col">Fail</th>
                  <th scope="col">Unknown</th>
                </tr>
              </thead>
              <tbody>
                {data.counts.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.key.toUpperCase()}</th>
                    <td>{row.pass}</td>
                    <td>{row.fail}</td>
                    <td>{row.unknown}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div
              className="ah-tabs"
              role="group"
              aria-label="Filter gateway items"
            >
              {["All", "Held", "Reported"].map((label) => (
                <button
                  key={label}
                  aria-pressed={filter === label}
                  onClick={() => {
                    setFilter(label);
                    announce("");
                  }}
                >
                  {label} ·{" "}
                  {label === "All"
                    ? data.rows.length
                    : label === "Held"
                      ? data.held
                      : data.reported}
                </button>
              ))}
            </div>
            <span role="status" className="ah-notice">
              {notice}
            </span>
            {!visible.length && <p>No items in this view.</p>}
            {visible.map((row) => (
              <article key={row.reference} className="ah-package">
                <b>
                  #{row.reference} · {row.outcome} · {warnings[row.warning]}
                </b>
                <p>
                  {checks
                    .map((key) => key.toUpperCase() + " " + row[key])
                    .join(" · ")}
                </p>
                {row.report ? (
                  <div className="ws-report">
                    <span>Your report · {categories[row.report]}</span>
                    <button
                      className="ah-setup"
                      onClick={() => update(row.reference)}
                    >
                      Withdraw report
                    </button>
                  </div>
                ) : (
                  <form
                    className="ws-report"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const choice = new FormData(event.currentTarget).get(
                        "reason",
                      );
                      const reason = reasons.find((key) => key === choice);
                      if (reason) update(row.reference, reason);
                    }}
                  >
                    <select
                      name="reason"
                      required
                      aria-label={"Report reason for item " + row.reference}
                      defaultValue=""
                    >
                      <option disabled value="">
                        Report reason
                      </option>
                      {reasons.map((key) => (
                        <option value={key} key={key}>
                          {categories[key]}
                        </option>
                      ))}
                    </select>
                    <button
                      className="ah-setup"
                      aria-label={"Report item " + row.reference}
                    >
                      Report
                    </button>
                  </form>
                )}
              </article>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
