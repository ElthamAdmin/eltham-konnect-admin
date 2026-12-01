import { useEffect, useRef, useState } from "react";
import api from "../api";

export default function ConfirmForwarderPickup({
  manifest,
  path,
  packageMap,
  onClose,
}) {
  const dialog = useRef(null);
  const requestPending = useRef(false);
  const [details, setDetails] = useState(null);
  const [selected, setSelected] = useState([]);
  const [extras, setExtras] = useState([]);
  const [scan, setScan] = useState("");
  const [date, setDate] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Jamaica",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    const modal = dialog.current;
    const controller = new AbortController();
    modal.showModal();

    api.get(path, { signal: controller.signal })
      .then(({ data }) => setDetails(data.data))
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setError(
            failure.response?.data?.message || "Could not load pickup details."
          );
        }
      });

    return () => {
      controller.abort();
      modal.close();
    };
  }, [path]);

  const toggleExpected = (tracking) => {
    setSelected((current) =>
      current.includes(tracking)
        ? current.filter((value) => value !== tracking)
        : [...current, tracking]
    );
  };

  const addScan = () => {
    const tracking = scan.trim();

    if (!/^[A-Za-z0-9_-]{1,100}$/.test(tracking)) {
      setError("Enter a valid tracking number.");
      return;
    }

    if ((manifest.packages || []).includes(tracking)) {
      if (!details.remaining.includes(tracking)) {
        setError("That tracking number has already been collected.");
        return;
      }

      setSelected((current) => [...new Set([...current, tracking])]);
    } else {
      setExtras((current) => [...new Set([...current, tracking])]);
    }

    setError("");
    setScan("");
  };

  const canSave = Boolean(date && (selected.length || extras.length) && !scan.trim());

  const confirm = async () => {
    if (requestPending.current || !canSave) return;

    requestPending.current = true;
    setSaving(true);
    setError("");

    try {
      const { data } = await api.post(path, {
        pickupDate: date,
        expectedCollected: selected,
        extras,
      });
      setSaved(data.data);
    } catch (failure) {
      setError(
        failure.response?.data?.message ||
          "Could not confirm pickup. Reopen the manifest to check whether it was saved."
      );
    } finally {
      requestPending.current = false;
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-pickup-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!requestPending.current) onClose();
      }}
      style={{
        width: "min(90vw, 720px)",
        maxHeight: "85vh",
        border: "1px solid #dbe3ef",
        borderRadius: 12,
        padding: 20,
      }}
    >
      <h2 id="confirm-pickup-title">Confirm Forwarder Pickup</h2>
      <p>Manifest {manifest.manifestNumber}</p>

      {error && <p role="alert">{error}</p>}
      {!details && !error && <p role="status">Loading pickup details…</p>}

      {saved ? (
        <p role="status">
          Saved {saved.collectedTrackingNumbers.length} collected packages on{" "}
          {saved.pickupDate}.{" "}
          {details.remaining.length - selected.length} expected packages are
          still uncollected.
        </p>
      ) : details && (
        <fieldset disabled={saving}>
          <legend>Packages physically collected</legend>

          {details.legacyPickupDate && (
            <p>
              A whole-manifest pickup date ({details.legacyPickupDate}) was
              previously recorded. Confirm only packages you can verify.
            </p>
          )}

          {details.pickups.length > 0 && (
            <details>
              <summary>Previous confirmed pickups</summary>
              <ul>
                {details.pickups.map((pickup) => (
                  <li key={pickup._id}>
                    {pickup.pickupDate} · {pickup.collectedTrackingNumbers.length} collected
                    {" · "}{pickup.extraTrackingNumbers.length} unexpected
                  </li>
                ))}
              </ul>
            </details>
          )}

          <label>
            Pickup date{" "}
            <input
              type="date"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>

          <p>
            <label>
              Scan or type a tracking number{" "}
              <input
                value={scan}
                onChange={(event) => setScan(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addScan();
                  }
                }}
              />
            </label>{" "}
            <button type="button" onClick={addScan} disabled={!scan.trim()}>
              Add scan
            </button>
          </p>

          <h3>Expected packages still uncollected</h3>
          {details.remaining.length === 0 && (
            <p>There are no expected packages left to confirm.</p>
          )}

          {details.remaining.map((tracking) => (
            <label key={tracking} style={{ display: "block", marginBottom: 5 }}>
              <input
                type="checkbox"
                checked={selected.includes(tracking)}
                onChange={() => toggleExpected(tracking)}
              />
              {" "}{tracking}
              {packageMap[tracking]?.customerName &&
                ` · ${packageMap[tracking].customerName}`}
            </label>
          ))}

          {extras.length > 0 && (
            <>
              <h3>Unexpected packages</h3>
              <ul>
                {extras.map((tracking) => (
                  <li key={tracking}>
                    {tracking} · {packageMap[tracking]?.customerName || "Customer unconfirmed"}{" "}
                    <button
                      type="button"
                      onClick={() =>
                        setExtras((current) => current.filter((item) => item !== tracking))
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p aria-live="polite">
            {selected.length} expected collected · {extras.length} unexpected ·{" "}
            {details.remaining.length - selected.length} still uncollected
          </p>

          <button type="button" onClick={confirm} disabled={saving || !canSave}>
            {saving ? "Saving…" : "Save Confirmed Pickup"}
          </button>
        </fieldset>
      )}

      <button
        type="button"
        disabled={saving}
        onClick={onClose}
        style={{ marginTop: 12 }}
      >
        {saved ? "Done" : "Close"}
      </button>
    </dialog>
  );
}