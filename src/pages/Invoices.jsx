import { useEffect, useMemo, useRef, useState } from "react";
import { buildInvoicePdf } from "../utils/invoicePdf";
import api from "../api";

import {
  readPendingPayment,
  savePendingPayment,
  clearPendingPayment,
} from "../utils/pendingPayment";

function Invoices() {
    const invoicePaymentInFlight = useRef(false);
        const invoiceCreationInFlight = useRef(false);

  const [invoicePaymentBusy, setInvoicePaymentBusy] =
    useState(false);

  const [pendingInvoicePayment, setPendingInvoicePayment] =
    useState(null);

  useEffect(() => {
    try {
      setPendingInvoicePayment(
        readPendingPayment("Invoices")
      );
    } catch (error) {
      console.error(error.message);
    }
  }, []);
  const [invoices, setInvoices] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountByInvoice, setSelectedAccountByInvoice] = useState({});
  const [paymentLinkByInvoice, setPaymentLinkByInvoice] = useState({});
  const [chargeFormByInvoice, setChargeFormByInvoice] = useState({});
  const [selectedChargeInvoice, setSelectedChargeInvoice] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [pageSize, setPageSize] = useState(25);
  const [currentPage, setCurrentPage] = useState(1);
    const [packages, setPackages] = useState([]);
  const [customerPurchases, setCustomerPurchases] = useState([]);

  const [selectedCustomerEkonId, setSelectedCustomerEkonId] =
    useState("");

  const [selectedPackageIds, setSelectedPackageIds] = useState([]);

  const [
    selectedCustomerPurchaseNumbers,
    setSelectedCustomerPurchaseNumbers,
  ] = useState([]);

  const [pointsToRedeem, setPointsToRedeem] = useState("");
  const [generatingInvoice, setGeneratingInvoice] = useState(false);

  const ROYAL_BLUE = "#0B3D91";
  const GOLD = "#D4AF37";
  const WHITE = "#FFFFFF";
  const LIGHT_BG = "#f4f7fb";
  const BORDER = "#dbe3ef";
  const MUTED = "#64748b";

  const fetchInvoices = async () => {
    try {
      const res = await api.get("/api/invoices");
      const invoiceData = res.data.data || [];
      setInvoices(invoiceData);

      const links = {};
const chargeForms = {};

invoiceData.forEach((inv) => {
  links[inv.invoiceNumber] = inv.paymentLink || "";

  chargeForms[inv.invoiceNumber] = {
  customsDuty: inv.customsDuty || 0,
  gct: inv.gct || 0,
  processingFee: inv.processingFee || 0,
  deliveryFee: inv.deliveryFee || 0,
  deliveryType: inv.deliveryType || "",
  otherAdjustment: inv.otherAdjustment || 0,
  adjustmentNote: inv.adjustmentNote || "",
};
});

setPaymentLinkByInvoice(links);
setChargeFormByInvoice(chargeForms);
    } catch (error) {
      console.error("Error loading invoices:", error);
    }
  };

  const fetchAccounts = async () => {
    try {
      const res = await api.get("/api/financial-accounts");
      setAccounts(res.data.data || []);
    } catch (error) {
      console.error("Error loading financial accounts:", error);
    }
  };

  useEffect(() => {
    fetchInvoices();
    fetchAccounts();
    fetchPackages();
    fetchCustomerPurchases();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, pageSize]);

    const fetchPackages = async () => {
    try {
      const res = await api.get("/api/packages");
      setPackages(res.data.data || []);
    } catch (error) {
      console.error("Error loading packages:", error);
    }
  };

  const fetchCustomerPurchases = async () => {
    try {
      const res = await api.get(
        "/api/customer-purchases?limit=100"
      );

      setCustomerPurchases(res.data.data || []);
    } catch (error) {
      console.error(
        "Error loading customer purchases:",
        error
      );
    }
  };

  const handleAccountChange = (invoiceNumber, accountNumber) => {
    setSelectedAccountByInvoice((prev) => ({
      ...prev,
      [invoiceNumber]: accountNumber,
    }));
  };

  const handlePaymentLinkChange = (invoiceNumber, value) => {
    setPaymentLinkByInvoice((prev) => ({
      ...prev,
      [invoiceNumber]: value,
    }));
  };

  const handleChargeChange = (invoiceNumber, field, value) => {
  setChargeFormByInvoice((prev) => ({
    ...prev,
    [invoiceNumber]: {
      ...(prev[invoiceNumber] || {}),
      [field]: value,
    },
  }));
};

