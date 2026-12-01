import { useEffect, useMemo, useRef, useState } from "react";
import api from "../api";

const API_BASE = "/api";

function Manifests() {
  const [manifests, setManifests] = useState([]);
  const [packages, setPackages] = useState([]);
  const [rateMap, setRateMap] = useState({});
  const [origin, setOrigin] = useState("Florida");
  const [searchTerm, setSearchTerm] = useState("");
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [expanded, setExpanded] = useState({});
    const actionInFlight = useRef(false);
  const [busy, setBusy] = useState(false);

  const isMobile = window.innerWidth <= 768;

  const ROYAL_BLUE = "#0B3D91";
  const GOLD = "#D4AF37";
  const WHITE = "#ffffff";
  const BORDER = "#dbe3ef";
  const MUTED = "#64748b";

  const fetchManifests = async () => {
    const res = await api.get(`${API_BASE}/manifests`);
    setManifests(res.data.data || []);
  };

  const fetchPackages = async () => {
    const res = await api.get(`${API_BASE}/packages`);
    setPackages(res.data.data || []);
  };

  const fetchRates = async () => {
    const res = await api.get(`${API_BASE}/shipping-rates`);
    const mapped = {};
    (res.data.data || []).forEach((rate) => {
      mapped[Number(rate.weight)] = Number(rate.price);
    });
    setRateMap(mapped);
  };

  useEffect(() => {
    fetchManifests();
    fetchPackages();
    fetchRates();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, pageSize]);

  const packageMap = useMemo(() => {
    const mapped = {};
    packages.forEach((pkg) => {
      mapped[pkg.trackingNumber] = pkg;
    });
    return mapped;
  }, [packages]);

    const [pickupReviewDate, setPickupReviewDate] = useState("");
  const [pickupReview, setPickupReview] = useState(null);
  const [pickupReviewLoading, setPickupReviewLoading] = useState(false);
  const [pickupReviewError, setPickupReviewError] = useState("");

  const runPickupReview = async () => {
    if (!pickupReviewDate || pickupReviewLoading) return;

    setPickupReviewLoading(true);
    setPickupReviewError("");
    setPickupReview(null);

    try {
      const response = await api.get("/api/freight-invoices");
      const freightInvoices = response.data.data || [];

      const pickups = manifests
        .filter((manifest) => manifest.forwarderPickupDate === pickupReviewDate)
        .map((manifest) => ({
          manifestNumber: manifest.manifestNumber,
          forwarderReference: manifest.manifestCode || manifest.externalManifestId,
          packages: [...new Set(manifest.packages || [])].map((tracking) => {
            const pkg = packageMap[tracking];

            return {
              tracking,
              customerName:
                pkg?.customerName ||
                pkg?.customer?.name ||
                "Customer name unavailable",
            };
          }),
          invoices: freightInvoices.filter(
            (invoice) =>
              invoice.manifestNumber?.trim() === manifest.manifestNumber
          ),
        }));

      setPickupReview({ date: pickupReviewDate, pickups });
    } catch (error) {
      setPickupReviewError(
        error.response?.data?.message || "Could not load freight invoices."
      );
    } finally {
      setPickupReviewLoading(false);
    }
  };

  const getCharge = (weight) => {
    const billedWeight = Math.ceil(Number(weight || 0));
    return rateMap[billedWeight] || 0;
  };

  const getManifestStats = (manifest) => {
    const manifestPackages = (manifest.packages || [])
      .map((tracking) => packageMap[tracking])
      .filter(Boolean);

    const totalWeight = manifestPackages.reduce(
      (sum, pkg) => sum + Number(pkg.weight || 0),
      0
    );

    const estimatedRevenue = manifestPackages.reduce(
      (sum, pkg) => sum + getCharge(pkg.weight),
      0
    );

    return { totalWeight, estimatedRevenue };
  };

  const filteredManifests = useMemo(() => {
    return manifests.filter((manifest) =>
      `${manifest.manifestNumber} ${manifest.origin} ${manifest.status} ${(manifest.packages || []).join(" ")}`
        .toLowerCase()
        .includes(searchTerm.toLowerCase())
    );
  }, [manifests, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredManifests.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const paginatedManifests = filteredManifests.slice(startIndex, endIndex);

    const runManifestAction = async (request) => {
    if (actionInFlight.current) return;

    actionInFlight.current = true;
    setBusy(true);

    try {
      const response = await request();

      if (!response.data?.success) {
        throw new Error("Could not confirm the manifest action.");
      }

      let refreshFailed = false;

      try {
        await Promise.all([
          fetchManifests(),
          fetchPackages(),
        ]);
      } catch {
        refreshFailed = true;
      }

      alert(
        (response.data.message || "Manifest action completed.") +
          (refreshFailed
            ? "\nThe action succeeded, but the display could not refresh. Reload this page before another action."
            : "")
      );

      return true;
    } catch (error) {
      alert(
        error.response?.data?.message ||
          "Could not confirm the action. Refresh manifests and packages before retrying."
      );

      return false;
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  };

  const manifestPath = (manifestNumber) =>
    `${API_BASE}/manifests/${encodeURIComponent(manifestNumber)}`;

  const createManifest = async () => {
    if (actionInFlight.current) return;

    const created = await runManifestAction(() =>
      api.post(`${API_BASE}/manifests`, { origin })
    );

    if (created) setOrigin("Florida");
  };

  const editManifest = async (manifest) => {
    if (actionInFlight.current) return;

    const newOrigin = window.prompt(
      "Enter new manifest origin",
      manifest.origin
    );

    if (newOrigin === null) return;

    if (!newOrigin.trim()) {
      alert("Enter a manifest origin.");
      return;
    }

    await runManifestAction(() =>
      api.put(manifestPath(manifest.manifestNumber), {
        origin: newOrigin.trim(),
      })
    );
  };

  const deleteManifest = async (manifestNumber) => {
    if (actionInFlight.current) return;

    if (
      !window.confirm(
        "Delete this undeparted manifest? " +
          "Its Manifest Assigned packages will return to At Warehouse. " +
          "The action will be rejected if packages have progressed."
      )
    ) {
      return;
    }

    await runManifestAction(() =>
      api.delete(manifestPath(manifestNumber))
    );
  };

  const openAddPackage = async (manifestNumber) => {
    if (actionInFlight.current) return;

    const tracking = window.prompt(
      "Enter the tracking number of a package currently At Warehouse."
    );

    if (!tracking?.trim()) return;

    await runManifestAction(() =>
      api.post(`${manifestPath(manifestNumber)}/add-package`, {
        trackingNumber: tracking.trim(),
      })
    );
  };

  const removePackage = async (manifestNumber) => {
    if (actionInFlight.current) return;

    const tracking = window.prompt(
      "Enter the tracking number to remove from this manifest."
    );

    if (!tracking?.trim()) return;

    await runManifestAction(() =>
      api.post(`${manifestPath(manifestNumber)}/remove-package`, {
        trackingNumber: tracking.trim(),
      })
    );
  };

  const departManifest = async (manifestNumber) => {
    if (actionInFlight.current) return;

    if (
      !window.confirm(
        `Confirm manifest ${manifestNumber} has departed? ` +
          "Its assigned packages will become In Transit. " +
          "Manifest membership cannot be edited after departure."
      )
    ) {
      return;
    }

    await runManifestAction(() =>
      api.put(`${manifestPath(manifestNumber)}/depart`)
    );
  };

  const arriveManifest = async (manifestNumber) => {
    if (actionInFlight.current) return;

    if (
      !window.confirm(
        `Confirm manifest ${manifestNumber} has arrived in Jamaica? ` +
          "This records arrival only. It does not confirm customs clearance."
      )
    ) {
      return;
    }

    await runManifestAction(() =>
      api.put(`${manifestPath(manifestNumber)}/arrive`)
    );
  };

    const recordForwarderPickup = async (manifest) => {
    if (actionInFlight.current) return;

    const value = window.prompt(
      `Enter the actual forwarder pickup date for ${manifest.manifestNumber} (YYYY-MM-DD). ` +
        "Confirm that all packages on this manifest were collected together.",
      manifest.forwarderPickupDate || ""
    );

    if (value === null || !value.trim()) return;

    await runManifestAction(() =>
      api.put(`${manifestPath(manifest.manifestNumber)}/forwarder-pickup`, {
        pickupDate: value.trim(),
      })
    );
  };

  const formatDate = (value) => {
    if (!value) return "";
    return new Date(value).toLocaleDateString();
  };

  const money = (value) => `JMD ${Number(value || 0).toLocaleString()}`;

  const getStatusColor = (status) => {
    if (status === "Created") return ROYAL_BLUE;
    if (status === "In Transit") return "#f59e0b";
    if (status === "Arrived Jamaica") return "#16a34a";
    return "#64748b";
  };

    const actionButton = (label, onClick, bg, disabled = false) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      style={{
        backgroundColor: disabled || busy ? "#cbd5e1" : bg,
        color: disabled || busy ? "#475569" : WHITE,
        border: "none",
        padding: "8px 10px",
        borderRadius: "8px",
        cursor: disabled || busy ? "not-allowed" : "pointer",
        fontWeight: "bold",
        width: "100%",
        minHeight: 44,
      }}
    >
      {label}
    </button>
  );

  const packageChips = (manifest) => {
    const list = manifest.packages || [];
    const isExpanded = expanded[manifest.manifestNumber];
    const visible = isExpanded ? list : list.slice(0, 5);

    return (
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
        {visible.length > 0 ? (
          visible.map((tracking) => (
            <span
              key={tracking}
              style={{
                backgroundColor: "#eef4ff",
                color: ROYAL_BLUE,
                padding: "5px 8px",
                borderRadius: "999px",
                fontSize: "12px",
                fontWeight: "bold",
              }}
            >
              {tracking}
            </span>
          ))
        ) : (
          <span style={{ color: MUTED }}>No packages</span>
        )}

        {list.length > 5 && (
          <button
            onClick={() =>
              setExpanded((prev) => ({
                ...prev,
                [manifest.manifestNumber]: !prev[manifest.manifestNumber],
              }))
            }
            style={{
              border: `1px solid ${ROYAL_BLUE}`,
              backgroundColor: WHITE,
              color: ROYAL_BLUE,
              borderRadius: "999px",
              padding: "5px 8px",
              cursor: "pointer",
              fontWeight: "bold",
              fontSize: "12px",
            }}
          >
            {isExpanded ? "Show Less" : `+${list.length - 5} More`}
          </button>
        )}
      </div>
    );
  };

  const paginationControls = (
    <div
      style={{
        backgroundColor: WHITE,
        border: `1px solid ${BORDER}`,
        borderRadius: "12px",
        padding: "12px",
        marginBottom: "14px",
        display: "flex",
        justifyContent: "space-between",
        gap: "10px",
        flexWrap: "wrap",
        alignItems: "center",
      }}
    >
      <strong>
        Showing {filteredManifests.length === 0 ? 0 : startIndex + 1} to{" "}
        {Math.min(endIndex, filteredManifests.length)} of {filteredManifests.length}
      </strong>

      <select
        value={pageSize}
        onChange={(e) => setPageSize(Number(e.target.value))}
        style={{ padding: "8px", borderRadius: "8px", border: `1px solid ${BORDER}` }}
      >
        <option value={5}>5 per page</option>
        <option value={10}>10 per page</option>
        <option value={25}>25 per page</option>
        <option value={50}>50 per page</option>
      </select>

      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
        <button
          onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
          disabled={safeCurrentPage === 1}
          style={smallButton(safeCurrentPage !== 1, ROYAL_BLUE)}
        >
          Previous
        </button>

        <strong>
          {safeCurrentPage} / {totalPages}
        </strong>

        <button
          onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
          disabled={safeCurrentPage === totalPages}
          style={smallButton(safeCurrentPage !== totalPages, ROYAL_BLUE)}
        >
          Next
        </button>
      </div>
    </div>
  );

  const downloadManifest = async (manifest) => {
  const trackingNumbers = manifest.packages || [];
  const forwarderReference =
    manifest.manifestCode || manifest.externalManifestId || "";

  const rows = [
    [
      "EKOS Manifest Number",
      "Forwarder Manifest or Shipment Number",
      "AWB",
      "Flight Date",
      "EKOS Record Date",
      "Package Count",
      "Tracking Number",
      "Customer Name",
    ],
  ];

  const manifestDetails = [
    manifest.manifestNumber,
    forwarderReference,
    manifest.awbNumber,
    manifest.flightDate ? formatDate(manifest.flightDate) : "",
    manifest.createdAt ? formatDate(manifest.createdAt) : "",
      ];

  for (const tracking of trackingNumbers) {
    const pkg = packageMap[tracking];
    const customerName =
      pkg?.customerName?.trim() ||
      pkg?.customer?.name?.trim() ||
      "Customer name unavailable";

        rows.push([...manifestDetails, 1, tracking, customerName]);
  }

    rows.push(["", "", "", "", "Total Packages", trackingNumbers.length, "", ""]);

    try {
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Manifest");

    for (const row of rows) {
      sheet.addRow(row.map((value, index) =>
        index === 5 ? Number(value) || value : String(value ?? "")
      ));
    }

    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];

    const columnWidths = [44, 38, 20, 18, 20, 16, 46, 30];
    columnWidths.forEach((width, index) => {
      sheet.getColumn(index + 1).width = width;
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const file = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    const reference = forwarderReference || manifest.manifestNumber || "export";

    link.href = url;
    link.download = `manifest-${String(reference).replace(/[^a-zA-Z0-9_-]/g, "-")}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    console.error("Could not download manifest:", error);
    window.alert("Could not download the manifest. Please try again.");
  }
};

const renderActions = (manifest) => {
    const isCreated = manifest.status === "Created";
    const isInTransit = manifest.status === "In Transit";

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
        {actionButton("Download Manifest", () => downloadManifest(manifest), ROYAL_BLUE, false)}
{actionButton("Edit", () => editManifest(manifest), "#334155", !isCreated)}
        {actionButton("Add Package", () => openAddPackage(manifest.manifestNumber), ROYAL_BLUE, !isCreated)}
        {actionButton(
          "Remove Package",
          () => removePackage(manifest.manifestNumber),
          "#7c3aed",
          !isCreated || (manifest.packages || []).length === 0
        )}
        {actionButton("Depart", () => departManifest(manifest.manifestNumber), "#f59e0b", !isCreated)}
        {actionButton("Arrive Jamaica", () => arriveManifest(manifest.manifestNumber), "#16a34a", !isInTransit)}
{["Arrived Jamaica", "Completed"].includes(manifest.status) &&
  actionButton(
    manifest.forwarderPickupDate
      ? `Edit Pickup Date (${manifest.forwarderPickupDate})`
      : "Record Forwarder Pickup",
    () => recordForwarderPickup(manifest),
    ROYAL_BLUE,
    !(manifest.packages || []).length
  )}
        {actionButton("Delete", () => deleteManifest(manifest.manifestNumber), "#dc2626", !isCreated)}
      </div>
    );
  };

  return (
    <div>
      <div style={{ marginBottom: "18px" }}>
        <h1 style={{ margin: 0, color: "#0f172a" }}>Manifests</h1>
        <p style={{ color: MUTED, marginTop: "6px" }}>
                    Assign warehouse packages, confirm departure, and record arrival.
          Arrival does not automatically clear packages through customs.
        </p>
      </div>

      <div style={cardStyle(BORDER, WHITE)}>
        <h2 style={{ marginTop: 0, color: ROYAL_BLUE }}>Create Manifest</h2>

        <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
          <select
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            style={{ padding: "10px", borderRadius: "8px", border: `1px solid ${BORDER}`, minWidth: "220px" }}
          >
            <option value="Florida">Florida</option>
            <option value="Miami Warehouse">Miami Warehouse</option>
            <option value="Fort Lauderdale">Fort Lauderdale</option>
          </select>

          <button
            onClick={createManifest}
                        disabled={busy}
            style={{
              backgroundColor: ROYAL_BLUE,
              color: WHITE,
              border: "none",
              padding: "10px 16px",
              borderRadius: "8px",
              cursor: "pointer",
              fontWeight: "bold",
            }}
          >
                        {busy ? "Processing…" : "Create Manifest"}
          </button>
        </div>
      </div>

            <section style={{ ...cardStyle(BORDER, WHITE), marginTop: "18px" }}>
        <h2 style={{ marginTop: 0, color: ROYAL_BLUE }}>Daily Pickup Review</h2>

        <label>
          Pickup date{" "}
          <input
            type="date"
            value={pickupReviewDate}
            disabled={pickupReviewLoading}
            onChange={(event) => {
              setPickupReviewDate(event.target.value);
              setPickupReview(null);
              setPickupReviewError("");
            }}
          />
        </label>{" "}
        <button
          type="button"
          onClick={runPickupReview}
          disabled={!pickupReviewDate || pickupReviewLoading}
        >
          {pickupReviewLoading ? "Loading…" : "Run Review"}
        </button>

        {pickupReviewError && <p role="alert">{pickupReviewError}</p>}

        {pickupReview && (
          <div>
            <p>
              {pickupReview.date} · {pickupReview.pickups.length} pickup record(s)
              {" · "}
              {pickupReview.pickups.reduce(
                (count, pickup) => count + pickup.packages.length,
                0
              )} package(s)
            </p>

            {pickupReview.pickups.length === 0 && (
              <p>No forwarder pickups recorded for this date.</p>
            )}

            {pickupReview.pickups.map((pickup) => (
              <details key={pickup.manifestNumber} style={{ marginBottom: "10px" }}>
                <summary style={{ cursor: "pointer" }}>
                  {pickup.manifestNumber}
                  {pickup.forwarderReference && ` · Forwarder ${pickup.forwarderReference}`}
                  {" · "}{pickup.packages.length} package(s)
                  {" · "}
                  {pickup.invoices.length
                    ? money(pickup.invoices.reduce(
                        (total, invoice) => total + Number(invoice.baseCurrencyAmount),
                        0
                      ))
                    : "Awaiting linked freight invoice"}
                </summary>

                {pickup.invoices.length > 0 && (
                  <ul>
                    {pickup.invoices.map((invoice) => (
                      <li key={invoice._id}>
                        {invoice.vendorName} · {invoice.supplierInvoiceNumber}
                        {" · "}{money(invoice.baseCurrencyAmount)}
                      </li>
                    ))}
                  </ul>
                )}

                <table>
                  <thead>
                    <tr>
                      <th scope="col">Tracking Number</th>
                      <th scope="col">Customer Name</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pickup.packages.map((pkg) => (
                      <tr key={pkg.tracking}>
                        <td>{pkg.tracking}</td>
                        <td>{pkg.customerName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            ))}
          </div>
        )}
      </section>

      <div style={{ ...cardStyle(BORDER, WHITE), marginTop: "18px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
          <h2 style={{ margin: 0, color: ROYAL_BLUE }}>All Manifests</h2>

          <input
            placeholder="Search manifest, origin, status, or package tracking"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              padding: "10px",
              borderRadius: "8px",
              border: `1px solid ${BORDER}`,
              minWidth: isMobile ? "100%" : "320px",
            }}
          />
        </div>

        <div style={{ marginTop: "14px" }}>{paginationControls}</div>

        {isMobile ? (
          <div style={{ display: "grid", gap: "14px" }}>
            {paginatedManifests.map((manifest) => {
              const stats = getManifestStats(manifest);

              return (
                <div key={manifest._id || manifest.manifestNumber} style={cardStyle(BORDER, WHITE)}>
                  <h3 style={{ marginTop: 0, color: ROYAL_BLUE }}>{manifest.manifestNumber}</h3>
                  <p><strong>Origin:</strong> {manifest.origin}</p>
                  <p><strong>Date:</strong> {formatDate(manifest.createdAt)}</p>
                  <p><strong>Packages:</strong> {manifest.packageCount || 0}</p>
                  <p><strong>Total Weight:</strong> {stats.totalWeight.toFixed(1)} lb</p>
                  <p><strong>Estimated Revenue:</strong> {money(stats.estimatedRevenue)}</p>

                  <span
                    style={{
                      backgroundColor: getStatusColor(manifest.status),
                      color: WHITE,
                      padding: "6px 12px",
                      borderRadius: "999px",
                      fontWeight: "bold",
                      fontSize: "12px",
                    }}
                  >
                    {manifest.status}
                  </span>

                  <div style={{ marginTop: "14px" }}>{packageChips(manifest)}</div>
                  <div style={{ marginTop: "14px" }}>{renderActions(manifest)}</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
  style={{
    overflowX: "auto",
    overflowY: "auto",
    maxHeight: "70vh",
    border: `1px solid ${BORDER}`,
    borderRadius: "12px",
  }}
>
            <table style={{ width: "100%", minWidth: "1250px", borderCollapse: "collapse", fontSize: "14px" }}>
              <thead
  style={{
    backgroundColor: "#eef4ff",
    position: "sticky",
    top: 0,
    zIndex: 5,
  }}
>
                <tr>
                  <th style={thStyle}>Manifest Number</th>
                  <th style={thStyle}>Origin</th>
                  <th style={thStyle}>Package Count</th>
                  <th style={thStyle}>Total Weight</th>
                  <th style={thStyle}>Est. Revenue</th>
                  <th style={thStyle}>Packages</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>Date</th>
                  <th
  style={{
    ...thStyle,
    position: "sticky",
    right: 0,
    backgroundColor: "#eef4ff",
    zIndex: 6,
    minWidth: "160px",
  }}
>
  Actions
</th>
                </tr>
              </thead>

              <tbody>
                {paginatedManifests.length > 0 ? (
                  paginatedManifests.map((manifest) => {
                    const stats = getManifestStats(manifest);

                    return (
                      <tr key={manifest._id || manifest.manifestNumber}>
                        <td style={tdStyle}>{manifest.manifestNumber}</td>
                        <td style={tdStyle}>{manifest.origin}</td>
                        <td style={tdStyle}>{manifest.packageCount ?? 0}</td>
                        <td style={tdStyle}>{stats.totalWeight.toFixed(1)} lb</td>
                        <td style={tdStyle}>{money(stats.estimatedRevenue)}</td>
                        <td style={{ ...tdStyle, maxWidth: "360px" }}>{packageChips(manifest)}</td>
                        <td style={tdStyle}>
                          <span
                            style={{
                              backgroundColor: getStatusColor(manifest.status),
                              color: WHITE,
                              padding: "6px 12px",
                              borderRadius: "999px",
                              fontWeight: "bold",
                              fontSize: "12px",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {manifest.status}
                          </span>
                        </td>
                        <td style={tdStyle}>{formatDate(manifest.createdAt)}</td>
                        <td
  style={{
    ...tdStyle,
    position: "sticky",
    right: 0,
    backgroundColor: WHITE,
    zIndex: 4,
    boxShadow: "-4px 0 8px rgba(15,23,42,0.08)",
    minWidth: "160px",
  }}
>
  {renderActions(manifest)}
</td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="9" style={{ ...tdStyle, textAlign: "center", color: MUTED }}>
                      No manifests found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ marginTop: "14px" }}>{paginationControls}</div>
      </div>
    </div>
  );
}

const thStyle = {
  padding: "12px",
  textAlign: "left",
  borderBottom: "1px solid #dbe3ef",
  color: "#334155",
};

const tdStyle = {
  padding: "12px",
  borderBottom: "1px solid #e5e7eb",
  verticalAlign: "top",
};

function cardStyle(border, white) {
  return {
    backgroundColor: white,
    border: `1px solid ${border}`,
    borderRadius: "14px",
    padding: "16px",
    boxShadow: "0 4px 14px rgba(15,23,42,0.04)",
  };
}

function smallButton(enabled, color) {
  return {
    backgroundColor: enabled ? color : "#cbd5e1",
    color: "white",
    border: "none",
    padding: "8px 12px",
    borderRadius: "8px",
    cursor: enabled ? "pointer" : "not-allowed",
    fontWeight: "bold",
  };
}

export default Manifests;