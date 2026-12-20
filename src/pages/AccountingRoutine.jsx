import {useState,useEffect,useRef} from "react";
import {useAuth} from "../context/AuthContext";
import api from "../api";
const url="/api/pos/accounting-routine";
const cell=v=>{const s=String(v??"");return typeof v==="number"?s:'"'+(/^[\s]*[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"'};
function download(rows,file){
 const csv=rows.map(r=>r.map(cell).join(",")).join("\r\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));a.download=file+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
const control={padding:9,border:"1px solid #a4b6ca",borderRadius:7,background:"#fff",color:"#133759",margin:3,maxWidth:"100%"};
const primary={...control,color:"white",background:"#0c4687"};
const categories=["Possible manual points deduction after checkout","Explained by EK Points","Explained by customer discount","Historical records incomplete","Possible opening balance difference","Supporting evidence unavailable","Further investigation required","Clear classification"];
const benefits=["Unknown","Discount on invoice","Refund or credit provided","No benefit provided"];
function Register({items,archive,load,busy}){
 const [category,C]=useState(categories[0]),[benefit,B]=useState(benefits[0]),[note,N]=useState(""),[keys,K]=useState([]),[error,E]=useState(""),[query,Q]=useState("");
 const lock=useRef(false),manual=category===categories[0];
 const candidates=items.filter(i=>!i.done&&(!manual||["Balance","Points"].includes(i.kind))&&(category!==categories[4]||i.kind==="Balance")&&(category!==categories[7]||i.exception));
 const lower=candidates.filter(i=>!i.exception&&i.kind==="Balance"&&i.live<i.net);
 const selected=candidates.filter(i=>keys.includes(i.key));
 const visible=candidates.filter(i=>[i.id,i.kind,i.customer,i.detail,i.exception?.category].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
 function exportLog(){
 const rows=[["Key","Current review","Finding","Event","Category","Customer outcome","Note","Timestamp UTC","Reviewer","ID","Batch","Source signature"]];
 for(const i of [...items,...archive]){
 const history=[...(i.exceptions||[]),...(i.events||[])] .sort((a,b)=>String(a.at).localeCompare(String(b.at)));
 for(const e of history.length?history:[{}])rows.push([i.key||i._id,!i.key?"Archived":i.done?"Reviewed":i.exception?.signature&&i.exception.signature!==i.signature?"Changed":i.exception?"Open with note":"Open",e.source||i.detail,e.category?"Classification":e.at?e.done?"Confirmed":"Reopened":"",e.category,e.benefit,e.note,e.at,e.name,e.actor,e.batchId,e.signature]);
 }
 download(rows,"EKOS-2026-exceptions");
 }
 async function save(){
 if(lock.current||!selected.length||!window.confirm("Save notes on "+selected.length+" open checks?\n"+category+"\n"+note+"\nNo balance, invoice, payment or approval changes."))return;
 lock.current=true;busy(true);E("");
 try{await api.post(url+"/exceptions",{category,benefit,note,rows:selected.map(({key,revision,signature})=>({key,revision,signature}))});await load()}
 catch(e){E(e.response?.data?.message||"Save unconfirmed. Refresh and check the export.")}
 finally{busy(false);lock.current=false}
 }
 return <details style={{...control,padding:14}}>
 <summary style={{fontWeight:700,cursor:"pointer"}}>Historical Exceptions Register · {items.filter(i=>i.exception).length} classified · {items.filter(i=>!i.done).length} open</summary>
 <p>Notes keep checks open. A manual deduction can leave the live balance below recorded history. Confirm separately whether the customer received a discount, refund or credit. Never deduct the points again based on this report.</p>
 <button style={control} type="button" onClick={exportLog}>Export register and history</button>
 <div><label>Classification <select style={control} value={category} onChange={e=>{C(e.target.value);K([]);N("");B(benefits[0]);Q("");E("")}}>{categories.map(c=><option key={c}>{c}</option>)}</select></label></div>
 {manual&&<><label>Customer outcome <select style={control} disabled={keys.length>1} value={benefit} onChange={e=>B(e.target.value)}>{benefits.map(c=><option key={c}>{c}</option>)}</select></label>
 <button type="button" style={control} disabled={!lower.length||lower.length>100} onClick={()=>{Q("");K(lower.map(i=>i.key));B("Unknown");N("Management reports that points were sometimes removed manually after checkout. Possible cause only. Individual transactions and customer benefit remain unverified.")}}>Select all {lower.length} unclassified lower balances</button></>}
 <div><input style={control} placeholder="Search checks or category" value={query} onChange={e=>Q(e.target.value)}/><button type="button" style={control} onClick={()=>{K([]);N("");B("Unknown")}}>Clear selection</button></div>
 <div style={{maxHeight:250,overflow:"auto"}}>{visible.map(i=><label key={i.key} style={{display:"block",padding:7,borderBottom:"1px solid #ddd",overflowWrap:"anywhere"}}><input type="checkbox" checked={keys.includes(i.key)} onChange={e=>{K(e.target.checked?[i.key]:keys.filter(k=>k!==i.key));if(e.target.checked){N("");B("Unknown")}}}/> {i.kind} · {i.id} · {i.detail} {i.exception&&<strong> · {i.exception.category} · {i.exception.benefit} {i.exception.note}</strong>}</label>)}</div>
 <p>Selected across filters ({selected.length}) · {selected.map(i=>i.id).join(", ")}</p>
 <textarea style={{...control,width:"95%"}} placeholder="Explanation or evidence reference" maxLength={500} value={note} onChange={e=>N(e.target.value)}/>
 <button style={primary} type="button" disabled={!selected.length||note.trim().length<5} onClick={save}>Save {selected.length} review notes</button>
 {error&&<p role="alert">{error}</p>}
 <p>To resolve a documented check, clear its classification with a reason, then use the individual review below. Earlier notes remain in the export.</p>
 </details>
}

function Batch({items,load,today,busy}){
 const [draft,D]=useState({}),[note,N]=useState(""),[plan,P]=useState(null),[msg,M]=useState("");
 const lock=useRef(false);
 const journal=items.filter(x=>x.verified&&!x.done&&!x.exception),points=items.filter(x=>x.eligible&&!x.done&&!x.exception),options=[...journal,...points];
 const selected=options.filter(x=>draft[x.key]?.use);
 const rows=selected.map(x=>({key:x.key,revision:x.revision,signature:x.signature,note:x.verified?note:draft[x.key].note,activityDate:draft[x.key].date}));
 const gaps=new Map();
 for(const x of items.filter(x=>x.kind==="Balance"||x.eligible)){
  const id=x.customer||x.id;
  if(!gaps.has(id))gaps.set(id,{id,live:x.live,net:x.net,approved:0});
  if(x.eligible&&x.done)gaps.get(id).approved+=x.points;
 }
 const gapRows=[...gaps.values()].map(x=>[x.id,x.live,x.net,x.approved,x.net+x.approved,x.live==null?"Unknown":x.live-x.net-x.approved]);
 const heads=["Customer","Live","Recorded","Approved changes","Reconstructed","Unexplained"];
 function change(x,patch){P(null);M("");D({...draft,[x.key]:{...draft[x.key],...patch}})}
 async function submit(confirm){
  if(lock.current||confirm&&!window.confirm("Approve "+rows.length+" reviews and retain the evidence? This changes only the review schedule."))return;
  lock.current=true;busy(true);M("");
  try{
   const {data}=await api.post(url+"/bulk",{rows,action:confirm?"confirm":"preview",time:plan?.time,proof:plan?.proof});
   if(confirm){P(null);D({});N("");window.alert("Saved "+data.count+" reviews · "+data.batchId);await load()}
   else P(data);
  }catch(e){P(null);M(e.response?.data?.message||"Request unconfirmed. Refresh and check the audit trail.")}
  finally{busy(false);lock.current=false}
 }
 return <details style={{...control,padding:14,margin:"12px 0"}}>
 <summary style={{cursor:"pointer",fontWeight:700}}>Bulk review · {journal.length} matched journal pairs · {points.length} redemptions awaiting evidence</summary>
 <p>All pages and categories are included. Only the review schedule changes. Financial impact JMD 0.00 · Live points change 0. Journal links and closed periods stay unchanged.</p>
 <details><summary>Balance differences and possible opening balances</summary>
 <p>Unexplained = live minus reconstructed history across all dates. Missing activity or an opening balance could explain a difference. A zero difference alone cannot verify a redemption.</p>
 <button type="button" style={control} onClick={()=>download([heads,...gapRows],"EKOS-balance-checks")}>Export balance checks</button>
 <div style={{overflow:"auto",maxHeight:270}}><table><thead><tr>{heads.map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{gapRows.map(r=><tr key={r[0]}>{r.map((x,i)=><td key={i}>{x??"Missing"}</td>)}</tr>)}</tbody></table></div></details>
 <p>{items.filter(i=>i.kind==="Ledger"&&!i.done&&!i.verified).length} other journal checks require individual review. See Ledger below for reasons.</p>
 {!!journal.length&&<><button type="button" style={control} onClick={()=>{P(null);D({...draft,...Object.fromEntries(journal.map(x=>[x.key,{use:true}]))})}}>Select matched journals</button>
 <input style={control} placeholder="Journal review evidence" value={note} onChange={e=>{N(e.target.value);P(null)}}/></>}
 <p>Select only supported records. For each redemption enter its verified date and evidence reference. Refreshing or leaving this view clears unsaved selections.</p>
 <div style={{maxHeight:330,overflow:"auto"}}>{options.map(x=>{
 const d=draft[x.key]||{};
 return <div key={x.key} style={{padding:8,borderBottom:"1px solid #ccd9e5",overflowWrap:"anywhere"}}>
 <label><input type="checkbox" checked={!!d.use} onChange={e=>change(x,{use:e.target.checked})}/> {x.id} · {x.assessment||x.detail}</label>
 {x.eligible&&d.use&&<div>Invoice dated {x.invoiceDate} <label>Redeemed <input type="date" style={control} min={x.invoiceDate} max={today<"2026-12-31"?today:"2026-12-31"} value={d.date||""} onChange={e=>change(x,{date:e.target.value})}/></label>
 <input style={control} placeholder="Receipt or evidence reference" value={d.note||""} onChange={e=>change(x,{note:e.target.value})}/></div>}</div>})}</div>
 <button type="button" style={control} onClick={()=>{P(null);D({});N("");M("")}}>Clear selection</button>
 <button type="button" style={primary} disabled={!rows.length} onClick={()=>submit(false)}>Preview {rows.length} reviews</button>
 {msg&&<p role="alert">{msg}</p>}
 {plan&&<><h3>Review before approval</h3>
 <p>{plan.changes.length} records · {plan.changes.reduce((n,x)=>n+(x.points||0),0)} points in the separate schedule · JMD 0.00 posted</p>
 {plan.impact.map(x=><p key={x.customer}><strong>{x.customer}</strong> · Live {x.live} · History including prior approvals {x.recorded+x.previous} → {x.after} · Unexplained {x.gap} {x.after<0&&<strong> · Warning, negative history</strong>}</p>)}
 <div style={{maxHeight:250,overflow:"auto"}}>{plan.changes.map(c=><p key={c.key}>{c.invoice} · {c.source} · {c.activityDate} {c.note}</p>)}</div>
 <button type="button" style={primary} onClick={()=>submit(true)}>Approve {rows.length} reviews</button>
 <button type="button" style={control} onClick={()=>P(null)}>Cancel preview</button></>}
 </details>
}

function YearEnd({data,save,busy,load}){
 const [picked,set]=useState([]),[error,E]=useState(""),lock=useRef(false);
 const {years,periods,checks}=data.yearEnd,items=data.items;
 const available=items.filter(i=>i.suggestion),choice=available.filter(i=>picked.includes(i.key));
 const open=items.filter(i=>!i.done),changed=items.filter(i=>i.stale||i.exception&&i.signature!==i.exception.signature);
 const fy=y=>years.find(x=>x.fiscalYear===y);
 const month=(y,m)=>{const a=periods.filter(x=>x.fiscalYear===y&&x.periodMonth===m);return a.length===1?a[0]:null};
 const months=Array.from({length:12},(_,n)=>month(2026,n+1));
 const closed=months.filter((x,n)=>x&&x.startDate==="2026-"+String(n+1).padStart(2,"0")+"-01"&&x.endDate===new Date(Date.UTC(2026,n+1,0)).toISOString().slice(0,10)&&["Closed","Locked"].includes(x.status)&&x.allowPosting===false&&x.validationStatus==="Passed").length;
 const jan=month(2027,1);
 const ready=[fy(2027),jan].every(x=>x?.status==="Open"&&x.allowPosting===true&&x.startDate==="2027-01-01")&&jan.endDate==="2027-01-31"&&fy(2027).endDate==="2027-12-31";
 const label=i=>i.done?"Reviewed":i.exception?i.exception.category:"Unclassified";
 const status=x=>x?x.status+" · posting "+(x.allowPosting===true?"enabled":x.allowPosting===false?"blocked":"unknown"):"Missing or ambiguous";
 const groups=[...new Set(available.map(x=>x.suggestion))];
 async function submit(){
 if(lock.current||!choice.length||!window.confirm("Save "+choice.length+" classification notes? All checks stay open. No postings or customer changes."))return;
 lock.current=true;busy(true);E("");
 try{await api.post(url+"/year-notes",{rows:choice.map(i=>({key:i.key,signature:i.signature,revision:i.revision,category:i.suggestion}))});await load()}
 catch(e){E(e.response?.data?.message||"Save unconfirmed. Refresh before retrying.")}
 finally{lock.current=false;busy(false)}
 }
 function report(){
 const rows=[["2026 management exceptions","Snapshot UTC",new Date().toISOString()],["Scope","All entities. Balance differences reflect current activity across years. Checks may overlap."],["Open",open.length,"Changed",changed.length,"Unclassified",open.filter(x=>!x.exception).length],["Validated closed months",closed,"2026 fiscal year",status(fy(2026)),"2027 fiscal year",status(fy(2027)),"January",status(jan)],["Month","Status","Validation","Warnings","Errors"]];
 months.forEach((x,n)=>rows.push([n+1,status(x),x?.validationStatus,x?.validationWarnings?.join(" / "),x?.validationErrors?.join(" / ")]));
 rows.push(["Verification","Status","Reviewer","Evidence","UTC"]);
 for(const c of checks){const e=c.events.at(-1);rows.push([c.label,c.done?"Confirmed":"Pending",e?.name,e?.note,e?.at])}
 rows.push(["Key","Review","Classification","Suggested only","Finding","Check","AR gap JMD","Live points","History points","Reviewer","Note","Customer outcome","UTC","Batch"]);
 for(const i of items){const e=i.exception||i.events.at(-1);rows.push([i.key,changed.includes(i)?"Changed":i.done?"Reviewed":"Open",label(i),i.suggestion,i.detail,i.assessment,i.gapJMD,i.live,i.net,e?.name,e?.note,e?.benefit,e?.at,e?.batchId])}
 download(rows,"EKOS-2026-management-exceptions");
 }
 return <section style={{...control,padding:14}}>
 <h3>2026 close and 2027 opening</h3>
 <p><strong>{closed}/12 validated closed months</strong> · 2026 fiscal year {status(fy(2026))}</p>
 <p>2027 fiscal year {status(fy(2027))} · January {status(jan)} · <strong>{ready?"Posting settings open":"Check posting settings"}</strong></p>
 <p>{open.length} open · {open.filter(i=>!i.exception).length} unclassified · {changed.length} changed. Notes preserve outstanding issues. Review their financial impact before closing.</p>
 <button type="button" style={primary} onClick={report}>Export management report</button>
 <details><summary>Review suggested classifications ({available.length})</summary>
 <p>Amount matches are numerical clues only. Existing notes are excluded. Each selection saves a note and leaves the check open.</p>
 <button style={control} type="button" onClick={()=>set(available.slice(0,200).map(i=>i.key))}>Select {Math.min(200,available.length)} suggestions</button>
 <button style={control} type="button" onClick={()=>set([])}>Clear</button>
 {groups.map(g=>{const a=available.filter(i=>i.suggestion===g);return <details key={g}><summary>{g} · {a.length}</summary><div style={{maxHeight:220,overflow:"auto"}}>{a.map(i=><label key={i.key} style={{display:"block",padding:6,overflowWrap:"anywhere"}}><input type="checkbox" checked={picked.includes(i.key)} onChange={e=>set(e.target.checked?[...picked,i.key]:picked.filter(k=>k!==i.key))}/> {i.key} · {i.detail} {i.assessment}</label>)}</div></details>})}
 <button style={primary} type="button" disabled={!choice.length||choice.length>200} onClick={submit}>Save {choice.length} open review notes</button>{error&&<p role="alert">{error}</p>}</details>
 <details><summary>Period status and verification checklist · {checks.filter(c=>c.done).length}/7 confirmed</summary>
 <p>Use Close Period for actual validation and closure. Record evidence here from 1 January 2027. Recheck after any changes.</p>
 {months.map((x,n)=><div key={n}>2026-{String(n+1).padStart(2,"0")} · {status(x)} · {x?.validationStatus} {x?.validationErrors?.join(" / ")} {x?.validationWarnings?.join(" / ")}</div>)}
 {checks.map(c=><p key={c.key}><strong>{c.opening?"Opening":"Close"}</strong> · {c.label} <button style={control} type="button" disabled={!c.done&&data.today<c.available} onClick={()=>save(c)}>{c.done?"Reopen":"Record verification"}</button> {c.events.at(-1)?.note}</p>)}</details></section>
}

function Desk(){
 const start=Math.max(2027,Number(new Date(Date.now()-18000000).toISOString().slice(0,4)));
 const [version,V]=useState(0);
 const [year,Y]=useState(start),[mode,M]=useState("routine"),[data,D]=useState(null),[open,O]=useState(false),[error,E]=useState(""),[busy,B]=useState(false);
 const [filter,F]=useState("Active"),[group,G]=useState("All"),[search,S]=useState(""),[page,P]=useState(0);
 const lock=useRef(false),seq=useRef(0),historical=mode==="history";
 async function load(){
  const id=++seq.current;B(true);E("");
  try{const r=await api.get(url,{params:{year,mode}});if(!Array.isArray(r.data?.items))throw Error();if(id===seq.current){D(r.data);V(v=>v+1)}}
  catch(e){if(id===seq.current){D(null);E(e.response?.data?.message||"Could not load Finance review. Check backend deployment and refresh.")}}
  finally{if(id===seq.current)B(false)}
 }
 useEffect(()=>{D(null);F("Active");G("All");S("");P(0);load();return()=>{seq.current++}},[mode,year]);
 const all=data?.items||[],today=data?.today||"",preview=!historical&&today<year+"-01-01";
 const status=i=>i.exception?i.exception.signature===i.signature?"Documented":"Changed":i.stale?"Changed":i.done?"Complete":historical?"Review":i.available>today?"Upcoming":i.date<today?"Overdue":"Due";
 const active=all.filter(i=>!i.done&&(historical||i.available<=today));
 const list=all.filter(i=>(filter==="All"||(filter==="Active"?(preview||active.includes(i)):status(i)===filter))&&(group==="All"||(i.freq||i.kind)===group)&&[i.id,i.label,i.date,i.customer,i.detail,i.journals,i.events.at(-1)?.note].join(" ").toLowerCase().includes(search.toLowerCase()));
 const pageIndex=Math.min(page,Math.max(0,Math.ceil(list.length/12)-1));
 const approved=all.filter(i=>i.done&&i.eligible&&i.events.at(-1)?.points<0);
 async function save(i){
  if(lock.current)return;
  const action=i.done?"Reopen":i.key.startsWith("Y/")?"Record verification":i.eligible?"Approve reconstructed redemption":historical?"Record review":"Mark complete";
  const note=window.prompt(action+"\n"+(i.detail||i.label)+"\nEnter supporting document references, amount where relevant, or reason for reopening.");
  if(note==null)return;
  if(note.trim().length<5)return E("Provide at least five characters of evidence or a reason.");
  let activityDate="";
  if(i.eligible&&!i.done){activityDate=window.prompt("Verified redemption date (YYYY-MM-DD). Invoice dated "+i.invoiceDate+". Leave unsaved if unknown.");if(!activityDate)return}
  if(!window.confirm(action+" • "+(i.id||i.date)+"\n"+note+"\nThis saves review evidence only. No funds, customer balances or journal entries change."))return;
  lock.current=true;B(true);E("");
  try{await api.post(url,{year,key:i.key,revision:i.revision,signature:i.signature,done:!i.done,note,activityDate});await load()}
  catch(e){E(e.response?.data?.message||"Save unconfirmed. Refresh before retrying.");B(false)}
  finally{lock.current=false}
 }
 function audit(){
  const rows=[["Key","Current status","Task or finding","Journal candidates","Action","Timestamp UTC","By","Evidence","Invoice","Customer","Signed points","Verified date","Batch","Actor ID","Impact","Current check","Classification","Customer outcome"]];
  for(const i of [...all,...(data.archive||[])]){
   const events=[...(i.events||[]),...(i.exceptions||[])];if(!events.length)events.push({});
   for(const e of events)rows.push([i.key||i._id,i.key?status(i):"Archived • source changed",e.source||i.label||i.detail,i.journals,e.category?"Classification":e.at?(e.done?"Confirmed":"Reopened"):"",e.at,e.name,e.note,e.invoice,e.customer,e.points,e.activityDate,e.batchId,e.actor,e.impact&&JSON.stringify(e.impact),i.assessment,e.category,e.benefit]);
  }
  download(rows,"EKOS-"+(historical?"2026-review":year+"-routine"));
 }
 return <section style={{marginBottom:18,padding:16,color:"#143452",background:"white",border:"1px solid #cbdae8",borderRadius:12}}>
 <button type="button" style={primary} onClick={()=>O(!open)} aria-expanded={open}>{open?"Hide":"Open"} accounting routine & historical review</button>
 {data&&<strong> {historical?"2026 review":year+" routine"} · {preview?"Starts 1 January "+year:active.length+" open"} </strong>}
 {error&&<p role="alert" style={{color:"#982b21"}}>{error}</p>}
 {open&&<><fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>
 <button type="button" style={historical?control:primary} onClick={()=>M("routine")}>Accounting routine</button>
 <button type="button" style={historical?primary:control} onClick={()=>M("history")}>2026 historical review</button>
 {!historical&&<select aria-label="Calendar year" style={control} value={year} onChange={e=>Y(Number(e.target.value))}>{Array.from({length:Math.min(2099,start+1)-2026},(_,n)=><option key={n}>{2027+n}</option>)}</select>}
 <button type="button" style={control} onClick={load}>Refresh</button>
 {data&&<>
 <p>{historical?"2026 invoice checks and current customer balance differences across all entities. Journal candidates require verification. Approvals create a separate reconstruction schedule. The original Points History remains unchanged.":"Jamaica time · Sundays and year-end for weekly checks. Monthly reviews start on the last day. Quarterly reviews start on 1 March, June, September and December. February 1 is an internal preparation target. Verify TAJ deadlines separately."}</p>
 <p>{historical?"Only approve with supporting evidence. Reopen to withdraw approval.":"Use the linked module to perform the task, then record evidence here. No automatic payments, filings, reserve transfers or period closures."}</p>
 <strong>{all.filter(i=>i.done).length} of {all.length} complete · {today}</strong>
 {historical&&<p>{approved.length} approved reconstructions · {approved.reduce((n,i)=>n-i.points,0).toLocaleString()} points redeemed · {data.archive.length} archived reviews</p>}
 <div><button type="button" style={control} onClick={audit}>Export all and audit trail</button>
 {historical&&<button type="button" disabled={!approved.length} style={control} onClick={()=>download([["Date","Invoice","Customer","Signed points","Evidence","Approved by"],...approved.map(i=>{const e=i.events.at(-1);return [e.activityDate,i.id,i.customer,i.points,e.note,e.name]})],"EKOS-2026-approved-reconstructions")}>Export approved reconstructions</button>}</div>
 {historical&&(data.yearEnd?<YearEnd key={"close"+version} data={data} save={save} busy={B} load={load}/>:<p>Refresh after backend deployment to see year-end checks.</p>)}
 {historical&&<Register key={"register"+version} items={all} archive={data.archive||[]} busy={B} load={load}/> }
 {historical&&<Batch key={version} items={all} today={today} load={load} busy={B}/>}
 <select aria-label="Status" style={control} value={filter} onChange={e=>{F(e.target.value);P(0)}}>{["Active","All","Complete",...(historical?["Review","Documented","Changed"]:["Overdue","Due","Upcoming"])].map(x=><option key={x} value={x}>{preview&&x==="Active"?"Preview":x}</option>)}</select>
 <select aria-label="Category" style={control} value={group} onChange={e=>{G(e.target.value);P(0)}}>{["All",...new Set(all.map(i=>i.kind||i.freq))].map(x=><option key={x}>{x}</option>)}</select>
 <input style={control} placeholder="Search date, ID or task" value={search} onChange={e=>{S(e.target.value);P(0)}}/>
 <div style={{overflowX:"auto"}}><table style={{width:"100%",minWidth:660,textAlign:"left"}}><thead><tr>{[historical?"Reference":"Target",historical?"Evidence to review":"Task","Status","Action"].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{list.slice(pageIndex*12,pageIndex*12+12).map(i=><tr key={i.key}>
 <td style={{padding:9,maxWidth:215,overflowWrap:"anywhere"}}><strong>{i.freq||i.kind}</strong><br/>{i.date||i.id}</td>
 <td style={{whiteSpace:"normal",padding:8,overflowWrap:"anywhere",maxWidth:440}}>{i.detail||i.label} {i.path&&<a href={i.path} target="_blank" rel="noreferrer">Open module</a>}
 {i.exception&&<div><strong>{i.exception.category}</strong> {i.exception.benefit} · {i.exception.note}</div>}{i.assessment&&<div>{i.assessment}</div>}{i.journals&&<div>Check {i.journals}</div>}{!!i.events.length&&<details><summary>History ({i.events.length})</summary>{i.events.map((e,j)=><p key={j}>{e.at} · {e.name} · {e.done?"Confirmed":"Reopened"} · {e.note} {e.batchId}</p>)}</details>}</td>
 <td style={{color:i.done?"#00634d":"#904100"}}>{status(i)}</td>
 <td><button type="button" style={control} disabled={!!i.exception||(!historical&&i.available>today)} onClick={()=>save(i)}>{i.exception?"See register":i.done?"Reopen":i.eligible?"Preview & approve":historical?"Record review":"Complete"}</button></td></tr>)}</tbody></table></div>
 <button type="button" style={control} disabled={!pageIndex} onClick={()=>P(pageIndex-1)}>Previous</button> {list.length?pageIndex*12+1:0}–{Math.min(list.length,pageIndex*12+12)} of {list.length} <button type="button" style={control} disabled={(pageIndex+1)*12>=list.length} onClick={()=>P(pageIndex+1)}>Next</button>
 </>}</fieldset>{busy&&<p>Loading…</p>}</>}
 </section>
}
export default function AccountingRoutine(){const {user}=useAuth();return user?.role==="Admin"?<Desk/>:null}