const saveInvoiceCharges = async (invoiceNumber) => {
  try {
    const chargeForm = chargeFormByInvoice[invoiceNumber] || {};

    const payload = {
  customsDuty: Number(chargeForm.customsDuty || 0),
  gct: Number(chargeForm.gct || 0),
  processingFee: Number(chargeForm.processingFee || 0),
  deliveryFee: Number(chargeForm.deliveryFee || 0),
  deliveryType: chargeForm.deliveryType || "",
  otherAdjustment: Number(chargeForm.otherAdjustment || 0),
  adjustmentNote: chargeForm.adjustmentNote || "",
};

    const res = await api.put(`/api/invoices/${invoiceNumber}/charges`, payload);

    alert(res.data.message || "Invoice charges updated.");
    await fetchInvoices();
  } catch (error) {
    console.error("Error updating invoice charges:", error);
    alert(error?.response?.data?.message || "Could not update invoice charges.");
  }
};

  const savePaymentLink = async (invoiceNumber) => {
    try {
      const paymentLink = paymentLinkByInvoice[invoiceNumber] || "";

      const res = await api.put(`/api/invoices/${invoiceNumber}/payment-link`, {
        paymentLink,
      });

      alert(res.data.message);
      await fetchInvoices();
    } catch (error) {
      console.error("Error saving payment link:", error);
      alert(error?.response?.data?.message || "Could not save payment link.");
    }
  };

  const applyPointsToInvoice = async (invoiceNumber) => {
  const pointsInput = prompt(
    `Enter EK points amount to apply to invoice ${invoiceNumber}:`,
    "500"
  );

  if (pointsInput === null) return;

  const pointsToRedeem = Number(pointsInput || 0);

  if (!pointsToRedeem || pointsToRedeem <= 0) {
    alert("Please enter a valid points amount.");
    return;
  }

  try {
    const res = await api.put(`/api/invoices/${invoiceNumber}/apply-points`, {
      pointsToRedeem,
    });

    alert(res.data.message || "EK points applied.");
    await fetchInvoices();
  } catch (error) {
    console.error("Error applying EK points:", error);
    alert(error?.response?.data?.message || "Could not apply EK points.");
  }
};

    const markInvoicePaid = async (
    invoiceNumber,
    retrySaved = false
  ) => {
    if (
      invoicePaymentInFlight.current ||
      invoicePaymentBusy
    ) {
      return;
    }

    invoicePaymentInFlight.current = true;
    setInvoicePaymentBusy(true);

    let request = null;
    let paymentConfirmed = false;

    try {
      request = readPendingPayment("Invoices");

      if (request) {
        setPendingInvoicePayment(request);

        if (retrySaved !== true) {
          alert(
            "A payment is awaiting confirmation. " +
            "Use Retry saved payment before starting " +
            "another payment in Invoices."
          );
          return;
        }

        const saved = request.payload;

        if (
          !window.confirm(
            `Retry the saved payment for ${saved.invoiceNumber}?\n` +
            `Payment amount: JMD ${Number(
              saved.paymentAmount
            ).toLocaleString()}\n` +
            `Receiving account: ${saved.receivingAccountNumber}\n\n` +
            "The original payment details will be reused."
          )
        ) {
          return;
        }
      } else {
        if (retrySaved === true) {
          setPendingInvoicePayment(null);
          alert("There is no saved invoice payment to retry.");
          return;
        }

        const receivingAccountNumber =
          selectedAccountByInvoice[invoiceNumber];

        if (!receivingAccountNumber) {
          alert(
            "Please select the account that received this payment."
          );
          return;
        }

        const displayed = invoices.find(
          (invoice) =>
            invoice.invoiceNumber === invoiceNumber
        );

        if (!displayed) {
          alert(
            "Refresh the invoices list before recording payment."
          );
          return;
        }

        const latestResponse = await api.get(
          "/api/invoices"
        );

        const latest = (
          latestResponse.data.data || []
        ).find(
          (invoice) =>
            invoice.invoiceNumber === invoiceNumber
        );

        if (!latest) {
          throw new Error(
            "Invoice not found. Refresh the invoices list."
          );
        }

        const snapshot = (invoice) =>
          JSON.stringify([
            invoice.status,
            Number(invoice.finalTotal || 0),
            Number(invoice.amountPaid || 0),
            Number(invoice.pointsRedeemed || 0),
            Number(invoice.posDiscountAmount || 0),
          ]);

        if (snapshot(displayed) !== snapshot(latest)) {
          await fetchInvoices();

          alert(
            "This invoice changed. Review its refreshed " +
            "total and balance before marking it paid."
          );

          return;
        }

        const amount =
          Math.round(
            (
              Number(latest.finalTotal || 0) -
              Number(latest.amountPaid || 0) +
              Number.EPSILON
            ) * 100
          ) / 100;

        if (
          !["Unpaid", "Partially Paid"].includes(
            latest.status
          ) ||
          !Number.isFinite(amount) ||
          amount <= 0
        ) {
          alert("This invoice has no payable balance.");
          return;
        }

        request = savePendingPayment("Invoices", {
          invoiceNumber,
          receivingAccountNumber,
          paymentAmount: amount,
        });

        setPendingInvoicePayment(request);
      }

      const response = await api.put(
        `/api/invoices/pay/${encodeURIComponent(
          request.payload.invoiceNumber
        )}`,
        request.payload
      );

      if (
        !response.data.success ||
        !response.data.data
      ) {
        throw new Error(
          "The invoice payment response could not be confirmed."
        );
      }

      paymentConfirmed = true;

      try {
        clearPendingPayment(
          "Invoices",
          request.payload.paymentRequestId
        );

        setPendingInvoicePayment(null);
      } catch (error) {
        console.error(
          "Could not clear saved payment confirmation:",
          error
        );

        setPendingInvoicePayment(request);
      }

      await Promise.all([
        fetchInvoices(),
        fetchPackages(),
        fetchCustomerPurchases(),
        fetchAccounts(),
      ]);

      alert(
        response.data.paymentRequestReplayed
          ? "This payment was already recorded. No additional payment was created."
          : response.data.message ||
              "Invoice payment recorded successfully."
      );
    } catch (error) {
      if (paymentConfirmed) {
        alert(
          "Payment was confirmed, but the display could " +
          "not fully refresh. Reload Invoices before " +
          "recording another payment."
        );
        return;
      }

      let retained = Boolean(request);

      if (
        request &&
        [400, 404, 422].includes(
          error?.response?.status
        )
      ) {
        try {
          clearPendingPayment(
            "Invoices",
            request.payload.paymentRequestId
          );

          setPendingInvoicePayment(null);
          retained = false;
        } catch {
          setPendingInvoicePayment(request);
        }
      }

      alert(
        (
          error?.response?.data?.message ||
          error.message ||
          "Could not confirm invoice payment."
        ) +
          (
            retained
              ? "\nThe original request is saved. Use Retry saved payment; do not enter it as a new payment."
              : ""
          )
      );
    } finally {
      invoicePaymentInFlight.current = false;
      setInvoicePaymentBusy(false);
    }
  };

    const readyUninvoicedPackages = useMemo(() => {
    return packages.filter(
      (pkg) =>
        pkg.readyForPickup === true &&
              pkg.status === "Ready for Pickup" &&
        pkg.invoiceStatus !== "Issued" &&
        pkg.invoiceStatus !== "Paid"
    );
  }, [packages]);

  const readyCustomerPurchases = useMemo(() => {
    return customerPurchases.filter(
      (purchase) =>
        purchase.status === "Ready to Invoice" &&
        purchase.recoveryStatus === "Not Invoiced" &&
        !purchase.invoiceNumber
    );
  }, [customerPurchases]);

  const customerOptions = useMemo(() => {
    const map = {};

    readyUninvoicedPackages.forEach((pkg) => {
      map[pkg.customerEkonId] = pkg.customerName;
    });

    readyCustomerPurchases.forEach((purchase) => {
      map[purchase.customerEkonId] =
        purchase.customerName;
    });

    return Object.entries(map).map(
      ([ekonId, name]) => ({
        ekonId,
        name,
      })
    );
  }, [
    readyUninvoicedPackages,
    readyCustomerPurchases,
  ]);

  const customerReadyPackages = useMemo(() => {
    if (!selectedCustomerEkonId) return [];

    return readyUninvoicedPackages.filter(
      (pkg) =>
        pkg.customerEkonId ===
        selectedCustomerEkonId
    );
  }, [
    readyUninvoicedPackages,
    selectedCustomerEkonId,
  ]);

  const customerReadyPurchases = useMemo(() => {
    if (!selectedCustomerEkonId) return [];

    return readyCustomerPurchases.filter(
      (purchase) =>
        purchase.customerEkonId ===
        selectedCustomerEkonId
    );
  }, [
    readyCustomerPurchases,
    selectedCustomerEkonId,
  ]);

  const selectedCustomerPurchases = useMemo(() => {
    return customerReadyPurchases.filter(
      (purchase) =>
        selectedCustomerPurchaseNumbers.includes(
          purchase.purchaseNumber
        )
    );
  }, [
    customerReadyPurchases,
    selectedCustomerPurchaseNumbers,
  ]);

  const selectedPurchaseSummary = useMemo(() => {
    return selectedCustomerPurchases.reduce(
      (summary, purchase) => {
        summary.itemRecovery += Number(
          purchase.itemRecoveryAmount || 0
        );

        summary.shoppingFee += Number(
          purchase.shoppingAssistanceFee || 0
        );

        summary.weightCharge += Number(
          purchase.weightCharge || 0
        );

        summary.shippingCharge += Number(
          purchase.shippingCharge || 0
        );

        summary.customsDuty += Number(
          purchase.customsDuty || 0
        );

        summary.deliveryFee += Number(
          purchase.deliveryFee || 0
        );

        summary.otherCharges += Number(
          purchase.otherCharges || 0
        );

        summary.total += Number(
          purchase.totalCustomerCharge || 0
        );

        return summary;
      },
      {
        itemRecovery: 0,
        shoppingFee: 0,
        weightCharge: 0,
        shippingCharge: 0,
        customsDuty: 0,
        deliveryFee: 0,
        otherCharges: 0,
        total: 0,
      }
    );
  }, [selectedCustomerPurchases]);

