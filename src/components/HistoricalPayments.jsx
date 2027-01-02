import {useCallback, useEffect, useRef, useState} from "react";
import api from "../api";
import "./HistoricalPayments.css";

const path="/api/payroll/historical-payments";
const money=n=>"JMD "+Number(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const cents=v=>/^\d{1,9}(\.\d{1,2})?$/.test(String(v))?Math.round(Number(v)*100):NaN;
const when=t=>new Date(t).toLocaleString("en-GB",{timeZone:"America/Jamaica"});
const label={Hold:"Awaiting advice",Payroll:"Payroll review required",Expense:"Expense reviewed"};
const note="Assistance was intermittent. Requests could be declined without losing the agreed monthly amount. The attendance clock was also used for testing. Actual hours were unrecorded.";
function suggestion(r){
  const amount="(?:of\\s+)?(?:JMD\\s*|\\$\\s*)(\\d{1,3}(?:,\\d{3})+|\\d+)(\\.\\d{1,2})?(?![\\d,]|\\.\\d)";
  function find(key){
    const hits=Array.from((r.evidence||"").matchAll(new RegExp(key+"\\s+"+amount,"gi")));
    return hits.length===1?hits[0][1].replace(/,/g,"")+(hits[0][2]||""):null;
  }
  const base=find("stipend"),bonus=find("bonus");
  return base && bonus && cents(base)+cents(bonus)===cents(r.amount)?{base,bonus}:{base:"",bonus:""};
}
function initial(r){
  const d=r.events.at(-1)?.decision;
  const split=suggestion(r);
  return {
    base:d?.base!=null?String(d.base):split.base,bonus:d?.bonus!=null?String(d.bonus):split.bonus,
    note:d?.note||"",route:r.events.at(-1)?.action==="review" && d?.route==="Payroll"?"Payroll":"Hold",reviewer:"",reviewDay:"",advice:"",basis:"",
    baseCode:"",bonusCode:"",verified:false,noDuplicate:false
  };
}

function Review({row:r,accounts,today,save,busy}){
  const [f,set]=useState(()=>initial(r));
  const [editing,edit]=useState(false);
  const last=r.events.at(-1);
  const expense=f.route==="Expense";
  const change=(name,value)=>{
    set(s=>({...s,...(!["verified","noDuplicate"].includes(name)?{verified:false,noDuplicate:false}:{}),[name]:value}));
  };
  const field=name=>({value:f[name],onChange:e=>change(name,e.target.value)});
  const check=name=>({checked:f[name],onChange:e=>change(name,e.target.checked),type:"checkbox"});
  const sum=cents(f.base)+cents(f.bonus);
  const exact=sum===cents(r.amount);
  const noAmounts=f.route==="Hold" && f.base==="" && f.bonus==="";
  const parts=["base","bonus"].filter(k=>cents(f[k])>0);
  const valid=(exact||noAmounts) && f.note.trim().length>=12 &&
    (!expense || (parts.every(k=>f[k+"Code"]) && f.reviewer.trim().length>=2 && f.advice.trim().length>=4 &&
    f.basis.trim().length>=20 && f.reviewDay>=r.day && f.reviewDay<=today && f.verified && f.noDuplicate));
  if(last?.action==="review" && !editing)return <>
    <div className="hp-box"><strong>{label[last.decision.route]}</strong> · {last.actor} · {when(last.at)} Jamaica
      {last.decision.base!=null && <p>Assistance {money(last.decision.base)} · Bonus {money(last.decision.bonus)}</p>}
      <p>{last.decision.note}</p>
      {last.decision.route!=="Expense" && <p>This review leaves cash in clearing and the payroll hold in place.</p>}
      <button type="button" className="hp-link" disabled={busy} onClick={()=>edit(true)}>Update review</button>
    </div>
    {last.decision.route==="Expense" && (last.decision.attendanceVersion===r.attendanceVersion?
      <JournalPreview row={r} save={save} busy={busy}/>:
      <p className="hp-warn">Attendance changed. Save a new review before settlement.</p>)}
  </>;
  return <>
    <fieldset disabled={busy} className="hp-form">
      <div className="hp-grid">
        <label>Base assistance (JMD)<input type="number" min="0" step="0.01" {...field("base")}/></label>
        <label>Bonus (JMD)<input type="number" min="0" step="0.01" {...field("bonus")}/></label>
        <label>Review outcome<select {...field("route")}>
          <option value="Hold">Awaiting advice</option>
          <option value="Payroll">Requires payroll review</option>
          <option value="Expense">Documented non-payroll expense</option>
        </select></label>
      </div>
      <div role="status" className={exact||noAmounts?"hp-sub":"hp-warn"}>
        {exact?"Split matches "+money(r.amount)+". Verify both amounts against the source note.":
          noAmounts?"You can leave both amounts blank while awaiting advice.":"Enter both amounts. They must total "+money(r.amount)+"."}
      </div>
      <label>Working arrangement and reason for review
        <textarea rows={3} maxLength={800} placeholder="Record the facts and any open questions. Leave unknown hours unrecorded." {...field("note")}/>
      </label>
      {!f.note && <button type="button" className="hp-link" onClick={()=>change("note",note)}>Insert intermittent assistance note for review</button>}
      {expense?<div className="hp-box">
        <strong>Document the decision for this payment</strong>
        <p>Use this only when the documented review covers all components and confirms that payroll, withholding and employer contributions do not apply. If anything is unresolved, choose Awaiting advice.</p>
        <div className="hp-grid">
          <label>Reviewer name<input maxLength={120} {...field("reviewer")}/></label>
          <label>Review date<input type="date" min={r.day} max={today} {...field("reviewDay")}/></label>
          <label>Advice or document reference<input maxLength={180} {...field("advice")}/></label>
        </div>
        <label>Classification and statutory basis, including bonus treatment<textarea rows={3} maxLength={800} {...field("basis")}/></label>
        <div className="hp-grid">
          {parts.map(k=><label key={k}>{k==="base"?"Assistance":"Bonus"} expense · {money(f[k])}
            <select {...field(k+"Code")}><option value="">Choose an expense account</option>
            {accounts.map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select>
          </label>)}
        </div>
        {!accounts.length && <p className="hp-warn">No eligible accounts. Check Chart Accounts.</p>}
        <label className="hp-check"><input {...check("verified")}/>I checked the documented decision for this person, period and full amount.</label>
        <label className="hp-check"><input {...check("noDuplicate")}/>I checked the original payment and found no other expense or settlement for it.</label>
      </div>:<p>{f.route==="Payroll"?"Keep this amount in clearing. Resolve the attendance and statutory review through Payroll.":"The payment stays in clearing. No statutory classification will be assumed."}</p>}
      <button type="button" disabled={!valid} onClick={()=>save("review",f)}>Save review only</button>
      <span className="hp-sub"> No journal or cash movement.</span>
    </fieldset>
    {editing && <button type="button" className="hp-link" disabled={busy} onClick={()=>{set(initial(r));edit(false);}}>Cancel changes</button>}
  </>;
}
function JournalPreview({row:r,save,busy}){
  const [confirmed,confirm]=useState(false);
  const [reason,explain]=useState("");
  const d=r.events.at(-1).decision, reverse=!!r.settlement;
  const journal=reverse?r.settlement:r.originalJournal;
  const action=reverse?"Reverse settlement":"Settle against 1198";
  const lines=[...d.parts,{code:"1198",name:"Early payroll clearing",amount:r.amount}];
  return <details className="hp-box">
    <summary>{reverse?"Review reversal of "+journal:"Preview saved journal before settlement"}</summary>
    <p>{r.employeeName} · {r.day} · {d.reviewer} · {d.reviewDay} · {d.advice}</p>
    <p>{d.basis}</p>
    <div className="hp-scroll"><table><thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
      <tbody>{lines.map((x,i)=>{
        const debit=(x.code!=="1198")!==reverse;
        return <tr key={i}><td>{x.code} · {x.name}{x.label?" · "+x.label:""}</td><td>{debit?money(x.amount):"—"}</td><td>{!debit?money(x.amount):"—"}</td></tr>;
      })}</tbody></table></div>
    <p>{reverse?"A separate journal restores the original amount to clearing.":"This removes the reviewed amount from clearing."} Posting uses the original date and requires an open period. No cash, payslip or attendance hours will change.</p>
    {reverse && <label>Reason for reversal<textarea maxLength={500} value={reason} onChange={e=>{explain(e.target.value);confirm(false);}}/></label>}
    <label className="hp-check"><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>I verified {journal}, the saved decision and the journal above.</label>
    <button type="button" className={reverse?"hp-reverse":""} disabled={busy||!confirmed||(reverse&&reason.trim().length<12)}
      onClick={()=>{
        if(window.confirm([action+"?",r.employeeName+" · "+r.period+" · "+money(r.amount),journal,
          "Post the displayed journal dated "+r.day+"? No cash will be withdrawn."].join("\n")))
          save(reverse?"reverse":"settle",{confirmed,confirmJournal:journal,reason});
      }}>{action}</button>
  </details>;
}
function Trail({row}){
  if(!row.events.length)return null;
  return <details className="hp-trail">
    <summary>Review history ({row.events.length})</summary>
    {[...row.events].reverse().map(e=><article key={e.sequence}>
      <strong>{e.action==="review"?label[e.decision.route]:e.action==="settle"?"Settled · "+e.journal:"Reversed · "+e.journal}</strong>
      <div>{when(e.at)} Jamaica · {e.actor} · {e.by}</div>
      <div>{e.source} · {e.transaction} · {e.periodNumber}</div>
      {e.reverses && <div>Reverses {e.reverses} · {e.reason}</div>}
      {e.decision?.base!=null && <div>Assistance {money(e.decision.base)} · Bonus {money(e.decision.bonus)}</div>}
      <div>{e.decision?.note}</div>
      {e.decision?.reviewer && <div>{e.decision.reviewer} · {e.decision.reviewDay} · {e.decision.advice} · {e.decision.basis}</div>}
      {e.decision?.parts?.map(x=><div key={x.label}>{x.label} · {x.code} {x.name} · {money(x.amount)}</div>)}
    </article>)}
  </details>;
}

export default function HistoricalPayments({refreshCash}){
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const [error,setError]=useState(""),[selected,setSelected]=useState("");
  const ticket=useRef(0);
  const load=useCallback(async()=>{
    const id=++ticket.current;
    try{
      const r=await api.get(path,{timeout:16000});
      if(id!==ticket.current)return;
      if(!Array.isArray(r.data?.data))throw Error();
      setData(r.data);setError("");
    }catch{
      if(id===ticket.current){setData(null);setError("Historical payments could not load. Check the backend deployment and refresh.");}
    }
  },[]);
  useEffect(()=>{load();},[load]);
  const save=async(r,action,values)=>{
    if(busy)return;
    setBusy(true);setError("");setMessage("");
    const {employeeId,period,revision,originalJournal,periodNumber,attendanceVersion,version,day,amount}=r;
    try{
      const response=await api.post(path,{...values,employeeId,period,revision,originalJournal,periodNumber,
        attendanceVersion,version,day,amount,sequence:r.events.length,action},{timeout:30000});
      setMessage(r.employeeName+" · "+response.data.message);
      await Promise.all([load(),refreshCash()]);
    }catch(err){
      setError(err.response?.data?.message||"Could not confirm the result. Refresh and check history before retrying.");
    }finally{setBusy(false);}
  };
  return <section className="hp" aria-label="Historical payment reconciliation">
    <div className="hp-title"><h3>Historical payment reconciliation</h3>
      <button type="button" className="hp-link" disabled={busy} onClick={()=>{setMessage("");setData(null);load();refreshCash();}}>Refresh historical payments</button>
    </div>
    <p>Cash already posted to 1198 for periods with unrecorded assistance. Review one person at a time. The original payment and clock records stay on file.</p>
    {message && <p role="status" className="hp-ok">{message}</p>}
    {error && <p role="alert" className="hp-warn">{error}</p>}
    {!data && !error && <p>Loading historical payments…</p>}
    {data && !data.data.length && <p>No funded payments with a matching hold or prior review.</p>}
    {data?.data.map(r=>{
      const last=r.events.at(-1);
      const status=r.settlement?"Settled · "+r.settlement:r.payroll?"Payroll linked":
        last?.action==="review"?label[last.decision.route]:last?.action==="reverse"?"Reopened":"Needs review";
      const active=selected===r.revision;
      return <div className="hp-row" key={r.revision}>
        <button type="button" aria-expanded={active} className="hp-person" disabled={busy} onClick={()=>setSelected(active?"":r.revision)}>
          <span>{active?"▾":"▸"} {r.employeeName} · {r.period}</span><span>{money(r.amount)}</span><span>{status}</span>
        </button>
        {active && <div className="hp-body" key={r.version+"/"+r.attendanceVersion+"/"+r.events.length}>
          <strong>{r.employeeId} · {r.entity} · {r.accountName} · {r.day} · {r.originalJournal}</strong>
          <p>{r.evidence}</p>
          <div className="hp-sub">{r.periodNumber} · {r.periodStart} to {r.periodEnd} · {r.blocked||"Hours unrecorded · payroll on hold"}</div>
          <Trail row={r}/>
          {!r.blocked && (r.settlement?<JournalPreview row={r} save={(a,v)=>save(r,a,v)} busy={busy}/>:
            <Review row={r} accounts={data.accounts} today={data.today} save={(a,v)=>save(r,a,v)} busy={busy}/>)}
        </div>}
      </div>;
    })}
  </section>;
}
