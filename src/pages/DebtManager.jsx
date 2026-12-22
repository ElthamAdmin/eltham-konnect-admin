import { useEffect, useRef, useState } from "react";
import api from "../api";

const blue = "#0B3D91";

const panel = {
  background: "white",
  border: "1px solid #dbe3ef",
  borderRadius: 12,
  padding: 18,
  marginBottom: 18,
};

const grid = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fit,minmax(210px,1fr))",
  gap: 12,
};

const control = {
  width: "100%",
  padding: 9,
  boxSizing: "border-box",
  border: "1px solid #cbd5e1",
  borderRadius: 6,
};

const button = {
  padding: "9px 12px",
  background: blue,
  color: "white",
  border: 0,
  borderRadius: 6,
  cursor: "pointer",
  margin: "8px 8px 0 0",
};

const cell = {
  padding: 9,
  border: "1px solid #dbe3ef",
  textAlign: "left",
};

const types = [
  "Loan",
  "Credit Card",
  "Vehicle Loan",
  "Equipment Financing",
  "Business Expansion",
  "Other",
];

const editable = [
  "debtName",
  "debtType",
  "lenderName",
  "startingBalance",
  "currentBalance",
  "monthlyPayment",
  "interestRate",
  "dueDay",
  "startDate",
  "targetPayoffDate",
  "notes",
  "status",
  "currency",
  "entityCode",
  "liabilityAccountCode",
  "interestAccountCode",
];

const blankDebt = () =>
  Object.fromEntries(
    editable.map((key) => [
      key,
      key === "debtType"
        ? "Loan"
        : key === "status"
          ? "Active"
          : "",
    ])
  );

const today = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Jamaica",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  return ["year", "month", "day"]
    .map((key) => parts.find((part) => part.type === key).value)
    .join("-");
};

const money = (value, currency = "JMD") =>
  value === null ||
  value === undefined ||
  value === "" ||
  !Number.isFinite(Number(value))
    ? "Not available"
    : `${currency} ${Number(value).toLocaleString(
        undefined,
        {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }
      )}`;

const labels = {
  debtName: "Debt name",
  lenderName: "Lender",
  startingBalance: "Starting recorded principal",
  currentBalance:
    "Current recorded principal (blank uses starting)",
  monthlyPayment: "Planned monthly payment",
  interestRate: "Annual interest rate % (reference only)",
  dueDay: "Due day (1–31)",
  startDate: "Start date",
  targetPayoffDate: "Target payoff date",
};

