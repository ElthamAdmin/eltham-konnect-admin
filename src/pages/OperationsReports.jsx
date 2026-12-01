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
      const { manifests, packages, freightInvoices, customerInvoices } = response.data.data;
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
  
        const pickups = manifests
                  .filter((manifest) => inPeriod(manifest.forwarderPickupDate || ""))
          .map((manifest) => ({
            pickupDate: manifest.forwarderPickupDate,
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
  
              const linkedFreightInvoices = new Map();
        for (const pickup of pickups) {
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
        ["Packages collected from forwarder", review.pickups.reduce(
          (count, pickup) => count + pickup.packages.length, 0
        )],
        ["Packages received by recorded receipt date", review.packagesReceived],
        ["Linked freight cost (JMD)", review.freightCost],
        ["Pickups awaiting linked freight invoice", review.missingFreight],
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
        ["Pickup Date", "EKOS Manifest", "Forwarder Reference", "Package Count", "Linked Freight (JMD)", "Freight Invoice Status"],
        [16, 44, 24, 16, 22, 33]
      );
      pickups.getColumn(5).numFmt = "#,##0.00";

      const packageSheet = addSheet(
        "Packages",
        ["Pickup Date", "EKOS Manifest", "Tracking Number", "Customer Name", "Package Count"],
        [16, 44, 46, 32, 16]
      );
      packageSheet.getColumn(3).numFmt = "@";

      const freight = addSheet(
        "Freight Invoices",
        ["Pickup Date", "EKOS Manifest", "Supplier", "Supplier Invoice Number", "Freight Cost (JMD)"],
        [16, 44, 30, 28, 22]
      );
      freight.getColumn(5).numFmt = "#,##0.00";

      for (const pickup of review.pickups) {
        const hasInvoice = pickup.invoices.length > 0;
        pickups.addRow([
          pickup.pickupDate,
          pickup.manifestNumber,
          pickup.forwarderReference || "",
          pickup.packages.length,
          hasInvoice
            ? pickup.invoices.reduce((total, invoice) => total + Number(invoice.baseCurrencyAmount), 0)
            : null,
          hasInvoice ? "Linked" : "Awaiting linked freight invoice",
        ]);

        for (const pkg of pickup.packages) {
          packageSheet.addRow([
            pickup.pickupDate,
            pickup.manifestNumber,
            String(pkg.tracking ?? ""),
            pkg.customerName,
            1,
          ]);
        }

        for (const invoice of pickup.invoices) {
          freight.addRow([
            pickup.pickupDate,
            pickup.manifestNumber,
            invoice.vendorName,
            String(invoice.supplierInvoiceNumber ?? ""),
            Number(invoice.baseCurrencyAmount),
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
              <dt>Packages received by recorded receipt date</dt>
              <dd>{pickupReview.packagesReceived}</dd>

              <dt>Linked freight cost</dt>
              <dd>
                {pickupReview.missingFreight && !pickupReview.freightCost
                  ? "Awaiting linked freight invoices"
                  : money(pickupReview.freightCost)}
                {pickupReview.missingFreight > 0 &&
                  ` · ${pickupReview.missingFreight} pickup(s) awaiting a linked invoice`}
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
              <details key={pickup.manifestNumber} style={{ marginBottom: "10px" }}>
                <summary style={{ cursor: "pointer" }}>
                                    {pickup.pickupDate} · {pickup.manifestNumber}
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
  );
}