const togglePackageSelection = (packageId) => {
  setSelectedPackageIds((prev) =>
    prev.includes(packageId)
      ? prev.filter((id) => id !== packageId)
      : [...prev, packageId]
  );
};

const toggleCustomerPurchaseSelection = (
  purchaseNumber
) => {
  setSelectedCustomerPurchaseNumbers((prev) =>
    prev.includes(purchaseNumber)
      ? prev.filter(
          (number) => number !== purchaseNumber
        )
      : [...prev, purchaseNumber]
  );
};

const generateSelectedInvoice = async () => {
  if (invoiceCreationInFlight.current) return;

  if (!selectedCustomerEkonId) {
    alert("Please select a customer.");
    return;
  }

  if (
    !selectedPackageIds.length &&
    !selectedCustomerPurchaseNumbers.length
  ) {
    alert("Select packages or Shopping Assistance purchases.");
    return;
  }

  if (
    selectedPackageIds.length &&
    selectedCustomerPurchaseNumbers.length
  ) {
    alert(
      "Generate ordinary-package and Shopping Assistance invoices separately. " +
      "Deselect one group before continuing."
    );
    return;
  }

  invoiceCreationInFlight.current = true;
  setGeneratingInvoice(true);

  let confirmed = false;

  try {
    const recovery = selectedCustomerPurchaseNumbers.length > 0;

    const response = await api.post(
      recovery
        ? "/api/invoices/generate-customer-purchases"
        : "/api/invoices/generate-multiple",
      recovery
        ? {
            customerEkonId: selectedCustomerEkonId,
            customerPurchaseNumbers: [...selectedCustomerPurchaseNumbers],
          }
        : {
            customerEkonId: selectedCustomerEkonId,
            packageIds: [...selectedPackageIds],
            pointsToRedeem: Number(pointsToRedeem || 0),
          }
    );

    if (!response.data?.success || !response.data?.data?.invoiceNumber) {
      throw new Error("Invoice creation could not be confirmed.");
    }

    confirmed = true;
    const number = response.data.data.invoiceNumber;

    setSelectedCustomerEkonId("");
    setSelectedPackageIds([]);
    setSelectedCustomerPurchaseNumbers([]);
    setPointsToRedeem("");

    await Promise.all([
      fetchInvoices(),
      fetchPackages(),
      fetchCustomerPurchases(),
    ]);

    alert(`Invoice ${number} generated successfully.`);
  } catch (error) {
    alert(
      confirmed
        ? "The invoice was created, but the display could not fully refresh. Reload Invoices before another action."
        : error.response?.data?.message ||
          "Could not confirm invoice creation. Refresh Invoices before retrying."
    );
  } finally {
    invoiceCreationInFlight.current = false;
    setGeneratingInvoice(false);
  }
};

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) =>
      `${inv.invoiceNumber} ${inv.customerEkonId} ${inv.customerName} ${inv.status} ${inv.paymentLink || ""}`
        .toLowerCase()
        .includes(searchTerm.toLowerCase())
    );
  }, [invoices, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const paginatedInvoices = filteredInvoices.slice(startIndex, endIndex);

  const summary = useMemo(() => {
    const paid = invoices.filter((inv) => inv.status === "Paid");
    const unpaid = invoices.filter((inv) => inv.status === "Unpaid");

    return {
      totalInvoices: invoices.length,
      unpaidInvoices: unpaid.length,
      paidInvoices: paid.length,
      outstandingTotal: unpaid.reduce(
        (sum, inv) => sum + Number(inv.finalTotal || 0),
        0
      ),
    };
  }, [invoices]);

  const formatCurrency = (value) =>
    `JMD ${Number(value || 0).toLocaleString()}`;

  const formatDate = (value) => {
    if (!value) return "";
    try {
      return new Date(value).toISOString().split("T")[0];
    } catch {
      return value;
    }
  };

  const statusBadge = (status) => {
    const backgroundColor =
      status === "Paid" ? "#16a34a" : status === "Unpaid" ? "#dc2626" : MUTED;

    return (
      <span
        style={{
          padding: "5px 10px",
          borderRadius: "999px",
          color: "white",
          backgroundColor,
          fontWeight: "bold",
          fontSize: "12px",
          whiteSpace: "nowrap",
          display: "inline-block",
        }}
      >
        {status}
      </span>
    );
  };

    const downloadInvoicePdf = (inv) => {
    try {
      const doc = buildInvoicePdf(inv);

      const fileName = String(inv.invoiceNumber || "invoice")
        .replace(/[^a-zA-Z0-9_-]/g, "-");

      doc.save(`${fileName}.pdf`);
    } catch (error) {
      console.error("Error generating PDF:", error);
      alert("Could not generate PDF for this invoice.");
    }
  };

  const metricCardStyle = {
    backgroundColor: WHITE,
    borderRadius: "12px",
    padding: "18px",
    border: `1px solid ${BORDER}`,
    boxShadow: "0 2px 8px rgba(15,23,42,0.04)",
    minHeight: "115px",
  };

  const actionButtonStyle = {
    color: WHITE,
    border: "none",
    padding: "10px 14px",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "bold",
    minWidth: "130px",
  };

  const paginationControls = (
    <div
      style={{
        backgroundColor: WHITE,
        border: `1px solid ${BORDER}`,
        borderRadius: "10px",
        padding: "12px 15px",
        marginBottom: "15px",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "12px",
        flexWrap: "wrap",
      }}
    >
      <div
        style={{
          display: "flex",
          gap: "10px",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <strong style={{ color: "#1e293b" }}>
          Showing {filteredInvoices.length === 0 ? 0 : startIndex + 1} to{" "}
          {Math.min(endIndex, filteredInvoices.length)} of{" "}
          {filteredInvoices.length}
        </strong>

        <select
          value={pageSize}
          onChange={(e) => setPageSize(Number(e.target.value))}
          style={{
            padding: "8px 10px",
            borderRadius: "8px",
            border: `1px solid ${BORDER}`,
            backgroundColor: WHITE,
          }}
        >
          <option value={10}>10 per page</option>
          <option value={25}>25 per page</option>
          <option value={50}>50 per page</option>
          <option value={100}>100 per page</option>
        </select>
      </div>

      <div
        style={{
          display: "flex",
          gap: "8px",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <button
          onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
          disabled={safeCurrentPage === 1}
          style={{
            backgroundColor: safeCurrentPage === 1 ? "#cbd5e1" : ROYAL_BLUE,
            color: WHITE,
            border: "none",
            padding: "8px 12px",
            borderRadius: "8px",
            cursor: safeCurrentPage === 1 ? "not-allowed" : "pointer",
            fontWeight: "bold",
          }}
        >
          Previous
        </button>

        <span style={{ fontWeight: "bold", color: "#334155" }}>
          Page {safeCurrentPage} of {totalPages}
        </span>

        <button
          onClick={() =>
            setCurrentPage((prev) => Math.min(prev + 1, totalPages))
          }
          disabled={safeCurrentPage === totalPages}
          style={{
            backgroundColor:
              safeCurrentPage === totalPages ? "#cbd5e1" : ROYAL_BLUE,
            color: WHITE,
            border: "none",
            padding: "8px 12px",
            borderRadius: "8px",
            cursor:
              safeCurrentPage === totalPages ? "not-allowed" : "pointer",
            fontWeight: "bold",
          }}
        >
          Next
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ backgroundColor: LIGHT_BG, minHeight: "100vh" }}>
      <div style={{ marginBottom: "20px" }}>
        <h1 style={{ margin: 0, color: "#0f172a" }}>Invoices</h1>
                {pendingInvoicePayment && (
          <div
            role="status"
            style={{
              background: "#fff7ed",
              border: "1px solid #f97316",
              borderRadius: "10px",
              padding: "14px",
              marginTop: "14px",
              marginBottom: "14px",
            }}
          >
            <strong>Payment confirmation pending</strong>

            <p>
              Invoice{" "}
              {pendingInvoicePayment.payload.invoiceNumber}
              {" — JMD "}
              {Number(
                pendingInvoicePayment.payload.paymentAmount
              ).toLocaleString()}
              {". Resolve this saved request before "}
              recording another payment in Invoices.
            </p>

            <button
              type="button"
              disabled={invoicePaymentBusy}
              onClick={() =>
                markInvoicePaid(
                  pendingInvoicePayment.payload.invoiceNumber,
                  true
                )
              }
              style={{
                backgroundColor: ROYAL_BLUE,
                color: WHITE,
                border: "none",
                borderRadius: "6px",
                padding: "10px 14px",
                cursor: invoicePaymentBusy
                  ? "not-allowed"
                  : "pointer",
              }}
            >
              {invoicePaymentBusy
                ? "Checking…"
                : "Retry saved payment"}
            </button>
          </div>
        )}
        <p style={{ margin: "6px 0 0 0", color: MUTED }}>
          Manage invoice balances, payment links, payment posting, and PDF downloads.
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "16px",
          marginBottom: "18px",
        }}
      >
        <div style={metricCardStyle}>
          <div
            style={{
              fontSize: "30px",
              fontWeight: "bold",
              color: ROYAL_BLUE,
              marginBottom: "8px",
            }}
          >
            {summary.totalInvoices}
          </div>
          <div style={{ color: "#334155", fontWeight: "bold" }}>
            Total Invoices
          </div>
        </div>

        <div style={metricCardStyle}>
          <div
            style={{
              fontSize: "30px",
              fontWeight: "bold",
              color: "#dc2626",
              marginBottom: "8px",
            }}
          >
            {summary.unpaidInvoices}
          </div>
          <div style={{ color: "#334155", fontWeight: "bold" }}>
            Unpaid Invoices
          </div>
        </div>

        <div style={metricCardStyle}>
          <div
            style={{
              fontSize: "30px",
              fontWeight: "bold",
              color: "#16a34a",
              marginBottom: "8px",
            }}
          >
            {summary.paidInvoices}
          </div>
          <div style={{ color: "#334155", fontWeight: "bold" }}>
            Paid Invoices
          </div>
        </div>

        <div style={metricCardStyle}>
          <div
            style={{
              fontSize: "24px",
              fontWeight: "bold",
              color: GOLD,
              marginBottom: "8px",
              wordBreak: "break-word",
            }}
          >
            {formatCurrency(summary.outstandingTotal)}
          </div>
          <div style={{ color: "#334155", fontWeight: "bold" }}>
            Outstanding Total
          </div>
        </div>
      </div>

      <div
  style={{
    backgroundColor: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: "12px",
    padding: "16px",
    marginBottom: "16px",
    boxShadow: "0 2px 8px rgba(15,23,42,0.04)",
  }}
>
  <h2 style={{ marginTop: 0, color: ROYAL_BLUE }}>
    Generate Invoice From Selected Packages
  </h2>

  <p style={{ color: MUTED }}>
    Select only the packages the customer wants to pay for today.
  </p>

  <div style={{ display: "grid", gap: "12px" }}>
    <select
      value={selectedCustomerEkonId}
            onChange={(e) => {
        setSelectedCustomerEkonId(e.target.value);
        setSelectedPackageIds([]);
        setSelectedCustomerPurchaseNumbers([]);
      }}
      style={{
        padding: "12px",
        borderRadius: "8px",
        border: `1px solid ${BORDER}`,
      }}
    >
      <option value="">Select Customer With Ready Packages</option>
      {customerOptions.map((customer) => (
        <option key={customer.ekonId} value={customer.ekonId}>
          {customer.name} ({customer.ekonId})
        </option>
      ))}
    </select>

        {selectedCustomerEkonId && (
      <>
        <div
          style={{
            border: `1px solid ${BORDER}`,
            borderRadius: "10px",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              backgroundColor: "#eef4ff",
              padding: "12px",
              color: ROYAL_BLUE,
              fontWeight: "bold",
            }}
          >
            Ready Packages
          </div>

          {customerReadyPackages.length > 0 ? (
            customerReadyPackages.map((pkg) => (
              <label
                key={pkg._id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "40px 1fr",
                  gap: "10px",
                  padding: "12px",
                  borderBottom: `1px solid ${BORDER}`,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedPackageIds.includes(
                    pkg._id
                  )}
                  onChange={() =>
                    togglePackageSelection(pkg._id)
                  }
                  disabled={
                    selectedCustomerPurchaseNumbers.length >
                    0
                  }
                />

                <div>
                  <strong>{pkg.trackingNumber}</strong>

                  <div
                    style={{
                      color: MUTED,
                      fontSize: "14px",
                    }}
                  >
                    Weight: {pkg.weight || 0} lb |
                    Status: {pkg.status} | Invoice:{" "}
                    {pkg.invoiceStatus || "Pending"}
                  </div>

                  {pkg.customerPurchaseNumber && (
                    <div
                      style={{
                        color: "#7c3aed",
                        fontSize: "13px",
                        fontWeight: "bold",
                        marginTop: "4px",
                      }}
                    >
                      Linked Purchase:{" "}
                      {pkg.customerPurchaseNumber}
                    </div>
                  )}
                </div>
              </label>
            ))
          ) : (
            <div
              style={{
                padding: "14px",
                color: MUTED,
              }}
            >
              No ready uninvoiced packages found for
              this customer.
            </div>
          )}
        </div>

        <div
          style={{
            border: `1px solid ${BORDER}`,
            borderRadius: "10px",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              backgroundColor: "#fff7ed",
              padding: "12px",
              color: "#c2410c",
              fontWeight: "bold",
            }}
          >
            Ready Customer Purchases
          </div>

          {customerReadyPurchases.length > 0 ? (
            customerReadyPurchases.map(
              (purchase) => (
                <label
                  key={purchase.purchaseNumber}
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "40px 1fr",
                    gap: "10px",
                    padding: "12px",
                    borderBottom: `1px solid ${BORDER}`,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selectedCustomerPurchaseNumbers.includes(
                      purchase.purchaseNumber
                    )}
                    onChange={() =>
                      toggleCustomerPurchaseSelection(
                        purchase.purchaseNumber
                      )
                    }
                    disabled={
                      selectedPackageIds.length > 0
                    }
                  />

                  <div>
                    <strong>
                      {purchase.purchaseNumber}
                    </strong>

                    <div
                      style={{
                        marginTop: "4px",
                        color: "#334155",
                      }}
                    >
                      {purchase.merchant}
                      {purchase.orderNumber
                        ? ` — ${purchase.orderNumber}`
                        : ""}
                    </div>

                    <div
                      style={{
                        marginTop: "4px",
                        color: MUTED,
                        fontSize: "14px",
                      }}
                    >
                      Tracking:{" "}
                      {purchase.trackingNumber || "—"} |
                      Weight:{" "}
                      {purchase.weight || 0} lb
                    </div>

                    <div
                      style={{
                        marginTop: "5px",
                        color: "#c2410c",
                        fontWeight: "bold",
                      }}
                    >
                      Recovery Total:{" "}
                      {formatCurrency(
                        purchase.totalCustomerCharge
                      )}
                    </div>
                  </div>
                </label>
              )
            )
          ) : (
            <div
              style={{
                padding: "14px",
                color: MUTED,
              }}
            >
              No Customer Purchases are currently
              ready to invoice for this customer.
            </div>
          )}
        </div>

        {selectedCustomerPurchases.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "10px",
              padding: "14px",
              borderRadius: "10px",
              border: `1px solid ${BORDER}`,
              backgroundColor: "#f8fafc",
            }}
          >
            {[
              [
                "Item Recovery",
                selectedPurchaseSummary.itemRecovery,
              ],
              [
                "Shopping Fee",
                selectedPurchaseSummary.shoppingFee,
              ],
              [
                "Weight Charge",
                selectedPurchaseSummary.weightCharge,
              ],
              [
                "Shipping Charge",
                selectedPurchaseSummary.shippingCharge,
              ],
              [
                "Customs",
                selectedPurchaseSummary.customsDuty,
              ],
              [
                "Delivery",
                selectedPurchaseSummary.deliveryFee,
              ],
              [
                "Other Charges",
                selectedPurchaseSummary.otherCharges,
              ],
              [
                "Invoice Total",
                selectedPurchaseSummary.total,
              ],
            ].map(([label, amount]) => (
              <div
                key={label}
                style={{
                  border: `1px solid ${BORDER}`,
                  borderRadius: "8px",
                  padding: "10px",
                  backgroundColor: WHITE,
                }}
              >
                <div
                  style={{
                    color: MUTED,
                    fontSize: "12px",
                    marginBottom: "5px",
                  }}
                >
                  {label}
                </div>

                <strong
                  style={{
                    color:
                      label === "Invoice Total"
                        ? "#c2410c"
                        : ROYAL_BLUE,
                  }}
                >
                  {formatCurrency(amount)}
                </strong>
              </div>
            ))}
          </div>
        )}
      </>
    )}

    <input
      type="number"
      placeholder="Optional EK points to redeem"
      value={pointsToRedeem}
      onChange={(e) => setPointsToRedeem(e.target.value)}
      style={{
        padding: "12px",
        borderRadius: "8px",
        border: `1px solid ${BORDER}`,
      }}
    />

        <button
      onClick={generateSelectedInvoice}
      disabled={generatingInvoice}
      style={{
        backgroundColor: generatingInvoice
          ? "#94a3b8"
          : ROYAL_BLUE,
        color: WHITE,
        border: "none",
        padding: "12px 16px",
        borderRadius: "8px",
        cursor: generatingInvoice
          ? "not-allowed"
          : "pointer",
        fontWeight: "bold",
      }}
    >
      {generatingInvoice
        ? "Generating Invoice..."
        : selectedCustomerPurchaseNumbers.length > 0
        ? "Generate Customer Purchase Recovery Invoice"
        : "Generate Invoice for Selected Packages"}
    </button>
  </div>
