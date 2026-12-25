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
          {["Business",...(data.ownerAccess ? ["Personal"] : [])].map(scope =>
            <button key={scope} type="button" aria-pressed={scope===portfolio}
              style={{...button,background:scope===portfolio?blue:"#52647a"}}
              disabled={busy||loading||scope===portfolio}
              onClick={()=>{setForm(null);setEditing(null);setRepayment(null);setSearch("");setNotice("");setData(null);setBatch(null);setPortfolio(scope);}}>
              {scope}
            </button>)}
        </div>
        <h2>{portfolio} balances</h2>
        <p>Statement balances are historical. Current amounts and available credit are shown separately. Updates do not post payments or change the ledger.</p>
        {personal&&data.ownerAccess&&<OwnerTools edge={data.edgeReview}/>}
        {!personal&&data.ownerAccess&&<p>Open Personal for salary planning and direct owner payments. Business Edge balance updates only record snapshots.</p>}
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
const monthLabels="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const privateFields={salary:"Net salary",extra:"Net overtime",remit:"Remittance received (JMD)",living:"Living costs excluding loans and cards",loan:"Unsecured instalment",payday:"Payday instalment",visa:"Classic payment",reserve:"Personal savings target",target:"Owner payment to Edge",minimum:"Edge minimum estimate",fees:"Estimated new card fees"};
const ownerURL="/api/debt-manager/owner-plan";
function salaryRows(p){
 const c=x=>Math.round(Number(x)*100);
 let balance=c(p.opening);
 return p.rows.map(m=>{
  const free=c(m.salary)+c(m.extra)+c(m.remit)-c(m.living)-c(m.loan)-c(m.payday)-c(m.visa);
  const interest=Number((BigInt(balance)*BigInt(c(p.rate))+5000n)/10000n);
  const due=balance+interest+c(m.fees);
  const pay=Math.min(c(m.target),due);
  const left=free-pay-c(m.reserve);
  const alert=[pay<Math.min(due,c(m.minimum))?"Below minimum":"",left<0?"Funding gap":"",due&&pay<=interest+c(m.fees)?"No reduction":""].filter(Boolean).join(" · ");
  balance=due-pay;
  return {free,interest,pay,left,balance,alert};
 });
}
function OwnerTools({edge}){
 const [doc,set]=useState(null),[busy,lock]=useState(false),[msg,say]=useState(""),[dirty,mark]=useState(false),[i,pick]=useState(0);
 const [receipt,R]=useState({day:"",amount:"",ref:"",confirm:false});
 useEffect(()=>{let ok=true;api.get(ownerURL).then(({data})=>{
 if(ok)set({...data,plan:data.plan||{opening:String(edge?.current??""),rate:String(edge?.monthlyRate??""),rows:monthLabels.map(()=>Object.fromEntries(Object.keys(privateFields).map(k=>[k,"0"])))}});
 }).catch(()=>{if(ok)say("Owner data unavailable. Check owner access and reload.")});return()=>{ok=false}},[edge]);
 if(!doc)return <p>{msg||"Loading owner tools…"}</p>;
 const p=doc.plan,edit=x=>{mark(true);set({...doc,plan:x});say("")};
 const change=(k,v)=>edit({...p,rows:p.rows.map((m,j)=>i===j?{...m,[k]:v}:m)});
 const valid=[p.opening,p.rate,...p.rows.flatMap(Object.values)].every(x=>/^\d{1,8}(\.\d{1,2})?$/.test(x))&&Number(p.rate)<=100;
 const rows=valid?salaryRows(p):[];
 const clearance=rows.findIndex((r,j)=>r.balance===0&&rows.slice(j).every(v=>v.balance===0));
 const fmt=v=>money(v/100);
 const input=(label,value,fn)=><label key={label}>{label}<input style={{display:"block",width:"100%",padding:8}} type="number" min="0" step="0.01" value={value} onChange={e=>fn(e.target.value)}/></label>;
 async function submit(post){
 if(busy)return;
 if(post&&!window.confirm("Post a real JMD "+receipt.amount+" owner contribution for "+receipt.day+"? Debit 2200 and credit 3010. No bank transfer."))return;
 lock(true);say("");
 try{
 if(post){
 const {data}=await api.post(ownerURL+"/paid",{...receipt,ledger:doc.ledger});
 set({...doc,ledger:null,receipts:[{...receipt,journal:data.journal},...doc.receipts]});
 R({day:"",amount:"",ref:"",confirm:false});say("Posted "+data.journal+". Refresh and verify the bank balance before another entry.");
 }else{
 const {data}=await api.put(ownerURL,{revision:doc.revision,plan:p});
 set({...doc,revision:data.revision});mark(false);say("Private plan saved. No accounting changes.");
 }
 }catch(e){say(e.response?.data?.message||"Unable to confirm. Refresh and review before retrying.")}finally{lock(false)}
 }
 return <section style={{...panel,borderTop:"4px solid #007e76",marginTop:16}}>
 <h2>Owner finance · 2027</h2>
 <p>Private planning · JMD. Review all zero defaults. Starting debt is an estimate until year end. Save before switching tabs.</p>
 <fieldset disabled={busy} style={{border:0,padding:0}}>
 <div style={grid}>{input("Opening Edge debt",p.opening,v=>edit({...p,opening:v}))}{input("Monthly interest (%)",p.rate,v=>edit({...p,rate:v}))}
 <label>Month<select value={i} onChange={e=>pick(+e.target.value)}>{monthLabels.map((n,j)=><option key={n} value={j}>{n} 2027</option>)}</select></label></div>
 <div style={{...grid,marginBlock:15}}>{Object.entries(privateFields).map(([k,l])=>input(l,p.rows[i][k],v=>change(k,v)))}</div>
 <button style={button} onClick={()=>{if(window.confirm("Replace all later months with this month? Remittances and fees stay separate. Payday stops after March."))edit({...p,rows:p.rows.map((m,j)=>j<=i?m:{...p.rows[i],remit:m.remit,fees:m.fees,payday:j>=3?"0":p.rows[i].payday})})}}>Repeat through December</button>{" "}
 <button style={button} disabled={!valid||!dirty} onClick={()=>submit(false)}>Save private plan</button> {dirty?"Unsaved":""}
 {!valid?<p>Complete amounts with up to two decimals. Check rate.</p>:<>
 <p>Fixed monthly rate, month-end payments, no purchases. Savings are set aside before calculating remaining cash. Negative values need funding. Verify each actual minimum.</p>
 <div style={{overflowX:"auto"}}><table style={{width:"100%",textAlign:"right",whiteSpace:"nowrap"}}><thead><tr>{["Month","Before savings & Edge","Interest","Owner payment","Cash left","Edge debt","Check"].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{rows.map((r,j)=><tr key={j} style={{background:i===j?"#dceeff":j%2?"#f3f7fb":"white",color:r.alert?"#9c3400":"#153657"}}><td><button onClick={()=>pick(j)}>{monthLabels[j]}</button></td>{["free","interest","pay","left","balance"].map(k=><td key={k}>{fmt(r[k])}</td>)}<td>{r.alert}</td></tr>)}</tbody></table></div>
 <p>Estimated clearance · {clearance<0?"Beyond 2027":monthLabels[clearance]+" 2027"} · December debt <b>{fmt(rows[11].balance)}</b> · Total payments {fmt(rows.reduce((a,r)=>a+r.pay,0))} · Interest {fmt(rows.reduce((a,r)=>a+r.interest,0))}</p>
 <details><summary>Transfer estimated payments and charges to Budgeting</summary><p>Only these monthly totals will be shared with finance users after you paste and save in Budgeting. Verify the opening balance matches.</p>
 <textarea readOnly onFocus={e=>e.target.select()} style={{width:"100%"}} value={JSON.stringify({edge27:p.opening,months:rows.map((r,j)=>[r.pay,(r.interest+Math.round(+p.rows[j].fees*100))])})}/></details></>}
 </fieldset>
 <hr/><h3>Direct owner payments · Business Edge</h3>
 <p>Ledger 2200 · {doc.ledger==null?"Refresh needed":money(doc.ledger)}. Bank reviews remain dated snapshots. Journal entries are visible to finance users.</p>
 <details><summary>Record a cleared personal payment</summary>
 <p>Only for an actual, unrecorded, non-reimbursable payment directly to the card. No business cash movement. Record bank charges separately. Use the bank transaction reference without personal account details.</p>
 <fieldset disabled={busy||doc.ledger==null}><div style={grid}>{["day","amount","ref"].map((k,j)=><label key={k}>{["Posted date","Amount JMD","Bank reference"][j]}<input type={j===0?"date":"text"} value={receipt[k]} onChange={e=>R({...receipt,[k]:e.target.value,confirm:false})}/></label>)}</div>
 <label><input type="checkbox" checked={receipt.confirm} onChange={e=>R({...receipt,confirm:e.target.checked})}/> I reconciled account 2200, checked for duplicates and confirmed this direct salary payment cleared. No reimbursement is due.</label>
 <p><button style={button} disabled={!receipt.confirm} onClick={()=>submit(true)}>Post debit 2200 / credit 3010</button></p></fieldset></details>
 <p role="status"><b>{msg}</b></p>
 {doc.receipts.map(r=><p key={r.journal}>{r.day} · {money(+r.amount)} · {r.ref} · {r.journal}</p>)}
 </section>
}
