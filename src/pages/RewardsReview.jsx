import {useState} from "react";
import {useAuth} from "../context/AuthContext";
import api from "../api";

const names={summary:"Summary",points:"Points activity",balances:"Customer balances",discounts:"Discounts",postings:"Posted changes",marketplace:"Marketplace at issue",approvals:"Approval history",checks:"Ledger checks",review:"Review items"};
function save(data,key){
  const rows=data[key];
  if(!rows.length)return;
  const fields=Object.keys(rows[0]);
  function cell(v){
    if(typeof v==="number")return String(v);
    const s=String(v??"");
    return '"'+(/^[\s\u0000-\u001f]*[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"';
  }
  const csv=[fields,...rows.map(r=>fields.map(f=>r[f]))].map(r=>r.map(cell).join(",")).join("\r\n");
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
  link.download="EKOS-"+data.year+"-"+key+".csv";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}
export default function RewardsReview(){
  const {user}=useAuth();
  const [year,setYear]=useState(new Intl.DateTimeFormat("en-US",{year:"numeric",timeZone:"America/Jamaica"}).format(new Date()));
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [key,select]=useState("summary"),[q,search]=useState(""),[page,go]=useState(0);
  if(user?.role!=="Admin")return null;
  async function run(){
    setBusy(true);setError("");setData(null);select("summary");go(0);search("");
    try{const r=await api.get("/api/pos/rewards-review",{params:{year}});
      if(!r.data?.summary)throw Error();
      setData(r.data);
    }catch{setError("Annual review unavailable. Check your admin session and backend deployment.");}
    finally{setBusy(false);}
  }
  const rows=(data?.[key]||[]).filter(r=>!q||Object.values(r).join(" ").toLowerCase().includes(q.toLowerCase()));
  const style={padding:"8px 12px",borderRadius:6,border:"1px solid #b9c8d9",margin:3};
  return <section style={{background:"white",color:"#173450",padding:16,borderRadius:12,marginBottom:20,maxWidth:"100%",overflow:"auto"}}>
    <h2>Discounts & EK Points</h2>
    <label>Calendar year <input style={style} type="number" min="2000" max="2099" value={year} disabled={busy} onChange={e=>{setYear(e.target.value);setData(null);}}/></label>
    <button type="button" style={{...style,background:"#114789",color:"white"}} disabled={busy||!/^20\d{2}$/.test(year)} onClick={run}>{busy?"Loading…":"Run annual review"}</button>
    {error&&<p role="alert">{error}</p>}
    {data&&<>
      <p>All entities · Generated {data.generatedUTC} · {data.review.length} review items</p>
      <p>Current invoice values by latest discount date in Jamaica. Earlier approvals are history only. Totals cover eligible discounted invoices only. Posted changes show signed package adjustments from this update only. Compare with invoice totals and never add the two measures. Reconcile Marketplace separately.</p>
      <p>Points use the stored activity date. Prior net includes recorded movements only. Current balance includes later years. Points categories are inferred from the original action.</p>
      {Object.entries(names).map(([k,label])=><button type="button" key={k} onClick={()=>{select(k);go(0);search("");}} style={{...style,background:k===key?"#114789":"#eef4fa",color:k===key?"white":"#173450"}}>{label} ({data[k].length})</button>)}
      <div><input style={style} placeholder="Search this table" value={q} onChange={e=>{search(e.target.value);go(0);}}/>
      <button type="button" style={style} disabled={!data[key].length} onClick={()=>save(data,key)}>Export full table as CSV</button></div>
      <div style={{overflow:"auto",maxHeight:440}}><table style={{whiteSpace:"nowrap"}}><thead><tr>{Object.keys(rows[0]||{}).map(f=><th key={f}>{f.replace(/([a-z])([A-Z])/g,"$1 $2")}</th>)}</tr></thead>
      <tbody>{rows.slice(page*25,page*25+25).map((r,i)=><tr key={i}>{Object.entries(r).map(([f,v])=><td style={{padding:7,borderBottom:"1px solid #ddd"}} key={f}>{String(v??"")}</td>)}</tr>)}</tbody></table></div>
      <button type="button" style={style} disabled={!page} onClick={()=>go(page-1)}>Previous</button> {rows.length?1+25*page:0}–{Math.min(rows.length,25*(page+1))} of {rows.length} <button type="button" style={style} disabled={25*(page+1)>=rows.length} onClick={()=>go(page+1)}>Next</button>
    </>}
  </section>;
}