</div>

      <div
        style={{
          backgroundColor: WHITE,
          border: `1px solid ${BORDER}`,
          borderRadius: "12px",
          padding: "16px",
          marginBottom: "16px",
          boxShadow: "0 2px 8px rgba(15,23,42,0.04)",
        }}
      >
        <input
          type="text"
          placeholder="Search by invoice number, customer, EKON ID, status, or payment link"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{
            width: "100%",
            padding: "12px",
            borderRadius: "8px",
            border: `1px solid ${BORDER}`,
          }}
        />
      </div>

      {paginationControls}

      <div
        style={{
          backgroundColor: WHITE,
          padding: "20px",
          borderRadius: "12px",
          border: `1px solid ${BORDER}`,
          boxShadow: "0 2px 8px rgba(15,23,42,0.04)",
        }}
      >
        <h2 style={{ marginTop: 0, color: ROYAL_BLUE }}>All Invoices</h2>

        <div
  style={{
    overflowX: "auto",
    overflowY: "auto",
    maxHeight: "70vh",
    border: `1px solid ${BORDER}`,
    borderRadius: "10px",
  }}
>
          <table
            border="1"
            cellPadding="10"
            style={{
              minWidth: "2100px",
              width: "100%",
              borderCollapse: "collapse",
              borderColor: BORDER,
            }}
          >
            <thead
  style={{
    backgroundColor: "#eef4ff",
    position: "sticky",
    top: 0,
    zIndex: 5,
  }}
