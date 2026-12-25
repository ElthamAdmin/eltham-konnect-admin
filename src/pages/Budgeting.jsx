import { useEffect, useRef, useState } from "react";
import api from "../api";

const categories = [
  "Revenue", "Payroll", "Rent", "Utilities",
  "Marketing", "Freight", "Delivery", "Supplies",
  "Debt Repayment", "Tax Reserve", "Equipment", "Other",
];

const branches = [
  "All Branches",
  "Eltham Park Mainstore",
  "Brown's Town Square",
];

const currentMonth = () => {
  const parts = new Intl.DateTimeFormat(
    "en-CA",
    {
      timeZone: "America/Jamaica",
      year: "numeric",
      month: "2-digit",
    }
  ).formatToParts(new Date());

  return (
    parts.find((part) => part.type === "year").value +
    "-" +
    parts.find((part) => part.type === "month").value
  );
};

const money = (value) =>
  value === null || value === undefined
    ? "Not available"
    : `JMD ${Number(value).toLocaleString(
        "en-JM",
        {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }
      )}`;

const names27="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const setup27={cash:"Opening business cash",floor:"Minimum cash reserve",card:"Opening Business Edge debt"};
const fields27={sales:"Revenue target",fixed:"Fixed operating costs",variable:"Variable costs (% of revenue)",receipts:"Cash receipts",outflows:"Cash outflows except Edge payments",charges:"New Edge purchases",finance:"Edge interest and fees",payment:"Edge paid by business",ownerPayment:"Edge paid directly by owner"};
const endpoint27="/api/budgets/forecast/2027/EK-SP-2026";
const blank27=()=>({...Object.fromEntries(Object.keys(setup27).map(k=>[k,""])),months:names27.map(()=>Object.fromEntries(Object.keys(fields27).map(k=>[k,""])))});
function project27(input){
 const num=v=>v===""||v==null?null:Math.round(Number(v)*100);
 const has=(...values)=>values.every(Number.isSafeInteger);
 let cash=num(input.cash),card=num(input.card);
 const floor=num(input.floor);
 return input.months.map(m=>{
  const [sales,fixed,variable,receipts,outflows,charges,finance,payment]=["sales","fixed","variable","receipts","outflows","charges","finance","payment"].map(k=>num(m[k]));
  const costs=has(sales,fixed,variable)?fixed+Number((BigInt(sales)*BigInt(variable)+5000n)/10000n):null;
  const income=has(costs,sales)?sales-costs:null;
  const even=has(fixed,variable)&&variable<10000?Number((BigInt(fixed)*10000n+BigInt(9999-variable))/BigInt(10000-variable)):null;
  cash=has(cash,receipts,outflows,payment)?cash+receipts-outflows-payment:null;
  const owner=num(m.ownerPayment??"0");
  card=has(card,charges,finance,payment,owner)?card+charges+finance-payment-owner:null;
  const alerts=[];
  if(cash!=null&&cash<0)alerts.push("Cash shortfall");
  else if(has(cash,floor)&&cash<floor)alerts.push("Below reserve");
  if(income!=null&&income<0)alerts.push("Operating loss");
  if(card!=null&&card<0)alerts.push("Edge credit – check payment");
  if(variable===10000)alerts.push("Check margin");
  if(!has(cash,card,income,floor))alerts.push("Incomplete");
  return {sales,costs,income,even,cash,card,alerts};
 });
}
function Annual27({onMonth}){
 const [view,V]=useState(null),[inputs,I]=useState(null),[index,N]=useState(0);
 const [dirty,D]=useState(false),[busy,B]=useState(false),[msg,M]=useState(""),[err,E]=useState("");
 const [refresh,R]=useState(0),[open,O]=useState(false);
 useEffect(()=>{
   if(!open)return;
   let cancelled=false;
   B(true);E("");
   api.get(endpoint27).then(({data})=>{
     if(cancelled)return;
     if(!data.splitFunding){E("Deploy the updated planning backend first.");return;}
     V(data);I(data.inputs?{...data.inputs,months:data.inputs.months.map(m=>({ownerPayment:"0",...m}))}:blank27());D(false);
   }).catch(e=>{if(!cancelled)E(e.response?.data?.message||"Forecast unavailable. Check backend deployment.");})
   .finally(()=>{if(!cancelled)B(false);});
   return ()=>{cancelled=true;};
 },[open,refresh]);
 useEffect(()=>{
   if(!dirty)return;
   const ask=e=>{e.preventDefault();e.returnValue="";};
   window.addEventListener("beforeunload",ask);
   return ()=>window.removeEventListener("beforeunload",ask);
 },[dirty]);
 const update=x=>{I(x);D(true);M("");E("");};
 const save=async e=>{
   e.preventDefault();B(true);M("");E("");
   try{
    const {data}=await api.put(endpoint27,{revision:view.revision,inputs});
    V({...view,revision:data.revision});I(data.inputs);D(false);M("Forecast saved. No ledger or debt changes.");
   }catch(x){E(x.response?.data?.message||"Save not confirmed. Check before retrying.");}
   finally{B(false);}
 };
 const fmt=x=>x==null?"—":money(x/100).replace(/^JMD\s*/,"");
 const plan=inputs?project27(inputs):[];
 const total=k=>plan.every(x=>x[k]!=null)?plan.reduce((s,x)=>s+x[k],0):null;
 const ref=view?.reference;
 const field=(key,label,annual)=>(
  <label key={key}>{label}
   <input disabled={!view.canEdit||busy} type="number" min="0" max={key==="variable"?100:9999999999.99} step="0.01" placeholder="Unknown"
    value={annual?inputs[key]:inputs.months[index][key]} onChange={e=>{
      const value=e.target.value;
      if(value!==""&&!/^\d{1,10}(\.\d{0,2})?$/.test(value))return;
      if(key==="variable"&&Number(value)>100)return;
      update(annual?{...inputs,[key]:value}:{...inputs,months:inputs.months.map((m,i)=>i===index?{...m,[key]:value}:m)});
    }}/>
  </label>);
 const shown=view?.months[index];
 const signal=(g,expense)=>g.issue||(expense&&g.actual>g.planned?"Over budget":!expense&&g.actual<g.planned?"Below target":"Recorded");
 return <section style={{...panel,borderTop:"4px solid #0e7490"}}>
  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
   <h2 style={{margin:0}}>2027 financial plan · JMD</h2>
   <button type="button" disabled={busy} onClick={()=>{if(open&&dirty&&!window.confirm("Discard unsaved forecast changes?"))return;D(false);O(!open);M("");}}>{open?"Close plan":"Open 2027 plan"}</button>
  </div>
  {open&&<>
   <p>Eltham Konnect · EK-SP-2026 · January–December 2027. Separate from the account budgets below. Only administrators can save.</p>
   {busy&&<p role="status">Working…</p>}
   {err&&<p role="alert" style={errorStyle}>{err}</p>}
   <button disabled={busy} type="button" onClick={()=>{if(!dirty||window.confirm("Discard edits and refresh comparisons?")){M("");R(refresh+1);}}}>Refresh plan and ledger</button>
   {view&&inputs&&<>
    <div style={{...grid,marginTop:16}}>{[["Annual revenue",total("sales")],["Operating result",total("income")],["December cash",plan[11].cash],["December Edge debt",plan[11].card==null?null:Math.max(0,plan[11].card)]].map(([k,v])=><div style={{padding:14,background:"#eef5ff",borderRadius:9}} key={k}>{k}<div style={{color:"#103b79",fontWeight:700,fontSize:19}}>{fmt(v)}</div></div>)}</div>
    <p><strong>January 2028 review</strong> · {plan[11].card==null?"Complete the card forecast first.":plan[11].card>0?"Projected debt remains.":"No projected Edge debt."} {plan[11].cash!=null&&inputs.floor!==""?(plan[11].cash>=Number(inputs.floor)*100?"Reserve target met in December.":"December reserve shortfall."):"Reserve status unknown."} No automatic LLC activation.</p>
    <form onSubmit={save}>
     <fieldset disabled={busy}>
      <h3>Opening figures · January 1</h3>
      {view.canEdit&&<details><summary>Import owner-funded Edge estimates</summary>
      <p>Paste the payment schedule from Debt Manager → Personal. This sets all 12 business payments and purchases to zero, replaces owner targets and finance charges, and leaves the opening debt unchanged. Enter your verified January balance separately.</p>
      <button type="button" onClick={()=>{
        const text=window.prompt("Paste the 2027 Edge schedule. Review before saving.");
        if(!text)return;
        try{
         const x=JSON.parse(text);
         if(!/^\d{1,8}(\.\d{1,2})?$/.test(x.edge27)||!Array.isArray(x.months)||x.months.length!==12||!x.months.every(r=>Array.isArray(r)&&r.length===2&&r.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999999)))throw Error();
         if(inputs.card!==""&&+inputs.card!==+x.edge27){E("Opening debt differs. Recalculate the private schedule first.");return;}
         if(window.confirm("Replace all Edge assumptions using starting debt JMD "+x.edge27+"? This will change the draft only."))update({...inputs,months:inputs.months.map((m,j)=>({...m,charges:"0",payment:"0",ownerPayment:(x.months[j][0]/100).toFixed(2),finance:(x.months[j][1]/100).toFixed(2)}))});
        }catch{E("Invalid schedule. Copy only the Edge export.");}
      }}>Paste salary-funded schedule</button></details>}
      <p>Business Edge reference · {ref?.date?money(ref.statement)+" statement on "+ref.date:"No statement"} · {ref?.current!=null?money(ref.current)+" owed on "+ref.asOf:"Current debt unknown"}. Verify opening figures separately.</p>
      <div style={grid}>{Object.entries(setup27).map(([k,l])=>field(k,l,true))}</div>
      <label>Forecast month<select value={index} onChange={e=>N(Number(e.target.value))}>{names27.map((n,i)=><option key={n} value={i}>{n} 2027</option>)}</select></label>
      <p>Leave unknown amounts blank. Enter 0 only for confirmed zeros. A missing cash or card input stops that forecast from rolling forward.</p>
      <div style={grid}>{Object.entries(fields27).map(([k,l])=>field(k,l,false))}</div>
      <p>Operating result uses revenue less fixed and variable costs before finance and tax. Break-even uses fixed costs divided by the contribution margin. Only business-funded Edge payments reduce cash. Both payment sources reduce debt. Existing targets remain business-funded until you change them. Count each cash movement once. Enter purchases and finance charges separately for the card.</p>
      {view.canEdit&&<div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}>
       <button type="button" disabled={index===11} onClick={()=>{if(window.confirm("Copy this month into blank fields only for all remaining months?"))update({...inputs,months:inputs.months.map((m,i)=>i<=index?m:Object.fromEntries(Object.entries(m).map(([k,v])=>[k,v===""?inputs.months[index][k]:v])))})}}>Fill later blanks</button>
       <button type="submit" disabled={!dirty}>Save 2027 forecast</button>
       {dirty&&<b>Unsaved edits</b>}
      </div>}
     </fieldset>
    </form>
    {msg&&<p role="status">{msg}</p>}
    <h3>Monthly forecast · JMD</h3>
    <div style={{overflowX:"auto"}}><table><thead><tr>{["Month","Revenue","Costs","Operating result","Break-even sales","Closing cash","Edge debt","Business paid","Owner paid","Alerts"].map(k=><th key={k}>{k}</th>)}</tr></thead>
     <tbody>{plan.map((p,i)=><tr key={i} style={{background:index===i?"#edf6ff":"white"}}><td><button type="button" onClick={()=>N(i)}>{names27[i]}</button></td>
      {[p.sales,p.costs,p.income,p.even,p.cash,p.card==null?null:Math.max(0,p.card),...["payment","ownerPayment"].map(k=>inputs.months[i][k]===""?null:Math.round(Number(inputs.months[i][k])*100))].map((v,j)=><td key={j} style={{color:v<0?"#ae2020":"#172b48"}}>{fmt(v)}</td>)}
      <td style={{color:"#92400e"}}>{p.alerts.join(" · ")||"—"}</td></tr>)}</tbody></table></div>
    <h3>{names27[index]} · monthly account plans versus recorded ledger activity</h3>
    <p>Only covered accounts are shown. Missing, unconfirmed or overlapping entries prevent an actual total. Refresh after changing account plans.</p>
    <div style={grid}>{[["Revenue",shown.sales,false],["Operating costs",shown.costs,true]].map(([k,g,expense])=><div key={k} style={panel}><strong>{k} · {signal(g,expense)}</strong><p>Account plans {money(g.planned)} · Recorded {money(g.actual)}</p>
      <p>Recorded minus account plans · {money(g.actual==null?null:g.actual-g.planned)}</p></div>)}</div>
    <button type="button" onClick={()=>onMonth(index)}>Show {names27[index]} account plans below</button>
   </>}
  </>}
 </section>
}