const reviewLabels={
 asOf:"Balance review date",current:"Current amount owed",statementDate:"Statement closing date",
 statement:"Statement balance",limit:"Credit limit",available:"Available credit",credit:"Credit in your favour",
 payment:"Minimum or instalment",due:"Payment due date",end:"Final instalment date",
 apr:"Annual rate (%)",monthlyRate:"Monthly rate (%)",interest:"Statement interest",fees:"Other statement charges"
};
const dateFields=["asOf","statementDate","end","due"];
const rates=["apr","monthlyRate"];
function projection(v){
 if(v.current==null)return "Enter current debt for a projection.";
 if(v.current===0)return "Paid off as reported";
 if(!v.payment)return "Payment amount missing";
 const r=v.monthlyRate!=null?v.monthlyRate/100:v.apr!=null?v.apr/1200:null;
 if(r==null)return "Before interest and fees: "+Math.ceil(v.current/v.payment)+" instalments at the stated payment.";
 if(v.payment<=v.current*r)return "Payment does not cover estimated interest.";
 let n=0,b=v.current;
 while(b>0&&n<600){b=Math.round((b*(1+r)-v.payment)*100)/100;n++;}
 return b>0?"Over 600 estimated payments":n+" estimated fixed monthly payments. Assumes no new charges or fees.";
}
function BalanceCard({d,canReview,save,busy}){
 const history=d.balanceReviews||[], v=history.at(-1)||{},prior=history.at(-2);
 const [editingNow,setEditingNow]=useState(false);
 const old=d.statementReviews?.at(-1);
 const initial=history.length?v:{statementDate:old?.asOf,statement:old?.amount};
 const remaining=v.current===0?"Paid off":v.current!=null?money(v.current):"Current debt unknown";
 return <article style={{...panel,background:"#f7faff",minWidth:0}}>
  <strong>{d.debtName}</strong>
  <h3 style={{color:v.current===0?"#087353":blue}}>{remaining}</h3>
  {v.asOf&&<small>Reviewed {v.asOf}</small>}
  {Object.entries(reviewLabels).filter(([k])=>!["asOf","current"].includes(k)&&initial[k]!=null).map(([k,label])=>
   <div key={k} style={{display:"flex",justifyContent:"space-between",gap:12,borderBottom:"1px solid #dfe7f1",padding:"7px 0",flexWrap:"wrap"}}>
    <span>{k==="payment"&&v.current===0?"Prior statement minimum":label}</span>
    <strong>{dateFields.includes(k)?initial[k]:rates.includes(k)?initial[k]+"%":money(initial[k])}</strong>
   </div>)}
  {v.current!=null&&prior?.current!=null&&<p>Change since previous review · {money(v.current-prior.current)}</p>}
  {v.current!==0&&v.due&&<p>Check payment status by {v.due}. No automatic payment.</p>}
  <p>{projection(v)}</p>
  {canReview&&!d.conflict&&<button style={button} disabled={busy} onClick={()=>setEditingNow(!editingNow)}>{editingNow?"Cancel":"Update balances"}</button>}
  {editingNow&&<form onSubmit={event=>{
    event.preventDefault();
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    if(window.confirm("Save this review for "+d.debtName+"? No ledger posting."))save({...fields,id:d.debtNumber,version:history.length});
  }}>
    <p>JMD amounts. Leave unknown values blank. Check every carried-forward field before saving.</p>
    {Object.entries(reviewLabels).map(([k,label])=><label key={k} style={{display:"block",marginBottom:8}}>{label}
      <input name={k} style={control} type={dateFields.includes(k)?"date":"number"} required={k==="asOf"}
       min={k==="asOf"?v.asOf:dateFields.includes(k)?undefined:0} step={dateFields.includes(k)?undefined:rates.includes(k)?"0.00001":"0.01"} defaultValue={initial[k]??""}/>
    </label>)}
    <button disabled={busy} style={button}>Save review</button>
  </form>}
  <details style={{marginTop:12}}><summary>Balance and statement history</summary>
    {history.slice().reverse().map((x,i)=><p key={i}>{x.asOf} · Owed {money(x.current)} · Credit {money(x.credit)}</p>)}
    {(d.statementReviews||[]).slice().reverse().map((x,i)=><p key={i}>Statement {x.asOf} · {money(x.amount)}</p>)}
  </details>
 </article>;
}