>
              <tr>
                <th>Invoice Number</th>
                <th>Customer EKON ID</th>
                <th>Customer</th>
                <th>Package Count</th>
                <th>Invoice Source</th>
                <th>Purchase Count</th>
                <th>Item Recovery</th>
                <th>Shopping Fee</th>
                <th>Subtotal</th>
                <th>Customs Duty</th>
                <th>GCT</th>
                <th>Processing Fee</th>
                <th>Delivery Fee</th>
                <th>Delivery Type</th>
                <th>Other Adjustment</th>
                <th>Storage Fee</th>
                <th>Points Redeemed</th>
                <th>Final Total</th>
                <th>Status</th>
                <th>Created Date</th>
                <th>Paid Date</th>
                <th>Fygaro Payment Link</th>
                <th>Receive Into Account</th>
                <th
  style={{
    position: "sticky",
    right: 0,
    backgroundColor: "#eef4ff",
    zIndex: 6,
    minWidth: "170px",
  }}
>
  Actions
</th>
              </tr>
            </thead>

            <tbody>
              {paginatedInvoices.length > 0 ? (
                paginatedInvoices.map((inv) => (
                  <tr key={inv._id}>
                    <td style={{ fontWeight: "bold", color: "#334155" }}>
                      {inv.invoiceNumber}
                    </td>
                    <td>{inv.customerEkonId}</td>
                    <td>{inv.customerName}</td>
                                        <td>{inv.packageCount}</td>

                    <td>
                      {inv.invoiceSource || "Packages"}
                    </td>

                    <td>
                      {inv.customerPurchaseCount || 0}
                    </td>

                    <td>
                      {formatCurrency(
                        inv.customerPurchaseRecoveryAmount
                      )}
                    </td>

                    <td>
                      {formatCurrency(
                        inv.shoppingAssistanceFee
                      )}
                    </td>

                    <td>{formatCurrency(inv.subtotal)}</td>
                    <td>{formatCurrency(inv.customsDuty)}</td>
                    <td>{formatCurrency(inv.gct)}</td>
                    <td>{formatCurrency(inv.processingFee)}</td>
                    <td>{formatCurrency(inv.deliveryFee)}</td>
                    <td>{inv.deliveryType || "—"}</td>
                    <td>{formatCurrency(inv.otherAdjustment)}</td>
                    <td>{formatCurrency(inv.storageFeeTotal)}</td>
                    <td>{formatCurrency(inv.pointsRedeemed)}</td>
                    <td style={{ fontWeight: "bold" }}>
                     {formatCurrency(inv.finalTotal)}
                    </td>
                    <td>{statusBadge(inv.status)}</td>
                    <td>{formatDate(inv.createdAt)}</td>
                    <td>
                      {inv.paidDate ? formatDate(inv.paidDate) : "Not paid yet"}
                    </td>

                    <td>
                      <div
                        style={{
                          display: "grid",
                          gap: "8px",
                          minWidth: "320px",
                        }}
                      >
                        <input
                          type="text"
                          placeholder="Paste Fygaro payment link"
                          value={paymentLinkByInvoice[inv.invoiceNumber] || ""}
                          onChange={(e) =>
                            handlePaymentLinkChange(
                              inv.invoiceNumber,
                              e.target.value
                            )
                          }
                          disabled={inv.status === "Paid"}
                          style={{
                            padding: "10px",
                            borderRadius: "8px",
                            border: `1px solid ${BORDER}`,
                            backgroundColor:
                              inv.status === "Paid" ? "#f8fafc" : WHITE,
                          }}
                        />

                        <button
                          onClick={() => savePaymentLink(inv.invoiceNumber)}
                          disabled={inv.status === "Paid"}
                          style={{
                            backgroundColor:
                              inv.status === "Paid" ? "#94a3b8" : ROYAL_BLUE,
                            color: WHITE,
                            border: "none",
                            padding: "9px 12px",
                            borderRadius: "8px",
                            cursor:
                              inv.status === "Paid"
                                ? "not-allowed"
                                : "pointer",
                            fontWeight: "bold",
                          }}
                        >
                          Save Link
                        </button>
                      </div>
                    </td>

                    <td>
                      <select
                        value={selectedAccountByInvoice[inv.invoiceNumber] || ""}
                        onChange={(e) =>
                          handleAccountChange(inv.invoiceNumber, e.target.value)
                        }
                        disabled={inv.status === "Paid"}
                        style={{
                          padding: "10px",
                          minWidth: "240px",
                          borderRadius: "8px",
                          border: `1px solid ${BORDER}`,
                          backgroundColor:
                            inv.status === "Paid" ? "#f8fafc" : WHITE,
                        }}
                      >
                        <option value="">Select Account</option>
                        {accounts.map((account) => (
                          <option
                            key={account._id}
                            value={account.accountNumber}
                          >
                            {account.accountName} ({account.accountType})
                          </option>
                        ))}
                      </select>
                    </td>

                    <td>
                      <div
                        style={{
    position: "sticky",
    right: 0,
    backgroundColor: WHITE,
    zIndex: 4,
    boxShadow: "-4px 0 8px rgba(15,23,42,0.08)",
  }}
>
                        <button
  onClick={() => setSelectedChargeInvoice(inv)}
  disabled={inv.status === "Paid"}
  style={{
    ...actionButtonStyle,
    backgroundColor: inv.status === "Paid" ? "#94a3b8" : "#7c3aed",
    cursor: inv.status === "Paid" ? "not-allowed" : "pointer",
  }}
>
  Edit Charges
</button>

                      <button
  onClick={() => applyPointsToInvoice(inv.invoiceNumber)}
  disabled={inv.status === "Paid"}
  style={{
    ...actionButtonStyle,
    backgroundColor: inv.status === "Paid" ? "#94a3b8" : ROYAL_BLUE,
    cursor: inv.status === "Paid" ? "not-allowed" : "pointer",
  }}
>
  Apply EK Points
</button>
                        <button
                                                    onClick={() =>
                            markInvoicePaid(inv.invoiceNumber)
                          }
                          disabled={
                            invoicePaymentBusy ||
                            Boolean(pendingInvoicePayment) ||
                            inv.status === "Paid"
                          }
                          style={{
                            ...actionButtonStyle,
                            backgroundColor:
                              inv.status === "Paid" ? "#94a3b8" : "#16a34a",
                            cursor:
                              inv.status === "Paid"
                                ? "not-allowed"
                                : "pointer",
                          }}
                        >
                          Mark Paid
                        </button>

                                                {inv.firstSentAt ? (
                          <span>
                            Sent {new Date(inv.firstSentAt).toLocaleDateString("en-JM", {
                              timeZone: "America/Jamaica",
                            })}
                          </span>
                        ) : ["Unpaid", "Partially Paid", "Paid"].includes(inv.status) && (
                          <button
                            type="button"
                            style={actionButtonStyle}
                            onClick={async () => {
                              if (!window.confirm(`Confirm ${inv.invoiceNumber} was sent to the customer today?`)) return;

                              try {
                                await api.put(
                                  `/api/invoices/${encodeURIComponent(inv.invoiceNumber)}/mark-sent`
                                );
                                window.location.reload();
                              } catch (error) {
                                window.alert(
                                  error.response?.data?.message ||
                                  "Could not record that the invoice was sent."
                                );
                              }
                            }}
                          >
                            Mark Sent
                          </button>
                        )}

                        <button
                          onClick={() => downloadInvoicePdf(inv)}
                          style={{
                            ...actionButtonStyle,
                            backgroundColor: GOLD,
                            color: "#1e293b",
                          }}
                        >
                          Download PDF
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan="17"
                    style={{
                      textAlign: "center",
                      padding: "20px",
                      color: MUTED,
                    }}
                  >
                    No invoices found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

            <div style={{ marginTop: "15px" }}>{paginationControls}</div>

      {selectedChargeInvoice && (
  <div
    style={{
      position: "fixed",
      inset: 0,
      backgroundColor: "rgba(15,23,42,0.7)",
      zIndex: 9999,
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      padding: "20px",
    }}
  >
    <div
      style={{
        width: "100%",
        maxWidth: "520px",
        backgroundColor: WHITE,
        borderRadius: "18px",
        padding: "24px",
        border: `1px solid ${BORDER}`,
        boxShadow: "0 25px 60px rgba(0,0,0,0.25)",
      }}
    >
      <h2 style={{ marginTop: 0, color: ROYAL_BLUE }}>
        Invoice Charge Adjustments
      </h2>

      <p style={{ color: MUTED, marginTop: 0 }}>
        {selectedChargeInvoice.invoiceNumber}
      </p>

      <div style={{ display: "grid", gap: "10px", marginTop: "18px" }}>
        <label style={{ fontWeight: "bold", color: "#334155" }}>
          Customs Duty
        </label>
        <input
          type="number"
          value={chargeFormByInvoice[selectedChargeInvoice.invoiceNumber]?.customsDuty ?? 0}
          onChange={(e) =>
            handleChargeChange(selectedChargeInvoice.invoiceNumber, "customsDuty", e.target.value)
          }
          style={{ padding: "12px", borderRadius: "10px", border: `1px solid ${BORDER}` }}
        />

        <label style={{ fontWeight: "bold", color: "#334155" }}>
          GCT
        </label>
        <input
          type="number"
          value={chargeFormByInvoice[selectedChargeInvoice.invoiceNumber]?.gct ?? 0}
          onChange={(e) =>
            handleChargeChange(selectedChargeInvoice.invoiceNumber, "gct", e.target.value)
          }
          style={{ padding: "12px", borderRadius: "10px", border: `1px solid ${BORDER}` }}
        />

        <label style={{ fontWeight: "bold", color: "#334155" }}>
          Processing Fee
        </label>
        <input
          type="number"
          value={chargeFormByInvoice[selectedChargeInvoice.invoiceNumber]?.processingFee ?? 0}
          onChange={(e) =>
            handleChargeChange(selectedChargeInvoice.invoiceNumber, "processingFee", e.target.value)
          }
          style={{ padding: "12px", borderRadius: "10px", border: `1px solid ${BORDER}` }}
        />

        <label style={{ fontWeight: "bold", color: "#334155" }}>
  Delivery Fee
</label>
<input
  type="number"
  value={chargeFormByInvoice[selectedChargeInvoice.invoiceNumber]?.deliveryFee ?? 0}
  onChange={(e) =>
    handleChargeChange(selectedChargeInvoice.invoiceNumber, "deliveryFee", e.target.value)
  }
  style={{ padding: "12px", borderRadius: "10px", border: `1px solid ${BORDER}` }}
/>

<label style={{ fontWeight: "bold", color: "#334155" }}>
  Delivery Type
</label>
<select
  value={chargeFormByInvoice[selectedChargeInvoice.invoiceNumber]?.deliveryType ?? ""}
  onChange={(e) =>
    handleChargeChange(selectedChargeInvoice.invoiceNumber, "deliveryType", e.target.value)
  }
  style={{ padding: "12px", borderRadius: "10px", border: `1px solid ${BORDER}` }}
>
  <option value="">Select delivery type</option>
  <option value="Pickup">Pickup</option>
  <option value="Local Delivery">Local Delivery</option>
  <option value="Out of Town Delivery">Out of Town Delivery</option>
  <option value="Driver Delivery">Driver Delivery</option>
</select>

        <label style={{ fontWeight: "bold", color: "#334155" }}>
          Other Adjustment
        </label>
        <input
          type="number"
          value={chargeFormByInvoice[selectedChargeInvoice.invoiceNumber]?.otherAdjustment ?? 0}
          onChange={(e) =>
            handleChargeChange(selectedChargeInvoice.invoiceNumber, "otherAdjustment", e.target.value)
          }
          style={{ padding: "12px", borderRadius: "10px", border: `1px solid ${BORDER}` }}
        />

        <label style={{ fontWeight: "bold", color: "#334155" }}>
          Adjustment Note
        </label>
        <textarea
          rows="4"
          value={chargeFormByInvoice[selectedChargeInvoice.invoiceNumber]?.adjustmentNote ?? ""}
          onChange={(e) =>
            handleChargeChange(selectedChargeInvoice.invoiceNumber, "adjustmentNote", e.target.value)
          }
          style={{
            padding: "12px",
            borderRadius: "10px",
            border: `1px solid ${BORDER}`,
            resize: "vertical",
          }}
        />
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          gap: "10px",
          marginTop: "22px",
          flexWrap: "wrap",
        }}
      >
        <button
          onClick={() => setSelectedChargeInvoice(null)}
          style={{
            backgroundColor: "#64748b",
            color: WHITE,
            border: "none",
            padding: "10px 16px",
            borderRadius: "8px",
            cursor: "pointer",
            fontWeight: "bold",
          }}
        >
          Close
        </button>

        <button
          onClick={async () => {
            await saveInvoiceCharges(selectedChargeInvoice.invoiceNumber);
            setSelectedChargeInvoice(null);
          }}
          style={{
            backgroundColor: "#7c3aed",
            color: WHITE,
            border: "none",
            padding: "10px 16px",
            borderRadius: "8px",
            cursor: "pointer",
            fontWeight: "bold",
          }}
        >
          Save Charges
        </button>
      </div>
    </div>
  </div>
)}
    </div>
  );
}

export default Invoices;