import { useState } from "react";
import api from "../api";

export default function OperationsReports() {
  const ROYAL_BLUE = "#0B3D91";
  const money = (value) =>
    `JMD ${Number(value || 0).toLocaleString("en-JM", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const [pickupReviewDate, setPickupReviewDate] = useState("");
    const [pickupReview, setPickupReview] = useState(null);
    const [pickupReviewLoading, setPickupReviewLoading] = useState(false);
    const [pickupReviewError, setPickupReviewError] = useState("");
  
      const [reviewMode, setReviewMode] = useState("daily");
  
    const reportDateFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Jamaica",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  
    const reportDate = (value) => {
      if (!value) return "";
      if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return value;
      }
  
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "";
  
      const parts = Object.fromEntries(
        reportDateFormatter.formatToParts(date).map(({ type, value }) => [type, value])
      );
      return `${parts.year}-${parts.month}-${parts.day}`;
    };
  
    const runPickupReview = async () => {
      if (!pickupReviewDate || pickupReviewLoading) return;
  
      setPickupReviewLoading(true);
      setPickupReviewError("");
      setPickupReview(null);
  
      try {
              const weekStart = new Date(`${pickupReviewDate}T00:00:00Z`);
        weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
  
        const weekEnd = new Date(weekStart);
        weekEnd.setUTCDate(weekEnd.getUTCDate() + 6);
  
        const start = reviewMode === "weekly"
          ? weekStart.toISOString().slice(0, 10)
          : pickupReviewDate;
        const end = reviewMode === "weekly"
          ? weekEnd.toISOString().slice(0, 10)
          : pickupReviewDate;
  
        const inPeriod = (date) => date >= start && date <= end;
  
              const response = await api.get("/api/operations-reports", {
        params: { start, end },
      });
            const { pickupRows, packages, freightInvoices, customerInvoices } = response.data.data;
      const packageMap = Object.fromEntries(
        packages.map((pkg) => [pkg.trackingNumber, pkg])
      );
        const paymentsByMethod = new Map();
        const customersWhoPaid = new Set();
  
        const totals = {
          invoicesSent: 0,
          billed: 0,
          received: 0,
          olderInvoicePayments: 0,
          paymentsWithoutSendDate: 0,
          outstanding: 0,
          balancesToVerify: 0,
        };
  
        for (const invoice of customerInvoices) {
          const sentDate = reportDate(invoice.firstSentAt);
          const sentInPeriod = inPeriod(sentDate);
          const payments = invoice.paymentHistory || [];
          const recordedPayments = payments.reduce(
            (total, payment) => total + Number(payment.amount || 0),
            0
          );
          let paidByCutoff = 0;
  
          for (const payment of payments) {
            const date = reportDate(payment.paymentDate);
            const amount = Number(payment.amount || 0);
  
            if (date && date <= end) paidByCutoff += amount;
            if (!inPeriod(date)) continue;
  
            if (sentInPeriod) {
              totals.received += amount;
              const method = payment.paymentMethod || "Method unrecorded";
              paymentsByMethod.set(method, (paymentsByMethod.get(method) || 0) + amount);
              if (amount > 0 && invoice.customerEkonId) {
                customersWhoPaid.add(invoice.customerEkonId);
              }
            } else if (!sentDate) {
              totals.paymentsWithoutSendDate += amount;
            } else if (sentDate < start) {
              totals.olderInvoicePayments += amount;
            }
          }
  
          if (!sentInPeriod) continue;
  
          totals.invoicesSent += 1;
          totals.billed += Number(invoice.sentInvoiceTotal || 0);
  
          const balanceNeedsReview =
            !Number.isFinite(invoice.sentInvoiceTotal) ||
            Math.round(invoice.sentInvoiceTotal * 100) !== Math.round(invoice.finalTotal * 100) ||
            !["Unpaid", "Partially Paid", "Paid"].includes(invoice.status) ||
            Math.round(recordedPayments * 100) !== Math.round(Number(invoice.amountPaid || 0) * 100) ||
            payments.some((payment) => !reportDate(payment.paymentDate)) ||
            Math.round((invoice.finalTotal - recordedPayments) * 100) !==
              Math.round(Number(invoice.balanceDue || 0) * 100);
  
          if (balanceNeedsReview) {
            totals.balancesToVerify += 1;
          } else {
            totals.outstanding += Math.max(0, invoice.sentInvoiceTotal - paidByCutoff);
          }
        }
  
              const packageDetails = (tracking) => ({
        tracking,
        customerName: packageMap[tracking]?.customerName || "Customer name unavailable",
      });

      const pickups = pickupRows.map((pickup) => {
        const extras = new Set(pickup.extraTrackingNumbers);
        const invoices = freightInvoices.filter(
          (invoice) => invoice.manifestNumber === pickup.manifestNumber
        );

        return {
          ...pickup,
          invoices,
          packages: pickup.collectedTrackingNumbers.map((tracking) => ({
            ...packageDetails(tracking),
            status: pickup.source === "Legacy estimate"
              ? "Estimated collection"
              : extras.has(tracking) ? "Unexpected and collected" : "Expected and collected",
          })),
          missingPackages: (pickup.missingTrackingNumbers || []).map(packageDetails),
        };
      });

  
              const linkedFreightInvoices = new Map();
        for (const pickup of pickups) {
                  if (pickup.freightNeedsAllocation) continue;

        for (const invoice of pickup.invoices) {
          linkedFreightInvoices.set(invoice._id, invoice);
        }
        }
  
        setPickupReview({
                  mode: reviewMode,
        start,
        end,
        date: start === end ? start : `${start} to ${end}`,
          pickups,
          packagesReceived: new Set(
            packages
              .filter((pkg) => pkg.trackingNumber && inPeriod(reportDate(pkg.dateReceived)))
              .map((pkg) => pkg.trackingNumber)
          ).size,
          freightCost: [...linkedFreightInvoices.values()].reduce(
            (total, invoice) => total + Number(invoice.baseCurrencyAmount),
            0
          ),
                  missingFreight: pickups.filter((pickup) => !pickup.invoices.length).length,
        freightToAllocate: pickups.filter(
          (pickup) => pickup.invoices.length && pickup.freightNeedsAllocation
        ).length,
        confirmedCollected: pickups
          .filter((pickup) => pickup.source === "Confirmed")
          .reduce((count, pickup) => count + pickup.packages.length, 0),
        legacyEstimated: pickups
          .filter((pickup) => pickup.source === "Legacy estimate")
          .reduce((count, pickup) => count + pickup.packages.length, 0),
          totals,
          customersWhoPaid: customersWhoPaid.size,
          paymentsByMethod: [...paymentsByMethod],
        });
      } catch (error) {
        setPickupReviewError(
                  error.response?.data?.message || "Could not load the review."
        );
      } finally {
        setPickupReviewLoading(false);
      }
    };

      const downloadReview = async () => {
    if (!pickupReview) return;

    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      const review = pickupReview;
      const { totals } = review;

      const addSheet = (name, headers, widths) => {
        const sheet = workbook.addWorksheet(name);
        sheet.addRow(headers).font = { bold: true };
        sheet.views = [{ state: "frozen", ySplit: 1 }];
        widths.forEach((width, index) => {
          sheet.getColumn(index + 1).width = width;
        });
        return sheet;
      };

      const summary = addSheet("Summary", ["Measure", "Value"], [59, 27]);
      summary.addRows([
        ["Review", review.mode === "weekly" ? "Weekly Review" : "Daily Pickup Review"],
        ["Start date (Jamaica)", review.start],
        ["End date (Jamaica)", review.end],
        ["Forwarder pickups", review.pickups.length],
        ["Packages confirmed collected from forwarder", review.confirmedCollected],
        ["Packages estimated collected on legacy manifests", review.legacyEstimated],
        ["Packages received by recorded receipt date", review.packagesReceived],
        ["Linked freight included in totals (JMD)", review.freightCost],
        ["Pickups awaiting linked freight invoice", review.missingFreight],
        ["Pickups with freight awaiting allocation", review.freightToAllocate],
        ["Customer invoices sent", totals.invoicesSent],
        ["Total billed (JMD)", totals.billed],
        ["Payments on invoices sent in this period (JMD)", totals.received],
        ["Customers who paid those invoices", review.customersWhoPaid],
        ["Outstanding at cutoff, verified portion (JMD)", totals.outstanding],
        ["Invoice balances needing review", totals.balancesToVerify],
        ["Payments on invoices sent before the period (JMD)", totals.olderInvoicePayments],
        ["Payments on invoices without a send date (JMD)", totals.paymentsWithoutSendDate],
        ...review.paymentsByMethod.map(([method, total]) => [`Payments by ${method} (JMD)`, total]),
      ]);

            const pickups = addSheet(
        "Pickups",
        ["Pickup Date", "EKOS Manifest", "Forwarder Reference", "Source", "Expected on Manifest", "Collected or Estimated", "Unexpected Collected", "Still Missing at Cutoff", "Included Freight (JMD)", "Freight Status"],
        [16, 44, 24, 22, 24, 24, 24, 24, 24, 34]
      );
      pickups.getColumn(9).numFmt = "#,##0.00";

      const packageSheet = addSheet(
        "Packages",
        ["Pickup Date", "EKOS Manifest", "Tracking Number", "Customer Name", "Pickup Status", "Count in Pickup"],
        [16, 44, 46, 32, 29, 18]
      );
      packageSheet.getColumn(3).numFmt = "@";

      const freight = addSheet(
        "Freight Invoices",
        ["Pickup Date", "EKOS Manifest", "Supplier", "Supplier Invoice Number", "Included Freight (JMD)", "Freight Status"],
        [16, 44, 30, 28, 24, 34]
      );
      freight.getColumn(5).numFmt = "#,##0.00";

      for (const pickup of review.pickups) {
        const freightStatus = !pickup.invoices.length
          ? "Awaiting linked freight invoice"
          : pickup.freightNeedsAllocation
            ? "Awaiting allocation"
            : "Included";
        const includeFreight = freightStatus === "Included";
        const confirmed = pickup.source === "Confirmed";

        pickups.addRow([
          pickup.pickupDate,
          pickup.manifestNumber,
          pickup.forwarderReference,
          pickup.source,
          pickup.expectedCount,
          pickup.packages.length,
          confirmed ? pickup.extraTrackingNumbers.length : null,
          confirmed ? pickup.missingPackages.length : null,
          includeFreight
            ? pickup.invoices.reduce((total, invoice) => total + Number(invoice.baseCurrencyAmount), 0)
            : null,
          freightStatus,
        ]);

        for (const pkg of pickup.packages) {
          packageSheet.addRow([
            pickup.pickupDate,
            pickup.manifestNumber,
            String(pkg.tracking),
            pkg.customerName,
            pkg.status,
            1,
          ]);
        }

        for (const pkg of pickup.missingPackages) {
          packageSheet.addRow([
            pickup.pickupDate,
            pickup.manifestNumber,
            String(pkg.tracking),
            pkg.customerName,
            "Still missing at cutoff",
            0,
          ]);
        }

        for (const invoice of pickup.invoices) {
          freight.addRow([
            pickup.pickupDate,
            pickup.manifestNumber,
            invoice.vendorName,
            String(invoice.supplierInvoiceNumber ?? ""),
            includeFreight ? Number(invoice.baseCurrencyAmount) : null,
            freightStatus,
          ]);
        }
      }


      const buffer = await workbook.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `operations-${review.mode}-${review.start}-${review.end}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error("Could not export operations review:", error);
      window.alert("Could not download the operations review.");
    }
  };

  return (
          <section style={{ background: "#ffffff", border: "1px solid #dbe3ef", borderRadius: 12, padding: 16 }}>
                <h2 style={{ marginTop: 0, color: ROYAL_BLUE }}>Operations Review</h2>

        <label>
          Review{" "}
          <select
            value={reviewMode}
            disabled={pickupReviewLoading}
            onChange={(event) => {
              setReviewMode(event.target.value);
              setPickupReview(null);
              setPickupReviewError("");
            }}
          >
            <option value="daily">Daily Pickup Review</option>
            <option value="weekly">Weekly Review (Sunday–Saturday)</option>
          </select>
        </label>{" "}

        <label>
                    {reviewMode === "weekly" ? "Any date in the week" : "Pickup date"}{" "}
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

                {pickupReview && (
          <button type="button" onClick={downloadReview} style={{ marginLeft: 8 }}>
            Download Excel
          </button>
        )}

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

                        <dl>
                            <dt>Packages confirmed collected from forwarder</dt>
              <dd>{pickupReview.confirmedCollected}</dd>

              <dt>Packages estimated collected on legacy manifests</dt>
              <dd>{pickupReview.legacyEstimated}</dd>

              <dt>Packages received by recorded receipt date</dt>
              <dd>{pickupReview.packagesReceived}</dd>

              <dt>Linked freight cost</dt>
              <dd>
                {pickupReview.missingFreight && !pickupReview.freightCost
                  ? "Awaiting linked freight invoices"
                  : money(pickupReview.freightCost)}
                {pickupReview.missingFreight > 0 &&
                                    " · " + pickupReview.missingFreight + " pickup(s) awaiting a linked invoice"}
                {pickupReview.freightToAllocate > 0 &&
                                    " · " + pickupReview.freightToAllocate + " pickup(s) with freight awaiting allocation"}
              </dd>

              <dt>Customer invoices sent</dt>
              <dd>
                {pickupReview.totals.invoicesSent} invoice(s) ·{" "}
                {money(pickupReview.totals.billed)} billed
              </dd>

              <dt>Payments received during the period on those invoices</dt>
              <dd>
                {money(pickupReview.totals.received)} ·{" "}
                {pickupReview.customersWhoPaid} customer(s)
              </dd>

              {pickupReview.paymentsByMethod.map(([method, total]) => (
                <dd key={method}>{method} · {money(total)}</dd>
              ))}

              <dt>Outstanding on those invoices at the cutoff</dt>
              <dd>
                {money(pickupReview.totals.outstanding)}
                {pickupReview.totals.balancesToVerify > 0 &&
                  ` · Partial total. ${pickupReview.totals.balancesToVerify} invoice balance(s) need review.`}
              </dd>

              <dt>Payments received on invoices sent before the period</dt>
              <dd>{money(pickupReview.totals.olderInvoicePayments)}</dd>

              <dt>Payments on invoices with no recorded send date</dt>
              <dd>{money(pickupReview.totals.paymentsWithoutSendDate)}</dd>
            </dl>

            {pickupReview.pickups.length === 0 && (
              <p>No forwarder pickups recorded for this period.</p>
            )}

            {pickupReview.pickups.map((pickup) => (
                            <details key={pickup.id} style={{ marginBottom: "10px" }}>
                                <summary style={{ cursor: "pointer" }}>
                  {pickup.pickupDate} · {pickup.manifestNumber}
                                    {pickup.forwarderReference && (" · Forwarder " + pickup.forwarderReference)}
                  {" · "}{pickup.source}
                  {" · "}{pickup.expectedCount} expected on manifest
                  {" · "}{pickup.packages.length} {pickup.source === "Confirmed" ? "collected" : "estimated collected"}
                  {pickup.source === "Confirmed" &&
                                        " · " + pickup.extraTrackingNumbers.length + " unexpected · " + pickup.missingPackages.length + " still missing at cutoff"}
                  {" · "}
                  {!pickup.invoices.length
                    ? "Awaiting linked freight invoice"
                    : pickup.freightNeedsAllocation
                      ? "Freight awaiting allocation"
                      : money(pickup.invoices.reduce(
                          (total, invoice) => total + Number(invoice.baseCurrencyAmount),
                          0
                        ))}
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
                      <th scope="col">Pickup Status</th>
                    </tr>
                  </thead>
                  <tbody>
                                        {[...pickup.packages, ...pickup.missingPackages.map((pkg) => ({
                      ...pkg,
                      status: "Still missing at cutoff",
                    }))].map((pkg) => (
                      <tr key={pkg.tracking}>
                        <td>{pkg.tracking}</td>
                                                <td>{pkg.customerName}</td>
                        <td>{pkg.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            ))}
          </div>
        )}
      </section>
  );
}