import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  Activity,
  Check,
  ChevronRight,
  Copy,
  Cpu,
  ClipboardCheck,
  Eye,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  LogOut,
  RefreshCw,
  Server,
  ShieldOff,
  Users,
  Settings2,
} from "lucide-react";
import "./access.css";
import {
  ScopeReview,
  verifyScope,
  InstallationForm,
  ReadingChoices,
  SetupProgress,
  forgetDraft,
  type Installation,
  type Review,
} from "./Onboarding";
import { approvedReadings } from "./readingPermissions";
import { RetentionPreview } from "./RetentionPreview";
import { DeliveryReport } from "./Delivery";
import { DeliveryHome } from "./DeliveryHome";
import { EventTimeline } from "./EventTimeline";
import { AccessReviews } from "./AccessReviews";
import { OwnerResponses } from "./OwnerResponses";
import {
  useIncidentFilterSession,
  type OwnerScope,
} from "./useIncidentFilterSession";
import { SourceInventory } from "./SourceInventory";
import { OperatorDirectory } from "./OperatorDirectory";
import { AssignedCases } from "./AssignedCases";

type Mode =
  | "loading"
  | "error"
  | "setup"
  | "installation"
  | "login"
  | "activate"
  | "operators"
  | "recover"
  | "manage"
  | "inventory"
  | "responses"
  | "events"
  | "reviews"
  | "delivery"
  | "replace"
  | "enroll"
  | "rotate"
  | "revoke";