function DebtManager() {
  const [batch,setBatch]=useState(null);
  const [portfolio,setPortfolio]=useState("Business");
  const personal=portfolio==="Personal";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [repayment, setRepayment] = useState(null);
  const [search, setSearch] = useState("");

  const lock = useRef(false);
  const creationId = useRef("");

  const load = async () => {
    setLoading(true);

    try {
      const response = await api.get("/api/debt-manager",{params:{portfolio}});
      if(!response.data.data.balanceTracking||response.data.data.portfolio!==portfolio)throw new Error("Update backend first");
      setData(response.data.data);
    } catch (failure) {
      setData(null);

      setError(
        failure?.response?.data?.message ||
          "Could not load Debt Manager."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [portfolio]);

  const mutate = async (operation) => {
    if (lock.current) return;

    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      await operation();
    } catch (failure) {
      setError(
        failure?.response?.data?.message ||
          "Completion could not be confirmed. Refresh and inspect history before retrying with the same reference."
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const openDebt = (debt = null) => {
    setRepayment(null);
    setEditing(debt);
    creationId.current = crypto.randomUUID();

    setForm(
      debt
        ? Object.fromEntries(
            editable.map((key) => [
              key,
              debt[key] ?? "",
            ])
          )
        : blankDebt()
    );
  };

  const saveDebt = (event) => {
    event.preventDefault();

    mutate(async () => {
      const payload = {
        ...form,
        ...(
          !editing
            ? { requestId: creationId.current }
            : {}
        ),
      };

      if (editing) {
        await api.put(
          `/api/debt-manager/${encodeURIComponent(
            editing.debtNumber
          )}`,
          payload
        );
      } else {
        await api.post("/api/debt-manager", payload);
      }

      setForm(null);
      setEditing(null);

      setNotice(
        "Debt details saved. No opening accounting journal was created."
      );

      await load();
    });
  };

  const openPayment = (debt, mode) => {
    setForm(null);

    setRepayment({
      debtNumber: debt.debtNumber,
      debtName: debt.debtName,
      mode,
      principalAmount: "",
      interestAmount: "0",
      paymentDate: today(),
      accountNumber: "",
      paymentReference: "",
      journalEntryNumber: "",
      notes: "",
      confirmNewPosting: false,
      confirmNotAlreadyTracked: false,
    });
  };

  const savePayment = (event) => {
    event.preventDefault();

    mutate(async () => {
      const response = await api.post(
        `/api/debt-manager/${encodeURIComponent(
          repayment.debtNumber
        )}/payments`,
        repayment
      );

      setNotice(
        `${response.data.message} Journal: ` +
          response.data.data.payment.journalEntryNumber
      );

      setRepayment(null);
      await load();
    });
  };

  const updateForm = (event) =>
    setForm((previous) => ({
      ...previous,
      [event.target.name]: event.target.value,
    }));

  const updatePayment = (event) =>
    setRepayment((previous) => ({
      ...previous,
      [event.target.name]:
        event.target.type === "checkbox"
          ? event.target.checked
          : event.target.value,
    }));

  const matches = (record) =>
    [
      record.debtNumber,
      record.debtName,
      record.lenderName,
      record.paymentReference,
      record.journalEntryNumber,
    ]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase());

  const debts = data?.debts || [];
  const payments = data?.payments || [];

  const trackers=debts.filter(d=>d.trackerOnly);
  const known=trackers.filter(d=>!d.conflict&&d.balanceReviews?.at(-1)?.current!=null);
  const currentTotal=known.length&&known.length===trackers.length?known.reduce((n,d)=>n+Math.round(100*d.balanceReviews.at(-1).current),0)/100:null;
  const saveReview=payload=>mutate(async()=>{
    await api.post("/api/debt-manager/balance-reviews",payload);
    setBatch(null);setNotice("Balance review saved. No accounting entry created.");await load();
  });
  const lockedBalances =
    editing &&
    payments.some(
      (payment) =>
        payment.debtNumber === editing.debtNumber
    );

  const lockedMapping =
    editing &&
    payments.some(
      (payment) =>
        payment.debtNumber === editing.debtNumber &&
        payment.journalEntryNumber
    );

  return (
    <div>
      <h1>Debt Manager</h1>

      {data?.statementTracking && <div style={panel}>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {["Business",...(data.canReview ? ["Personal"] : [])].map(scope =>
            <button key={scope} type="button" aria-pressed={scope===portfolio}
              style={{...button,background:scope===portfolio?blue:"#52647a"}}
              disabled={busy||loading||scope===portfolio}
              onClick={()=>{setForm(null);setEditing(null);setRepayment(null);setSearch("");setNotice("");setData(null);setBatch(null);setPortfolio(scope);}}>
              {scope}
            </button>)}
        </div>
        <h2>{portfolio} balances</h2>
        <p>Statement balances are historical. Current amounts and available credit are shown separately. Updates do not post payments or change the ledger.</p>
        {personal&&<p>Personal trackers are visible to all administrators.</p>}
        {data.canReview&&personal&&<details style={{...panel,background:"#f2f7ff"}}>
          <summary style={{cursor:"pointer"}}>Import initial balances</summary>
          <p>Choose the private EKOS JSON file for both tabs. Check all five accounts below before saving.</p>
          <input type="file" accept=".json" onChange={async event=>{
            setBatch(null);setError("");
            try{
              const file=event.target.files[0];
              if(!file||file.size>16000)throw Error();
              const contents=JSON.parse(await file.text());
              if(contents.format!=="EKOS-Debt-2"||!Array.isArray(contents.accounts)||contents.accounts.length!==5||contents.accounts.some(x=>!x||typeof x.name!=="string"||Object.values(x).some(y=>!["string","number"].includes(typeof y))))throw Error();
              setBatch(contents);
            }catch{setError("Choose the private EKOS balance file.");}
          }}/>
          {batch&&<>{batch.accounts.map(x=><p key={x.id}><strong>{x.name}</strong> · {Object.entries(reviewLabels).filter(([k])=>x[k]!=null).map(([k,l])=>l+" "+x[k]).join(" · ")}</p>)}
          <button disabled={busy||loading} style={button} onClick={()=>{if(window.confirm("Save reviews for all five accounts, including the personal payday loan?"))saveReview(batch);}}>Save five reviews</button></>}
        </details>}
        <p><strong>Current debt · {currentTotal===null?"Incomplete":money(currentTotal)}</strong> · {known.length} of {trackers.length} trackers reported. Credits are separate.</p>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,300px),1fr))",gap:12}}>
         {trackers.map(d=><BalanceCard key={d.debtNumber+"-"+(d.balanceReviews?.length||0)} d={d} canReview={data.canReview} busy={busy||loading} save={saveReview}/>)}
        </div>
      </div>}

      {error && (
        <div
          role="alert"
          style={{ ...panel, color: "#b91c1c" }}
        >
          {error}
        </div>
      )}

      {notice && (
        <div role="status" style={panel}>
          {notice}
        </div>
      )}

      {!personal && <button
        disabled={busy || loading}
        style={button}
        onClick={() => openDebt()}
      >
        Add business debt
      </button>}

      <button
        disabled={busy || loading}
        style={button}
        onClick={() => {
          setError("");
          load();
        }}
      >
        Refresh
      </button>

      {loading && (
        <p role="status">Loading debt records…</p>
      )}

      {data && (
        <>
          {!personal && debts.length>trackers.length && <div style={{ ...grid, marginTop: 18 }}>
            {[
              [
                "Non-tracker current principal",
                data.summary.totalCurrentDebt,
              ],
              [
                "Non-tracker starting principal",
                data.summary.totalStartingDebt,
              ],
              [
                "Accounting-linked payments",
                data.summary.totalPaid,
              ],
              [
                "Planned monthly payments",
                data.summary.monthlyRequired,
              ],
            ].map(([label, value]) => (
              <div style={panel} key={label}>
                <strong>{label}</strong>
                <h2 style={{ color: blue }}>
                  {money(value)}
                </h2>
              </div>
            ))}
          </div>}

          {!!data.summary.unconfirmedDebtCount && (
            <p>
              {data.summary.unconfirmedDebtCount} debt(s)
              have unconfirmed currency. Combined debt
              totals are unavailable until reviewed.
            </p>
          )}

          {!!data.summary.legacyPaymentCount && (
            <p>
              {data.summary.legacyPaymentCount} historical
              payment(s) have no recorded journal link.
              They are excluded from accounting-linked
              payment totals. Do not link them again if
              already included in the tracker balance.
            </p>
          )}

          {form && (
            <form style={panel} onSubmit={saveDebt}>
              <h2>
                {editing ? "Edit Debt" : "Add Debt"}
              </h2>

              <div style={grid}>
                {Object.entries(labels).map(
                  ([key, label]) => (
                    <label key={key}>
                      {label}

                      <input
                        style={control}
                        name={key}
                        value={form[key]}
                        onChange={updateForm}
                        required={
                          key === "debtName" ||
                          key === "startingBalance"
                        }
                        readOnly={
                          lockedBalances &&
                          [
                            "startingBalance",
                            "currentBalance",
                          ].includes(key)
                        }
                        type={
                          key.endsWith("Date")
                            ? "date"
                            : [
                                "startingBalance",
                                "currentBalance",
                                "monthlyPayment",
                                "interestRate",
                                "dueDay",
                              ].includes(key)
                              ? "number"
                              : "text"
                        }
                        min={
                          [
                            "startingBalance",
                            "currentBalance",
                            "monthlyPayment",
                            "interestRate",
                          ].includes(key)
                            ? "0"
                            : key === "dueDay"
                              ? "1"
                              : undefined
                        }
                        max={
                          key === "dueDay"
                            ? "31"
                            : undefined
                        }
                        step={
                          key === "dueDay"
                            ? "1"
                            : "any"
                        }
                      />
                    </label>
                  )
                )}

                <label>
                  Debt type

                  <select
                    style={control}
                    name="debtType"
                    value={form.debtType}
                    onChange={updateForm}
                  >
                    {types.map((type) => (
                      <option key={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Confirmed debt currency

                  <select
                    required
                    disabled={lockedMapping}
                    style={control}
                    name="currency"
                    value={form.currency}
                    onChange={updateForm}
                  >
                    <option value="">
                      Confirm currency
                    </option>
                    <option value="JMD">JMD</option>
                  </select>
                </label>

                <label>
                  Business responsible

                  <select
                    required
                    disabled={lockedMapping}
                    style={control}
                    name="entityCode"
                    value={form.entityCode}
                    onChange={updateForm}
                  >
                    <option value="">
                      Select business
                    </option>

                    {data.entities.map((entity) => (
                      <option
                        key={entity.entityCode}
                        value={entity.entityCode}
                      >
                        {entity.entityCode} —{" "}
                        {entity.legalName}
                      </option>
                    ))}
                  </select>
                </label>

                {[
                  "liabilityAccountCode",
                  "interestAccountCode",
                ].map((key) => (
                  <label key={key}>
                    {key === "liabilityAccountCode"
                      ? "Liability ledger account"
                      : "Interest expense account (needed when interest is paid)"}

                    <select
                      required={
                        key === "liabilityAccountCode"
                      }
                      disabled={lockedMapping}
                      style={control}
                      name={key}
                      value={form[key]}
                      onChange={updateForm}
                    >
                      <option value="">
                        Select account
                      </option>

                      {data.chartAccounts
                        .filter((account) =>
                          key === "liabilityAccountCode"
                            ? account.accountCategory ===
                                "Liability" &&
                              account.normalBalance ===
                                "Credit"
                            : account.accountCategory ===
                                "Expense" &&
                              account.normalBalance ===
                                "Debit"
                        )
                        .map((account) => (
                          <option
                            key={account.accountCode}
                            value={account.accountCode}
                          >
                            {account.accountCode} —{" "}
                            {account.accountName}
                          </option>
                        ))}
                    </select>
                  </label>
                ))}

                <label>
                  Status

                  <select
                    style={control}
                    name="status"
                    value={form.status}
                    onChange={updateForm}
                  >
                    {[
                      "Active",
                      "Paused",
                      "Paid Off",
                    ].map((status) => (
                      <option key={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Notes

                  <textarea
                    style={control}
                    name="notes"
                    value={form.notes}
                    onChange={updateForm}
                  />
                </label>
              </div>

              <p>
                Review the recorded principal against
                the lender and liability ledger.
                Balances are locked after any
                repayment; accounting mappings are
                locked after an accounting-linked
                repayment.
              </p>

              <button style={button} disabled={busy}>
                Save Debt
              </button>

              <button
                style={button}
                type="button"
                disabled={busy}
                onClick={() => setForm(null)}
              >
                Cancel
              </button>
            </form>
          )}

          {repayment && (
            <form style={panel} onSubmit={savePayment}>
              <h2>
                {repayment.mode === "New"
                  ? "Record New Repayment"
                  : "Link Posted Repayment"}
                {" — "}
                {repayment.debtName}
              </h2>

              <p>
                {repayment.mode === "New"
                  ? "Use only after the real payment was made and only if it has not been posted elsewhere. This creates the journal and cashbook withdrawal."
                  : "This verifies the existing journal and ledger. It creates no new withdrawal or journal."}
              </p>

              <p>
                For linking, the journal reference
                must be exactly{" "}
                <strong>
                  {repayment.debtNumber}
                </strong>
                , with the same business and payment
                date.
              </p>

              <div style={grid}>
                {[
                  [
                    "principalAmount",
                    "Principal paid",
                    "number",
                  ],
                  [
                    "interestAmount",
                    "Interest paid",
                    "number",
                  ],
                  [
                    "paymentDate",
                    "Payment date",
                    "date",
                  ],
                  [
                    "paymentReference",
                    "Unique bank/cash payment reference",
                    "text",
                  ],
                ].map(([name, label, type]) => (
                  <label key={name}>
                    {label}

                    <input
                      style={control}
                      required
                      name={name}
                      type={type}
                      min={
                        type === "number"
                          ? "0"
                          : undefined
                      }
                      step={
                        type === "number"
                          ? "0.01"
                          : undefined
                      }
                      value={repayment[name]}
                      onChange={updatePayment}
                    />
                  </label>
                ))}

                <label>
                  Paying JMD bank/cash account

                  <select
                    required
                    style={control}
                    name="accountNumber"
                    value={repayment.accountNumber}
                    onChange={updatePayment}
                  >
                    <option value="">
                      Select paying account
                    </option>

                    {data.financialAccounts
                      .filter(
                        (account) =>
                          account.currency === "JMD" &&
                          account.linkedChartAccountCode
                      )
                      .map((account) => (
                        <option
                          key={account.accountNumber}
                          value={account.accountNumber}
                        >
                          {account.accountName} —{" "}
                          {account.accountNumber}
                        </option>
                      ))}
                  </select>
                </label>

                {repayment.mode === "Link" && (
                  <label>
                    Posted journal number

                    <input
                      required
                      style={control}
                      name="journalEntryNumber"
                      value={
                        repayment.journalEntryNumber
                      }
                      onChange={updatePayment}
                    />
                  </label>
                )}

                <label>
                  Notes

                  <textarea
                    style={control}
                    name="notes"
                    value={repayment.notes}
                    onChange={updatePayment}
                  />
                </label>
              </div>

              <p>
                Total repayment:{" "}
                <strong>
                  {money(
                    Number(
                      repayment.principalAmount || 0
                    ) +
                      Number(
                        repayment.interestAmount || 0
                      )
                  )}
                </strong>
              </p>

              <p>
                <label>
                  <input
                    required
                    type="checkbox"
                    name="confirmNotAlreadyTracked"
                    checked={
                      repayment.confirmNotAlreadyTracked
                    }
                    onChange={updatePayment}
                  />{" "}
                  I reviewed the current principal and
                  history. This payment has not
                  already reduced this tracker balance.
                </label>
              </p>

              {repayment.mode === "New" && (
                <p>
                  <label>
                    <input
                      required
                      type="checkbox"
                      name="confirmNewPosting"
                      checked={
                        repayment.confirmNewPosting
                      }
                      onChange={updatePayment}
                    />{" "}
                    This payment has not already been
                    posted in accounting.
                  </label>
                </p>
              )}

              <button style={button} disabled={busy}>
                {busy
                  ? "Processing…"
                  : repayment.mode === "New"
                    ? "Post Repayment & Update Debt"
                    : "Verify Journal & Link Repayment"}
              </button>

              <button
                type="button"
                style={button}
                disabled={busy}
                onClick={() => setRepayment(null)}
              >
                Cancel
              </button>

              <p>
                If completion is uncertain, refresh
                and inspect history. Retrying unchanged
                details with the same reference will
                not create another repayment.
              </p>
            </form>
          )}

          <input
            style={{
              ...control,
              marginBottom: 18,
            }}
            placeholder="Search debt, lender, reference or journal"
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
          />

          <Table
            title="Debt accounts · tracker figures may be outdated"
            headings={[
              "Debt",
              "Business / currency",
              "Recorded principal",
              "Monthly plan / due day",
              "Status",
              "Actions",
            ]}
            rows={debts.filter(matches).map((debt) => [
              <span>
                {debt.debtName}
                <br />
                {debt.debtNumber}
                <br />
                {debt.lenderName}
              </span>,

              `${debt.ownerLabel || debt.entityCode || "Not recorded"} / ${
                debt.currency || "Not confirmed"
              }`,

              money(
                debt.currentBalance,
                debt.currency ||
                  "Currency unconfirmed:"
              ),

              `${money(
                debt.monthlyPayment,
                debt.currency ||
                  "Currency unconfirmed:"
              )} / ${debt.dueDay || "—"}`,

              debt.trackerOnly?"Historical tracker":debt.status,

              debt.trackerOnly?"Balance tracking":<>
                <button
                  disabled={busy || loading}
                  style={button}
                  onClick={() => openDebt(debt)}
                >
                  Edit
                </button>

                {debt.status === "Active" &&
                  debt.currency === "JMD" && (
                    <>
                      <button
                        disabled={busy || loading}
                        style={button}
                        onClick={() =>
                          openPayment(debt, "New")
                        }
                      >
                        Record New Repayment
                      </button>

                      <button
                        disabled={busy || loading}
                        style={button}
                        onClick={() =>
                          openPayment(debt, "Link")
                        }
                      >
                        Link Posted Repayment
                      </button>
                    </>
                  )}
              </>,
            ])}
          />

          <Table
            title="Repayment history"
            headings={[
              "Debt / date",
              "Total",
              "Principal",
              "Interest",
              "Workflow / journal",
              "Payment reference / source",
            ]}
            rows={payments
              .filter(matches)
              .map((payment) => [
                `${payment.debtName} / ${
                  payment.paymentDate
                }`,

                money(
                  payment.amountPaid,
                  payment.currency ||
                    "Currency unrecorded:"
                ),

                money(
                  payment.principalAmount,
                  payment.currency ||
                    "Currency unrecorded:"
                ),

                money(
                  payment.interestAmount,
                  payment.currency ||
                    "Currency unrecorded:"
                ),

                `${
                  payment.mode ||
                  "Historical tracker record"
                } / ${
                  payment.journalEntryNumber ||
                  "No journal link recorded"
                }`,

                `${
                  payment.paymentReference || "—"
                } / ${payment.paidFrom || "—"}`,
              ])}
          />
        </>
      )}
    </div>
  );
}

function Table({ title, headings, rows }) {
  return (
    <div style={panel}>
      <h2 style={{ color: blue }}>{title}</h2>

      <div
        style={{
          overflowX: "auto",
          maxHeight: 500,
        }}
      >
        <table
          style={{
            borderCollapse: "collapse",
            width: "100%",
            minWidth: 900,
          }}
        >
          <thead>
            <tr>
              {headings.map((heading) => (
                <th key={heading} style={cell}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {rows.length ? (
              rows.map((row, index) => (
                <tr key={index}>
                  {row.map((value, column) => (
                    <td key={column} style={cell}>
                      {value}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td
                  style={cell}
                  colSpan={headings.length}
                >
                  No records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default DebtManager;