function Budgeting() {
  const [entities, setEntities] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [entityCode, setEntityCode] = useState("");
  const [month, setMonth] = useState(currentMonth());
  const [frequency, setFrequency] = useState("Monthly");
  const [unassigned, setUnassigned] = useState(false);
  const [report, setReport] = useState(null);
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const pending = useRef(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      api.get("/api/tax-center/entities"),
      api.get("/api/chart-of-accounts"),
    ])
      .then(([entityResponse, accountResponse]) => {
        if (!active) return;

        const rows = entityResponse.data.data || [];
        setEntities(rows);
        setAccounts(accountResponse.data.data || []);

        const eligible = rows.filter(
          (entity) =>
            entity.lifecycleStatus === "Active" &&
            !entity.effectiveTo
        );

        if (eligible.length === 1) {
          setEntityCode(eligible[0].entityCode);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              "Could not load business and account options."
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setReport(null);
    setError("");

    if (
      (!entityCode && !unassigned) ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ) {
      setLoading(false);
      return;
    }

    setLoading(true);

    api.get("/api/budgets", {
      params: {
        entityCode,
        unassigned,
        budgetYear: Number(month.slice(0, 4)),
        budgetMonth: Number(month.slice(5, 7)),
        frequency,
      },
    })
      .then((response) => {
        if (active) setReport(response.data);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              "Could not load budgets."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    entityCode,
    month,
    frequency,
    unassigned,
    revision,
  ]);

  useEffect(() => {
    setForm(null);
    setEditing("");
    setMessage("");
  }, [entityCode, month, frequency, unassigned]);

  const openForm = (budget = null) => {
    setError("");
    setMessage("");
    setEditing(budget?.budgetNumber || "");

    setForm({
      budgetName: budget?.budgetName || "",

      startMonth: budget
        ? `${budget.budgetYear}-${String(
            budget.budgetMonth
          ).padStart(2, "0")}`
        : month,

      frequency: budget?.frequency || frequency,
      category: budget?.category || "Payroll",
      branch: budget?.branch || "All Branches",
      costCenter: "General",
      budgetType: budget?.budgetType || "Operating",
      linkedChartAccountCode:
        budget?.linkedChartAccountCode || "",
      plannedAmount: budget?.plannedAmount ?? "",
      notes: budget?.notes || "",
    });
  };

  const change = (field, value) =>
    setForm((previous) => ({
      ...previous,
      [field]: value,

      ...(field === "budgetType"
        ? {
            linkedChartAccountCode: "",
            ...(value === "Revenue"
              ? { category: "Revenue" }
              : previous.category === "Revenue"
                ? { category: "Other" }
                : {}),
          }
        : {}),
    }));

  const save = async (event) => {
    event.preventDefault();

    if (pending.current) return;

    if (!entityCode) {
      setError(
        "Select the business that owns this budget."
      );
      return;
    }

    pending.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const payload = {
        ...form,
        entityCode,
        currency: "JMD",
        budgetYear: Number(
          form.startMonth.slice(0, 4)
        ),
        budgetMonth: Number(
          form.startMonth.slice(5, 7)
        ),
      };

      delete payload.startMonth;

      const response = editing
        ? await api.patch(
            `/api/budgets/${encodeURIComponent(editing)}`,
            payload
          )
        : await api.post(
            "/api/budgets",
            payload
          );

      setMessage(response.data.message);
      setForm(null);
      setEditing("");
      setRevision((value) => value + 1);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          "Could not save the budget plan."
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const rows = report?.data || [];

  const revenue = rows.filter(
    (budget) => budget.budgetType === "Revenue"
  );

  const operating = rows.filter(
    (budget) => budget.budgetType === "Operating"
  );

  const planning = rows.filter(
    (budget) =>
      !["Revenue", "Operating"].includes(
        budget.budgetType
      )
  );

  const accountOptions = accounts.filter(
    (account) =>
      account.status === "Active" &&
      (
        form?.budgetType === "Revenue"
          ? account.accountCategory === "Revenue"
          : ["Expense", "Cost of Sales"].includes(
              account.accountCategory
            )
      )
  );

  const renderRows = (items, title) => (
    <section style={panel}>
      <h2>{title}</h2>

      <div style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Plan / scope</th>
              <th>Account</th>
              <th>Planned</th>
              <th>Recorded actual</th>
              <th>Variance</th>
              <th>Comparison / findings</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>
            {items.map((budget) => (
              <tr key={budget.budgetNumber}>
                <td>
                  <strong>
                    {budget.budgetName}
                  </strong>
                  <div>{budget.budgetNumber}</div>
                  <div>
                    {budget.entityCode ||
                      "Business unassigned"}
                  </div>
                  <div>
                    {budget.periodStart} to{" "}
                    {budget.periodEnd}
                  </div>
                  <div>{budget.branch}</div>
                  <div>
                    {budget.category} /{" "}
                    {budget.budgetType}
                  </div>
                </td>

                <td>
                  {budget.linkedChartAccountCode
                    ? `${budget.linkedChartAccountCode} — ${budget.linkedChartAccountName || ""}`
                    : "Not mapped"}
                </td>

                <td>
                  {budget.currency === "JMD"
                    ? money(budget.plannedAmount)
                    : `${Number(budget.plannedAmount).toLocaleString()} — currency unconfirmed`}
                </td>

                <td>
                  {money(budget.actualAmount)}
                </td>

                <td>
                  {money(budget.variance)}
                  <div>
                    {budget.variancePercent === null
                      ? "Percentage not available"
                      : `${budget.variancePercent}%`}
                  </div>
                </td>

                <td>
                  <strong>
                    {budget.comparisonStatus}
                  </strong>

                  <p>
                    {budget.comparisonNote}
                  </p>

                  {budget.overlapWarning && (
                    <p style={{ color: "#92400e" }}>
                      Another displayed budget
                      overlaps this account and
                      period. Do not add their
                      actuals together.
                    </p>
                  )}

                  <div>
                    Ledger rows:{" "}
                    {budget.ledgerRowCount}
                  </div>

                  {budget.notes && (
                    <p>{budget.notes}</p>
                  )}
                </td>

                <td>
                  {budget.status === "Active" ? (
                    <button
                      type="button"
                      disabled={busy || !entityCode}
                      onClick={() =>
                        openForm(budget)
                      }
                    >
                      {budget.entityCode
                        ? "Edit plan"
                        : "Review and assign"}
                    </button>
                  ) : (
                    "Closed"
                  )}
                </td>
              </tr>
            ))}

            {!items.length && (
              <tr>
                <td colSpan={7}>
                  No plans in this group.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <main className="ek-budgeting">
      <style>{`
        .ek-budgeting h1,
        .ek-budgeting h2 { color:#0b3d91; }
        .ek-budgeting label {
          display:flex; flex-direction:column;
          gap:6px; font-size:13px; font-weight:600;
        }
        .ek-budgeting input,
        .ek-budgeting select,
        .ek-budgeting textarea {
          padding:10px; border:1px solid #cbd5e1;
          border-radius:8px; box-sizing:border-box;
          width:100%; background:white; color:#1e293b;
        }
        .ek-budgeting button {
          padding:9px 13px; background:#0b3d91;
          color:white; border:0; border-radius:8px;
          cursor:pointer; font-weight:700;
        }
        .ek-budgeting button:disabled {
          opacity:.5; cursor:default;
        }
        .ek-budgeting table {
          width:100%; border-collapse:collapse;
          min-width:1100px;
        }
        .ek-budgeting th,
        .ek-budgeting td {
          border:1px solid #dbe3ef;
          padding:10px; text-align:left;
          vertical-align:top;
        }
        .ek-budgeting th { background:#eef4ff; }
        .ek-budgeting fieldset {
          border:0; padding:0; margin:0; min-width:0;
        }
      `}</style>

      <h1>Budgeting</h1>

      <p>
        Plan income and costs, then compare with
        recorded JMD ledger activity. A budget
        does not create an expense, salary, or
        payment.
      </p>

      <section style={panel}>
        <div style={grid}>
          <label>
            Business
            <select
              value={entityCode}
              disabled={busy}
              onChange={(event) =>
                setEntityCode(event.target.value)
              }
            >
              <option value="">
                Select business
              </option>

              {entities.map((entity) => (
                <option
                  key={entity.entityCode}
                  value={entity.entityCode}
                >
                  {entity.legalName} —{" "}
                  {entity.entityCode}
                </option>
              ))}
            </select>
          </label>

          <label>
            Starting month
            <input
              type="month"
              value={month}
              disabled={busy}
              onChange={(event) =>
                setMonth(event.target.value)
              }
            />
          </label>

          <label>
            Planning period
            <select
              value={frequency}
              disabled={busy}
              onChange={(event) =>
                setFrequency(event.target.value)
              }
            >
              <option value="Monthly">
                One month
              </option>
              <option value="Quarterly">
                Three months from starting month
              </option>
              <option value="Yearly">
                Twelve months from starting month
              </option>
            </select>
          </label>
        </div>

        <label style={checkStyle}>
          <input
            type="checkbox"
            style={{ width: "auto" }}
            checked={unassigned}
            disabled={busy}
            onChange={(event) =>
              setUnassigned(event.target.checked)
            }
          />
          Review older budgets without a business
        </label>

        <div style={row}>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() =>
              setRevision((value) => value + 1)
            }
          >
            Refresh
          </button>

          <button
            type="button"
            disabled={
              busy ||
              !entityCode ||
              unassigned
            }
            onClick={() => openForm()}
          >
            + Add budget plan
          </button>
        </div>

        <p>
          General covers the account across cost
          centers. A specific branch comparison is
          unavailable when ledger rows lack branch
          attribution.
        </p>
      </section>

      {entityCode==="EK-SP-2026"&&!unassigned&&<Annual27 onMonth={i=>{if(!form||window.confirm("Close the account plan editor?")){setForm(null);setMonth("2027-"+String(i+1).padStart(2,"0"));setFrequency("Monthly");setRevision(v=>v+1);}}}/>}
      <div style={{ ...panel, background: "#fff7ed" }}>
        <strong>
          Incomplete records are not savings.
        </strong>
        <p>
          {report?.notice ||
            "Record and reconcile missing business activity before using budget variances to assess staffing affordability."}
        </p>
      </div>

      {error && (
        <p role="alert" style={errorStyle}>
          {error}
        </p>
      )}

      {message && (
        <p role="status" style={successStyle}>
          {message}
        </p>
      )}

      {form && (
        <form onSubmit={save} style={panel}>
          <h2>
            {editing ? "Edit budget plan" : "New budget plan"}
          </h2>

          <p>
            Saving assigns this plan to{" "}
            <strong>{entityCode}</strong>.
            It does not change ledger records.
            Older budget currency is confirmed as
            JMD only when you save this review.
          </p>

          <fieldset disabled={busy}>
            <div style={grid}>
              <label>
                Budget name
                <input
                  required
                  value={form.budgetName}
                  onChange={(event) =>
                    change(
                      "budgetName",
                      event.target.value
                    )
                  }
                />
              </label>

              <label>
                Starting month
                <input
                  type="month"
                  required
                  value={form.startMonth}
                  onChange={(event) =>
                    change(
                      "startMonth",
                      event.target.value
                    )
                  }
                />
              </label>

              <label>
                Frequency
                <select
                  value={form.frequency}
                  onChange={(event) =>
                    change(
                      "frequency",
                      event.target.value
                    )
                  }
                >
                  <option>Monthly</option>
                  <option>Quarterly</option>
                  <option>Yearly</option>
                </select>
              </label>

              <label>
                Budget type
                <select
                  value={form.budgetType}
                  onChange={(event) =>
                    change(
                      "budgetType",
                      event.target.value
                    )
                  }
                >
                  <option>Operating</option>
                  <option>Revenue</option>
                  <option>Capital</option>
                  <option>Cash Flow</option>
                </select>
              </label>

              <label>
                Management category
                <select
                  value={form.category}
                  onChange={(event) =>
                    change(
                      "category",
                      event.target.value
                    )
                  }
                >
                  {categories.map((category) => (
                    <option key={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Branch
                <select
                  value={form.branch}
                  onChange={(event) =>
                    change(
                      "branch",
                      event.target.value
                    )
                  }
                >
                  {branches.map((branch) => (
                    <option key={branch}>
                      {branch}
                    </option>
                  ))}
                </select>
              </label>

              {["Operating", "Revenue"].includes(
                form.budgetType
              ) && (
                <label>
                  Specific ledger account
                  <select
                    required
                    value={
                      form.linkedChartAccountCode
                    }
                    onChange={(event) =>
                      change(
                        "linkedChartAccountCode",
                        event.target.value
                      )
                    }
                  >
                    <option value="">
                      Select account
                    </option>

                    {accountOptions.map((account) => (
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
              )}

              <label>
                Planned amount — JMD
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.plannedAmount}
                  onChange={(event) =>
                    change(
                      "plannedAmount",
                      event.target.value
                    )
                  }
                />
              </label>
            </div>

            <label>
              Assumptions / notes
              <textarea
                value={form.notes}
                onChange={(event) =>
                  change(
                    "notes",
                    event.target.value
                  )
                }
              />
            </label>

            <p>
              Operating variance = plan minus
              recorded expense. Revenue variance =
              recorded revenue minus plan. These
              amounts are not cash balances.
            </p>

            <div style={row}>
              <button type="submit">
                {busy ? "Saving…" : "Save plan"}
              </button>

              <button
                type="button"
                onClick={() => setForm(null)}
              >
                Cancel
              </button>
            </div>
          </fieldset>
        </form>
      )}

      {loading ? (
        <p role="status">Loading budget comparisons…</p>
      ) : report ? (
        <>
          <p>
            Plans: {report.summary.totalBudgets}
            {" · "}
            Recorded comparisons:{" "}
            {report.summary.comparedCount}
            {" · "}
            No ledger activity:{" "}
            {report.summary.noActivityCount}
            {" · "}
            Unavailable:{" "}
            {report.summary.unavailableCount}
          </p>

          {renderRows(revenue, "Revenue targets")}
          {renderRows(operating, "Operating costs")}
          {renderRows(
            planning,
            "Capital and cash-flow plans"
          )}
        </>
      ) : (
        <p>Select a business and planning period.</p>
      )}
    </main>
  );
}

const panel = {
  background: "white",
  border: "1px solid #dbe3ef",
  borderRadius: 12,
  padding: 18,
  marginBottom: 16,
};

const grid = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fit, minmax(220px, 1fr))",
  gap: 14,
  marginBottom: 14,
};

const row = {
  display: "flex",
  gap: 10,
  flexWrap: "wrap",
  marginTop: 14,
};

const checkStyle = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
};

const errorStyle = {
  ...panel,
  color: "#991b1b",
  background: "#fef2f2",
};

const successStyle = {
  ...panel,
  color: "#166534",
  background: "#f0fdf4",
};

export default Budgeting;