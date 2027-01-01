import { useRef, useState } from "react";
import {
  compareInventory,
  type Deployment,
  type Inventory,
} from "../../../packages/observability/inventory";
import { Modal } from "./Primitives";
import { ReviewedRecords } from "./ReviewedRecords";

function sampleInventory(scope: Deployment, asOf: number) {
  if (
    scope.project !== 1 ||
    scope.environment !== "production" ||
    scope.service !== 1 ||
    !["2.7.3", "2.8.0"].includes(scope.release)
  )
    return compareInventory(scope, [], asOf);
  const current = scope.release === "2.8.0";
  const declared: Inventory = {
    ...scope,
    source: "declared",
    at: asOf - (current ? 120 : 1800) * 60000,
    items: [
      {
        ecosystem: "npm",
        name: "store-cart",
        version: current ? "2.3.0" : "2.2.0",
        relationship: "direct",
      },
      {
        ecosystem: "npm",
        name: "store-money",
        version: "1.4.1",
        relationship: "indirect",
      },
      {
        ecosystem: "npm",
        name: "store-layout",
        version: "4.0.0",
        relationship: "direct",
      },
      {
        ecosystem: "npm",
        name: "store-tokens",
        version: null,
        relationship: "indirect",
      },
    ],
  };
  const sources = [declared];
  if (current)
    sources.push({
      ...scope,
      source: "deployed",
      at: asOf - 60 * 60000,
      items: [
        {
          ecosystem: "npm",
          name: "store-cart",
          version: "2.3.0",
          relationship: "direct",
        },
        {
          ecosystem: "npm",
          name: "store-money",
          version: "1.4.0",
          relationship: "indirect",
        },
        {
          ecosystem: "npm",
          name: "store-tokens",
          version: "1.1.2",
          relationship: "indirect",
        },
        {
          ecosystem: "npm",
          name: "store-cache",
          version: "3.1.0",
          relationship: "unknown",
        },
      ],
    });
  return compareInventory(scope, sources, asOf);
}

function Versions({ items }: { items: Inventory["items"] }) {
  if (!items.length) return <span>No evidence</span>;
  return (
    <>
      {items.map(({ version, relationship }) => (
        <span key={version + "/" + relationship}>
          {version ?? "Unknown version"} ·{" "}
          {relationship === "unknown" ? "relationship unknown" : relationship}
        </span>
      ))}
    </>
  );
}

export function ReleaseInventory({
  scope,
  asOf,
}: {
  scope: Deployment;
  asOf: number;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  const [filter, setFilter] = useState("all");
  const [query, search] = useState("");
  if (!open)
    return (
      <button
        className="ah-setup"
        ref={button}
        aria-haspopup="dialog"
        onClick={() => show(true)}
      >
        Dependencies · v{scope.release}
      </button>
    );
  const { dates, items } = sampleInventory(scope, asOf);
  const visible = items.filter(
    (row) =>
      row.key.toLowerCase().includes(query.trim().toLowerCase()) &&
      (filter === "all" ||
        (filter === "review"
          ? row.status !== "Same versions"
          : [...row.declared, ...row.deployed].some(
              (e) => e.relationship === filter,
            ))),
  );
  return (
    <Modal
      title={"Dependencies · v" + scope.release}
      close={() => {
        show(false);
        search("");
        setFilter("all");
        requestAnimationFrame(() => button.current?.focus());
      }}
    >
      <div className="ah-project">
        <strong>Storefront · Store API · {scope.environment}</strong>
        <div className="ah-preview">
          <p>
            Declared ·{" "}
            {dates.declared
              ? new Date(dates.declared).toLocaleString()
              : "No snapshot"}
          </p>
          <p>
            Deployed ·{" "}
            {dates.deployed
              ? new Date(dates.deployed).toLocaleString()
              : "No snapshot"}
          </p>
        </div>
        <ReviewedRecords key={scope.release} scope={scope} asOf={asOf} />
        <div className="ah-project-fields">
          <label>
            Find package
            <input
              type="search"
              maxLength={128}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <label>
            Show
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All packages</option>
              <option value="review">Differences and gaps</option>
              <option value="direct">Direct</option>
              <option value="indirect">Indirect</option>
              <option value="unknown">Unknown relationship</option>
            </select>
          </label>
        </div>
        <p role="status">
          {visible.length} of {items.length} packages · Sample release snapshots
        </p>
        {visible.map((row) => (
          <article className="ah-package" key={row.key}>
            <b>{row.name}</b>
            <p>
              {row.ecosystem} · {row.status}
            </p>
            <div>
              <div>
                <strong>Declared</strong>
                <Versions items={row.declared} />
              </div>
              <div>
                <strong>Deployed</strong>
                <Versions items={row.deployed} />
              </div>
            </div>
          </article>
        ))}
        {!visible.length && (
          <button
            className="ah-setup"
            onClick={() => {
              search("");
              setFilter("all");
            }}
          >
            Clear filters
          </button>
        )}
      </div>
    </Modal>
  );
}