type Options = {
  kind: "get" | "create";
  proof: string;
  review?: Review;
  options: {
    publicKey: PublicKeyCredentialCreationOptionsJSON &
      PublicKeyCredentialRequestOptionsJSON;
  };
};
type State = OwnerScope & {
  installation?: Installation | null;
  assignments?: boolean;
  role?: "viewer" | "reviewer";
  setup?: boolean;
};
const actions = [
  [
    "responses",
    Eye,
    "Incident review",
    "Inspect evidence, decide cases and preview responses.",
  ],
  [
    "events",
    Activity,
    "Event timeline",
    "Browse recorded activity and trace evidence by ID.",
  ],
  [
    "reviews",
    ClipboardCheck,
    "Access reviews",
    "Review accounts, database activity and agent access.",
  ],
  [
    "inventory",
    Cpu,
    "Inventory history",
    "Check CPU, memory and queue disk space.",
  ],
  [
    "operators",
    Users,
    "Operators and devices",
    "Manage inventory access, assigned summaries and devices.",
  ],
  [
    "enroll",
    Server,
    "Enroll an agent",
    "Authorize a certificate for a new source.",
  ],
  [
    "rotate",
    RefreshCw,
    "Rotate a certificate",
    "Switch keys for an existing source.",
  ],
  [
    "revoke",
    ShieldOff,
    "Revoke access",
    "Stop a source and cancel its pending grant.",
  ],
  ["replace", KeyRound, "Replace a passkey", "Retire a lost or outdated key."],
  [
    "installation",
    Settings2,
    "Installation settings",
    "Review organization, location, profile and networks.",
  ],
] as const;
const titles: Record<Mode, string> = {
  loading: "Checking access",
  error: "Couldn’t reach Wardstack",
  login: "Welcome back",
  operators: "Operators and devices",
  activate: "Register this device",
  setup: "Set up the owner",
  installation: "Installation settings",
  recover: "Reset your password",
  manage: "Manage access",
  inventory: "Inventory history",
  responses: "Incident review",
  events: "Event timeline",
  reviews: "Access reviews",
  delivery: "Notification delivery",
  replace: "Replace a passkey",
  enroll: "Enroll an agent",
  rotate: "Rotate a certificate",
  revoke: "Revoke access",
};
const hints: Partial<Record<Mode, string>> = {
  login: "Use your password, then verify a passkey.",
  activate:
    "Use your private invitation on the device you’ll sign in from. A built-in passkey that stays on this device is required.",
  setup:
    "Enter the private setup code and create the installation owner account.",
  recover: "Verify both registered passkeys to set a new password.",
  replace:
    "Choose the key to retire. Verify the other one, then register a replacement.",
  enroll:
    "Run enroll -fingerprint on the agent and compare the result before approving.",
  rotate:
    "The current certificate stays in effect until the new agent redeems its grant.",
  revoke:
    "Confirm the source ID. This stops future heartbeats and cancels any unused grant.",
  error: "Open the private HTTPS address for your owner console.",
};
async function post(path: string, body: unknown, proof = "", review = false) {
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Wardstack": "1",
      "X-Ceremony": proof,
      ...(review ? { "X-Wardstack-Review": "1" } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok)
    throw new Error(
      res.status === 429
        ? "Wait one minute and try again."
        : res.status === 409
          ? "This record changed or already exists. Refresh the list before trying again."
          : res.status === 403
            ? "Verification failed. Check the details and start again."
            : "The service is unavailable. Try again shortly.",
    );
  return res.json();
}
async function approveAccounts(source: string, version: string, days: number) {
  const step: Options = await post("/begin", {
    action: "accounts.schedule",
    source,
    version,
    days,
  });
  if (step.kind !== "get") throw Error("Start approval again.");
  const credential = await navigator.credentials.get({
    publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(
      step.options.publicKey,
    ),
  });
  if (!credential) throw Error("No passkey selected.");
  await post("/finish", credential, step.proof);
}
function App() {
  const [mode, setMode] = useState<Mode>("loading");
  const [scope, setScope] = useState<State>({});
  const incidentFilters = useIncidentFilterSession();
  const [installation, setInstallation] = useState<Installation>();
  const [grantDraft, setGrantDraft] = useState<Review>();
  const [editing, setEditing] = useState(true);
  const [summary, setSummary] = useState("");
  const [step, setStep] = useState<Options | null>(null);
  const [second, setSecond] = useState(false);
  const [token, setToken] = useState("");
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const deliveryButton = useRef<HTMLButtonElement>(null);
  const lastMode = useRef<Mode>("loading");
  const [deliveryFailuresOnly, setDeliveryFailuresOnly] = useState(false);
  const auth =
    mode === "login" ||
    mode === "setup" ||
    mode === "recover" ||
    mode === "activate";
  const needsReview =
    mode === "setup" ||
    mode === "installation" ||
    mode === "enroll" ||
    mode === "rotate";
  function change(next: Mode) {
    setMode(next);
    setEditing(true);
    setInstallation(undefined);
    setGrantDraft(undefined);
    setSummary("");
    setStep(null);
    setSecond(false);
    setError("");
    setMessage("");
    setToken("");
    setCopied(false);
  }
  async function refresh(note = "", directory = false) {
    const started = Date.now();
    try {
      const res = await fetch("/state", { cache: "no-store" });
      if (
        !res.ok ||
        !res.headers.get("Content-Type")?.includes("application/json")
      )
        throw Error();
      const data: State = await res.json();
      if (!data.setup) forgetDraft();
      incidentFilters.sync(data, started);
      setScope(data);
      change(
        data.setup
          ? "setup"
          : !data.active
            ? "login"
            : data.operator
              ? "inventory"
              : directory
                ? "operators"
                : "manage",
      );
      setMessage(note);
    } catch {
      incidentFilters.clear();
      change("error");
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    if (!scope.operator || mode !== "inventory") return;
    const controller = new AbortController();
    let checking = false;
    async function checkAccess() {
      if (checking || document.hidden) return;
      checking = true;
      try {
        const res = await fetch("/state", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const current: State = await res.json();
        if (controller.signal.aborted) return;
        if (
          !current.active ||
          current.operator !== scope.operator ||
          current.role !== scope.role ||
          current.assignments !== scope.assignments ||
          current.workspace !== scope.workspace ||
          current.location !== scope.location
        ) {
          change("loading");
          await refresh("Access changed. Check your sign-in.");
        }
      } catch {
        if (!controller.signal.aborted) {
          setScope({});
          change("error");
        }
      } finally {
        checking = false;
      }
    }
    const timer = window.setInterval(checkAccess, 30000);
    document.addEventListener("visibilitychange", checkAccess);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkAccess);
    };
  }, [scope, mode]);
  useEffect(() => {
    if (
      mode === "manage" &&
      lastMode.current === "delivery" &&
      deliveryButton.current
    )
      deliveryButton.current.focus();
    else heading.current?.focus();
    lastMode.current = mode;
  }, [mode, step, token, editing]);
  useEffect(() => {
    if (token) {
      const t = setTimeout(() => {
        void refresh("Code display expired.", mode === "operators");
      }, 300000);
      return () => clearTimeout(t);
    }
  }, [token, mode]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setStep(null);
      setSecond(false);
      if (scope.active && !token && mode !== "installation") {
        await refresh("", mode === "operators");
      }
      setError(
        e instanceof DOMException
          ? "Passkey verification stopped. Start again when ready."
          : e instanceof Error
            ? e.message
            : "Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function start(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(
      e.currentTarget,
      (e.nativeEvent as SubmitEvent).submitter,
    );
    const readings =
      mode === "enroll" || mode === "rotate"
        ? form
            .getAll("reading")
            .reduce<number>((mask, v) => mask | Number(v), 0)
        : undefined;
    form.delete("reading");
    const data = Object.fromEntries(form);
    if (data.confirm !== undefined && data.password !== data.confirm) {
      setError("The passwords don’t match.");
      return;
    }
    delete data.confirm;
    begin(data, mode === "setup" ? installation : undefined, readings);
  }
  function begin(
    data: Record<string, FormDataEntryValue>,
    profile?: Installation,
    readings?: number,
  ) {
    void run(async () => {
      if (
        !window.isSecureContext ||
        !window.PublicKeyCredential?.parseCreationOptionsFromJSON ||
        !window.PublicKeyCredential?.parseRequestOptionsFromJSON ||
        !PublicKeyCredential.prototype.toJSON
      )
        throw Error(
          "Open this page over HTTPS in a browser with passkey support.",
        );
      const next = await post(
        "/begin",
        {
          ...data,
          installation: profile,
          readings,
          slot: Number(data.slot || 0),
          action: mode === "operators" ? data.action : mode,
        },
        "",
        needsReview,
      );
      if (needsReview)
        verifyScope(
          next.review,
          scope,
          data.source,
          data.certificate,
          profile,
          readings,
        );
      setSummary(
        mode === "operators"
          ? (data.action === "operator.invite"
              ? "Invite " + String(data.name).toLowerCase() + " · " + data.role
              : data.action === "operator.cases.allow"
                ? "Allow " +
                  data.name +
                  " to read assigned incident summaries. Ends their session."
                : data.action === "operator.cases.remove"
                  ? "Remove assigned summaries for " +
                    data.name +
                    " and end their session. Existing assignments will become inactive."
                  : "Revoke " + data.name + " and cancel device access") +
              " · Workspace " +
              scope.workspace +
              " · Location " +
              scope.location
          : mode === "activate"
            ? String(data.name).toLowerCase() +
              " · " +
              data.device +
              " · " +
              next.enrollment.role +
              " · Workspace " +
              next.enrollment.workspace +
              " · Location " +
              next.enrollment.location
            : data.source
              ? titles[mode] +
                " · Source " +
                data.source +
                (data.certificate ? " · " + data.certificate : "")
              : mode === "replace"
                ? Number(data.slot) === 1
                  ? "Retire primary passkey"
                  : "Retire recovery passkey"
                : "",
      );
      setStep(next);
    });
  }
  async function verify() {
    if (!step) return;
    const credential =
      step.kind === "create"
        ? await navigator.credentials.create({
            publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(
              step.options.publicKey,
            ),
          })
        : await navigator.credentials.get({
            publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(
              step.options.publicKey,
            ),
          });
    if (!credential) throw Error("No passkey selected.");
    const next = await post(
      "/finish",
      credential,
      step.proof,
      Boolean(step.review),
    );
    if (next.kind) {
      setSecond(true);
      setStep(next);
      return;
    }
    if (next.token) {
      if (step.review?.source) {
        const flags = approvedReadings(step.review.readings ?? 0)
          .map((r) => r.flag)
          .join(" ");
        setSummary(
          "Source " +
            step.review.source +
            " · agent -watch" +
            (flags ? " " + flags : ""),
        );
      }
      setStep(null);
      setToken(next.token);
      return;
    }
    if (mode === "operators") {
      await refresh(
        "Operator access updated. Review the directory below.",
        true,
      );
      return;
    }
    await refresh(
      mode === "installation"
        ? "Installation settings saved."
        : mode === "activate"
          ? "Device registered. Sign in with your password and this device."
          : mode === "setup"
            ? "Owner created. Remove the setup file and unset WARDSTACK_BOOTSTRAP_FILE. Sign in to continue."
            : mode === "recover"
              ? "Password reset. Sign in again."
              : mode === "replace"
                ? "Passkey replaced. Sign in again."
                : mode === "revoke"
                  ? "Source access and pending grants revoked."
                  : "",
    );
  }
  const creating = step?.kind === "create";
  const review = needsReview && !second ? step?.review : undefined;
  return (
    <main className={mode === "events" ? "timeline-owner" : undefined}>
      <div className="wordmark">
        <img src="/mark.svg" width={32} alt="" />
        Wardstack
      </div>
      <section aria-busy={busy}>
        <div className="eyebrow">
          <LockKeyhole size={14} />{" "}
          {scope.operator
            ? "Operator access"
            : scope.active
              ? "Owner access"
              : "Management access"}
          {scope.active && (
            <button
              disabled={busy}
              className="exit"
              onClick={() =>
                run(async () => {
                  incidentFilters.clear();
                  await post("/logout", {});
                  await refresh();
                })
              }
            >
              <LogOut size={15} /> Sign out
            </button>
          )}
        </div>
        <h1 ref={heading} tabIndex={-1}>
          {token
            ? mode === "operators"
              ? "Operator invitation"
              : "Enrollment grant"
            : review
              ? mode === "setup" || mode === "installation"
                ? "Review installation"
                : mode === "rotate"
                  ? "Review rotation"
                  : "Review enrollment"
              : step
                ? creating
                  ? second && mode === "setup"
                    ? "Add a recovery passkey"
                    : "Register a passkey"
                  : second
                    ? "Verify your other passkey"
                    : "Verify your passkey"
                : mode === "setup" && editing
                  ? "Name your installation"
                  : titles[mode]}
        </h1>
        {mode === "setup" && (
          <SetupProgress current={second ? 4 : step ? 3 : editing ? 1 : 2} />
        )}
        {message && (
          <p role="status" className="success">
            {message}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {mode === "loading" ? (
          <div
            className="skeleton"
            role="status"
            aria-label="Loading access settings"
          />
        ) : token ? (
          <>
            <p>
              {mode === "operators"
                ? "Send this code privately to the named operator. On the sign-in page, choose Accept invitation. The code works once and expires in five minutes."
                : "Transfer this code privately to the agent. It works once and expires in five minutes."}
            </p>
            <p>{summary}</p>
            <code>{token}</code>
            <button
              className="primary"
              onClick={() =>
                run(async () => {
                  await navigator.clipboard.writeText(token);
                  setCopied(true);
                })
              }
            >
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy code"}
            </button>
          </>
        ) : step ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) void run(verify);
            }}
          >
            {review ? (
              <ScopeReview
                review={review}
                busy={busy}
                first={mode === "setup"}
              />
            ) : (
              <>
                <p>
                  {creating
                    ? second && mode === "setup"
                      ? "Use a different authenticator for recovery and store it separately."
                      : mode === "activate"
                        ? "Check your role and location. Use this device’s built-in authenticator. Synced passkeys are not supported for operators."
                        : "Follow the prompt on your device."
                    : mode === "replace"
                      ? "Use the passkey you’re keeping."
                      : "Use your device PIN or biometric verification."}
                </p>
                {summary && <code>{summary}</code>}
              </>
            )}
            <button className="primary" disabled={busy}>
              <Fingerprint />
              {busy
                ? "Waiting for device…"
                : creating
                  ? "Create passkey"
                  : "Verify passkey"}
            </button>
          </form>
        ) : mode === "installation" || (mode === "setup" && editing) ? (
          <InstallationForm
            initial={installation ?? scope.installation}
            first={mode === "setup"}
            busy={busy}
            submit={(value) => {
              setInstallation(value);
              if (mode === "setup") setEditing(false);
              else begin({}, value);
            }}
          />
        ) : mode === "operators" ? (
          <>
            <p>
              Workspace {scope.workspace} · Location {scope.location}
            </p>
            <OperatorDirectory
              start={start}
              busy={busy}
              expired={() => void refresh("Sign in to manage operators.")}
            />
          </>
        ) : mode === "responses" ||
          mode === "events" ||
          mode === "inventory" ||
          mode === "delivery" ||
          mode === "reviews" ? (
          <>
            {scope.operator && (
              <div className="operator-identity">
                {scope.operator} · Inventory {scope.role}
              </div>
            )}
            <p>
              Workspace {scope.workspace} · Location {scope.location}
            </p>
            {mode === "inventory" && scope.operator && scope.assignments && (
              <AssignedCases
                operator={scope.operator}
                expired={() =>
                  void refresh("Access changed. Check your sign-in.")
                }
              />
            )}
            {mode === "responses" ? (
              <OwnerResponses
                shortcuts={incidentFilters.shortcuts}
                expired={() => {
                  incidentFilters.clear();
                  void refresh("Sign in to review incidents.");
                }}
              />
            ) : mode === "events" ? (
              <EventTimeline
                expired={() => void refresh("Sign in to view events.")}
              />
            ) : mode === "reviews" ? (
              <AccessReviews
                approveAccounts={approveAccounts}
                scope={{
                  workspace: scope.workspace ?? "",
                  location: scope.location ?? "",
                }}
                expired={() => void refresh("Sign in to review access.")}
              />
            ) : mode === "delivery" ? (
              <DeliveryReport
                Review={OwnerResponses}
                initialFailuresOnly={deliveryFailuresOnly}
                expired={() => void refresh("Sign in to view delivery status.")}
              />
            ) : (
              <SourceInventory
                owner={!scope.operator}
                scope={{
                  workspace: scope.workspace ?? "",
                  location: scope.location ?? "",
                }}
                readOnly={scope.role === "viewer"}
                expired={() => void refresh("Sign in to view inventory.")}
              />
            )}
          </>
        ) : mode === "manage" ? (
          <>
            <div className="installation-summary">
              {scope.installation ? (
                <>
                  <strong>{scope.installation.organization}</strong>
                  <small>
                    {scope.installation.workspace} #{scope.workspace} ·{" "}
                    {scope.installation.location} #{scope.location}
                  </small>
                </>
              ) : (
                <>
                  <small>
                    Workspace {scope.workspace} · Location {scope.location}
                  </small>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => change("installation")}
                  >
                    Complete installation settings <ArrowRight />
                  </button>
                </>
              )}
            </div>
            {scope.active && !scope.operator && (
              <DeliveryHome
                key={scope.workspace + "/" + scope.location}
                buttonRef={deliveryButton}
                busy={busy}
                open={(withFailures) => {
                  setDeliveryFailuresOnly(withFailures);
                  change("delivery");
                }}
                expired={() => void refresh("Sign in to view delivery status.")}
              />
            )}
            <RetentionPreview
              expired={() => void refresh("Sign in to review retention.")}
            />
            {actions
              .filter(([id]) => id !== "installation" || scope.installation)
              .map(([id, Icon, label, desc]) => (
                <button
                  disabled={busy}
                  key={id}
                  className="option"
                  onClick={() => change(id)}
                >
                  <Icon />
                  <span>
                    {label}
                    <small>{desc}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
          </>
        ) : (
          <>
            <p>{hints[mode]}</p>
            {mode === "error" ? (
              <button className="primary" onClick={() => refresh()}>
                Try again
              </button>
            ) : (
              <form key={mode} onSubmit={start}>
                {(mode === "setup" || mode === "activate") && (
                  <label>
                    {mode === "activate" ? "Invitation code" : "Setup code"}
                    <input
                      name="bootstrap"
                      type="password"
                      required
                      autoComplete="off"
                      placeholder={
                        mode === "activate"
                          ? "Paste your invitation code"
                          : "Paste the private setup code"
                      }
                    />
                  </label>
                )}
                {auth ? (
                  <>
                    <label>
                      {mode === "login"
                        ? "Account name"
                        : mode === "activate"
                          ? "Operator name"
                          : "Owner name"}
                      <input
                        name="name"
                        autoComplete="username"
                        required
                        minLength={3}
                        maxLength={64}
                        pattern="[A-Za-z0-9][A-Za-z0-9._\-]*"
                        placeholder="e.g. alex.chen"
                      />
                    </label>
                    {mode === "activate" && (
                      <label>
                        Device name
                        <input
                          name="device"
                          autoComplete="off"
                          required
                          minLength={3}
                          maxLength={64}
                          pattern="[A-Za-z0-9][A-Za-z0-9._\-]*"
                          placeholder="e.g. work-laptop"
                        />
                      </label>
                    )}
                    <label>
                      {mode === "login" ? "Password" : "New password"}
                      <input
                        name="password"
                        type="password"
                        autoComplete={
                          mode === "login" ? "current-password" : "new-password"
                        }
                        required
                        minLength={15}
                        maxLength={512}
                        placeholder={
                          mode === "login"
                            ? "Enter your password"
                            : "At least 15 characters"
                        }
                      />
                    </label>
                    {mode !== "login" && (
                      <label>
                        Confirm password
                        <input
                          type="password"
                          autoComplete="new-password"
                          required
                          name="confirm"
                          placeholder="Repeat your password"
                        />
                      </label>
                    )}
                  </>
                ) : mode === "replace" ? (
                  <label>
                    Passkey to retire
                    <select name="slot">
                      <option value="1">Primary passkey</option>
                      <option value="2">Recovery passkey</option>
                    </select>
                  </label>
                ) : (
                  <>
                    <label>
                      Source ID
                      <input
                        name="source"
                        defaultValue={grantDraft?.source}
                        required
                        inputMode="numeric"
                        pattern="[1-9][0-9]{0,19}"
                        placeholder="Positive numeric ID"
                      />
                    </label>
                    {mode !== "revoke" && (
                      <label>
                        Certificate fingerprint
                        <input
                          name="certificate"
                          defaultValue={grantDraft?.certificate}
                          placeholder="64 hexadecimal characters"
                          required
                          autoComplete="off"
                          pattern="[A-Fa-f0-9]{64}"
                        />
                      </label>
                    )}
                    {(mode === "enroll" || mode === "rotate") && (
                      <ReadingChoices initial={grantDraft?.readings} />
                    )}
                  </>
                )}
                <button className="primary" disabled={busy}>
                  {busy
                    ? "Checking…"
                    : mode === "revoke"
                      ? "Continue to revocation"
                      : "Continue"}
                  <ArrowRight />
                </button>
              </form>
            )}
          </>
        )}
        {mode === "login" && !step && (
          <>
            <button
              className="back"
              onClick={() => change("activate")}
              disabled={busy}
            >
              Accept invitation
            </button>
            <button
              className="back"
              onClick={() => change("recover")}
              disabled={busy}
            >
              Recover owner password
            </button>
          </>
        )}
        {mode === "setup" && !editing && !second && (
          <button
            className="back"
            disabled={busy}
            onClick={() => {
              setStep(null);
              setEditing(true);
              setError("");
            }}
          >
            Edit organization
          </button>
        )}
        {review && mode !== "setup" && (
          <button
            className="back"
            disabled={busy}
            onClick={() => {
              if (review.source) setGrantDraft(review);
              setStep(null);
              setError("");
            }}
          >
            {review.source
              ? "Edit source and permissions"
              : "Edit installation"}
          </button>
        )}
        {!scope.operator &&
          !review &&
          !(mode === "setup" && !second) &&
          (token ||
            step ||
            !["login", "setup", "loading", "error", "manage"].includes(
              mode,
            )) && (
            <button
              className="back"
              disabled={busy}
              onClick={() =>
                refresh("", mode === "operators" && Boolean(step || token))
              }
            >
              {token
                ? "Done"
                : mode === "operators" && step
                  ? "Cancel"
                  : mode === "operators" ||
                      mode === "installation" ||
                      mode === "enroll" ||
                      mode === "rotate" ||
                      mode === "responses" ||
                      mode === "events" ||
                      mode === "inventory" ||
                      mode === "delivery" ||
                      mode === "reviews"
                    ? "Back to access"
                    : "Start over"}
            </button>
          )}
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
