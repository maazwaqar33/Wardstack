import { useId, useRef, useState } from "react";
import { Search } from "lucide-react";

export function DeliveryLookup({
  incident,
  lookup,
  busy = false,
}: {
  incident: string;
  lookup: (id: string) => void;
  busy?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const hint = useId();
  const [draft, edit] = useState(incident ? "INC-" + incident : "");
  const [invalid, setInvalid] = useState(false);

  function clear() {
    edit("");
    setInvalid(false);
    if (incident) lookup("");
    input.current?.focus();
  }

  return (
    <form
      role="search"
      aria-label="Find incident deliveries"
      className="delivery-lookup"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        // Keep the full decimal ID even when it exceeds JS integer precision.
        const id = draft.trim().replace(/^INC-/i, "");
        if (
          !/^[1-9][0-9]{0,19}$/.test(id) ||
          BigInt(id) > 18446744073709551615n
        ) {
          setInvalid(true);
          input.current?.focus();
          return;
        }
        edit("INC-" + id);
        setInvalid(false);
        lookup(id);
      }}
    >
      <div className="delivery-search">
        <Search size={16} aria-hidden="true" />
        <input
          ref={input}
          aria-label="Active incident ID, with or without INC-"
          aria-invalid={invalid}
          aria-describedby={invalid ? hint : undefined}
          placeholder="Incident ID"
          value={draft}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          onChange={(event) => {
            edit(event.target.value);
            setInvalid(false);
          }}
        />
        {(incident || draft) && (
          <button type="button" onClick={clear} disabled={busy}>
            Clear
          </button>
        )}
        <button type="submit" disabled={busy}>
          Find
        </button>
      </div>
      {invalid && (
        <small id={hint} role="alert">
          Enter an incident ID such as 2047 or INC-2047.
        </small>
      )}
    </form>
  );
}
