import {useEffect,useState} from "react";
import api from "../api";
import "./AttendanceReconciliation.css";

const clock = t=>t ? new Date(t).toLocaleTimeString("en-US",{timeZone:"America/Jamaica",hour:"numeric",minute:"2-digit",second:"2-digit"}) : "Open";
const stamp = t=>new Date(t).toLocaleString("en-GB",{timeZone:"America/Jamaica"});
const toMinutes = t=>t ? Number(t.slice(0,2))*60+Number(t.slice(3)) : NaN;
const names={
  Declare:"Assistance Confirmed – Hours Unrecorded",Withdraw:"Withdraw period declaration",
  Unrecorded:"Assistance Confirmed – Hours Unrecorded",Correction:"Correct verified clock times",
  Exclude:"Exclude a duplicate session",Reinstate:"Reinstate an excluded session"
};
const notice={
  Declare:"I verified that assistance occurred in this period. The hours are unknown. Keep the draft out of payroll.",
  Withdraw:"I verified that the declaration can be withdrawn. My reason explains the resolution.",
  Unrecorded:"I verified that work took place on this date. Its duration remains unknown.",
  Correction:"I verified the complete work interval and unpaid breaks for this date, including required testing.",
  Exclude:"I checked both session IDs. The excluded row is a duplicate and the retained row represents the same session.",
  Reinstate:"I checked the evidence and want to count this session again in the punch summary."
};
const blank={kind:"",start:"",end:"",pause:"",pair:"",reason:"",confirmed:false,resolved:false,unscheduled:false};
const detail = row=>row.kind==="Correction" && row.after.interval ?
  clock(row.after.interval.start)+" – "+clock(row.after.interval.end)+" · "+row.after.interval.breakMinutes+" min break · "+row.after.interval.minutes+" min verified" :
  ["Declare","Unrecorded"].includes(row.kind) ? "Hours unrecorded" :
  ["Exclude","Reinstate"].includes(row.kind) ? (row.kind==="Exclude"?row.after:row.before).exclusions
    .filter(x=>x.workDate===row.workDate && !(row.kind==="Exclude"?row.before:row.after).exclusions.some(y=>y.excluded===x.excluded))
    .map(x=>x.excluded+" · matched "+x.retained).join(", ") : "";

export default function AttendanceReconciliation({period, reload, today}) {
  const [date,setDate]=useState("");
  const [fields,setFields]=useState(blank);
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [result,setResult]=useState("");
  const [busy,setBusy]=useState(false);
  const path="/api/hr/attendance-periods/"+encodeURIComponent(period.periodNumber)+"/reconciliation";
  const {employeeId,periodKey,updatedAt,assistanceHold}=period;
  const editable=period.status==="Draft" && !period.payrollNumber && period.periodEnd<today;
  useEffect(()=>{
    if (!editable) return;
    let active=true;
    api.get(path,{timeout:15000}).then(r=>{
      const next=r.data.data;
      if (active && next?.employeeId===employeeId && next?.periodKey===periodKey && next.updatedAt===updatedAt) setData(next);
      else if(active) setError("The draft changed. Use Refresh View.");
    }).catch(()=>{if(active)setError("The punch list could not load. Use Refresh View before reviewing a date.");});
    return ()=>{active=false;};
  },[path,employeeId,periodKey,updatedAt,editable]);
  const sessions=data?.updatedAt===updatedAt?data.sessions:null;
  const rows=(sessions||[]).filter(r=>r.workDate===date);
  const affected=new Set((sessions||[]).filter(r=>r.matches.length).map(r=>r.workDate));
  const exclusions=period.duplicateExclusions||[];
  const ex=exclusions.filter(r=>r.workDate===date);
  const excluded=id=>ex.some(x=>x.excluded===id);
  const options=rows.flatMap(r=>r.matches.filter(id=>!excluded(id) && !excluded(r.attendanceNumber) &&
    !ex.some(x=>x.retained===r.attendanceNumber)).map(id=>({excluded:r.attendanceNumber,retained:id})));
  const d=period.dailyEntries.find(day=>day.workDate===date);
  const log=period.reconciliationHistory||[];
  const {kind,start,end,pause,confirmed,reason,pair,unscheduled,resolved}=fields;
  const set=(key,value)=>setFields(f=>({...f,[key]:value,confirmed:key==="confirmed"?value:false}));
  const omit=kind==="Exclude" || kind==="Reinstate";
  const pairs=kind==="Reinstate"?ex:options;
  const selection=pair!=="" && pairs[Number(pair)];
  const net=toMinutes(end)-toMinutes(start)-Number(pause);
  const timed=kind==="Correction";
  const permitted= !date || (d && sessions && !d.approvedLeave && !d.leaveRequestNumber && !d.leaveRequiresPayrollReview &&
    !d.approvedAdjustmentMinutes && !period.adjustments?.some(a=>a.workDate===date && ["Pending","Approved"].includes(a.status)));
  const valid=editable && permitted && kind && confirmed && reason.trim().length>=8 && (!omit || selection) &&
    (!timed || (net>0 && pause!=="" && Number.isInteger(Number(pause)) && Number(pause)>=0)) &&
    (kind!=="Withdraw" || resolved);
  const save=async()=>{
    if (!valid || busy) return;
    setBusy(true);setError("");setResult("");
    try {
      const payload={employeeId,periodKey,updatedAt,revision:period.dayReviews?.length||0,sequence:log.length,
        workDate:date,kind,reason:reason.trim(),confirmed};
      if(date) payload.sourceVersion=JSON.stringify(rows.map(r=>[r.attendanceNumber,r.updatedAt||null]));
      if(timed) Object.assign(payload,{start,end,breakMinutes:Number(pause),unscheduled});
      if(omit) Object.assign(payload,{excluded:selection.excluded,retained:selection.retained});
      if(kind==="Withdraw") payload.resolved=resolved;
      const response=await api.post(path,payload,{timeout:25000});
      setFields(blank);setDate("");setResult(response.data.message);
      await reload();
    } catch(err){setError(err.response?.data?.message||"Could not confirm the review. Use Refresh View before retrying.");}
    finally{setBusy(false);}
  };
  if (!editable && !log.length) return null;
  return <section className="ap-card ar-card" aria-label="Attendance reconciliation">
    <div className="ap-head"><strong>Attendance reconciliation</strong>
      <span className="ar-tag">{period.periodStart} to {period.periodEnd}</span></div>
    <p>{period.employeeSnapshot?.fullName} · {employeeId} · Jamaica time</p>
    {result && <p role="status" className="ap-ok">{result}</p>}
    {error && <p role="alert" className="ap-err">{error}</p>}
    {editable && <details className="ap-block">
      <summary>Review assistance, clock times and duplicates</summary>
      <p>Choose the whole period when assistance was intermittent and exact days are unknown. Choose a date only when you can verify that date.</p>
      {sessions && <div className="ar-summary">
        <span><b>{sessions.length}</b> original sessions</span>
        <span><b>{new Set(sessions.map(r=>r.workDate)).size}</b> dates with punches</span>
        <span><b>{affected.size}</b> dates with possible duplicates</span>
        <span><b>{exclusions.length}</b> excluded copies</span>
      </div>}
      <div className="ap-fields">
        <label>Review scope
          <select value={date} disabled={busy} onChange={e=>{setDate(e.target.value);setFields(blank);setResult("");}}>
            <option value="">Whole attendance period</option>
            {period.dailyEntries.map(x=><option key={x.workDate} value={x.workDate}>{x.workDate} · {x.reviewKind||x.dayStatus}{affected.has(x.workDate)?" · Check duplicates":""}</option>)}
          </select>
        </label>
        {permitted && <label>Review decision
          <select value={kind} disabled={busy} onChange={e=>setFields({...blank,kind:e.target.value})}>
            <option value="">Choose after checking the evidence</option>
            {!date && period.historicalJournal && <option disabled>Settlement linked · review in Payroll</option>}
            {!date && !period.historicalJournal && (assistanceHold?<option value="Withdraw">{names.Withdraw}</option>:<option value="Declare">{names.Declare}</option>)}
            {date && !period.reportedWorkDates?.includes(date) && !["Correction","Unrecorded"].includes(d?.reviewKind) && <option value="Unrecorded">{names.Unrecorded}</option>}
            {date && <option value="Correction">{names.Correction}</option>}
            {date && options.length>0 && <option value="Exclude">{names.Exclude}</option>}
            {date && ex.length>0 && <option value="Reinstate">{names.Reinstate}</option>}
          </select>
        </label>}
      </div>
      {date && !permitted && <div className="ap-hint">{sessions?"Check leave and controlled adjustments before reviewing this date.":"Waiting for original sessions."}</div>}
      {date && rows.map(r=><div className="ar-source" key={r.attendanceNumber}>
        <div><b>{r.attendanceNumber}</b><br/>{clock(r.clockInTime)} – {clock(r.clockOutTime)} · {r.source.label}</div>
        <div>{r.clockOutTime?r.workedMinutes+" raw min":"Missing clock-out"} · {r.lunchMinutes||0} recorded break min
          {r.matches.length>0 && <strong>{excluded(r.attendanceNumber)?"Excluded copy":ex.some(x=>x.retained===r.attendanceNumber)?"Retained session":"Possible duplicate"}</strong>}
        </div>
      </div>)}
      {date && rows.length===0 && sessions && <p>No original punches for this date.</p>}
      {kind && permitted && <>
        {["Declare","Unrecorded"].includes(kind) && <div className="ap-hint">
          Hours stay unknown. Payroll and statutory review remain pending. This decision leaves original punches, payment records and compensation unchanged.
          {!date && " It makes no assumption about individual dates."}
        </div>}
        {kind==="Withdraw" && <label className="ap-check"><input type="checkbox" checked={resolved} onChange={e=>set("resolved",e.target.checked)}/>
          The original declaration was a mistake or later evidence resolved the unknown time. This returns the period to normal draft checks.</label>}
        {timed && <>
          <p>Enter one verified interval for the entire day. For intermittent work with a known total, use the day review below. If the duration is unknown, leave it unrecorded.</p>
          <div className="ap-fields">
            <label>Verified start<input type="time" value={start} onChange={e=>set("start",e.target.value)}/></label>
            <label>Verified finish<input type="time" value={end} onChange={e=>set("end",e.target.value)}/></label>
            <label>Unpaid break minutes<input type="number" min="0" max="1439" step="1" value={pause} onChange={e=>set("pause",e.target.value)}/></label>
          </div>
          <div className="ap-hint">{pause!=="" && Number.isInteger(Number(pause)) && Number(pause)>=0 && net>0 ?
            net+" verified minutes will replace this day's draft time." : "Check the start, finish and unpaid break minutes. Enter 0 only if verified."}</div>
          <label className="ap-check"><input type="checkbox" checked={unscheduled} onChange={e=>set("unscheduled",e.target.checked)}/>This was unscheduled assistance. Remove the scheduled shift for this date.</label>
        </>}
        {omit && <>
          <label>Session pair
            <select value={pair} onChange={e=>set("pair",e.target.value)}>
              <option value="">Choose the matching records</option>
              {pairs.map((x,i)=><option key={x.excluded+x.retained} value={i}>{kind==="Exclude"?"Exclude":"Reinstate"} {x.excluded} · {kind==="Exclude"?"keep":"paired with"} {x.retained}</option>)}
            </select>
          </label>
          <p>The punch summary changes after review. Both sessions stay on file. This decision cannot establish working hours.</p>
        </>}
        <label>Evidence and reason
          <textarea maxLength={500} rows={3} value={reason} placeholder="Describe the assistance, evidence or correction. Do not estimate missing times." onChange={e=>set("reason",e.target.value)}/>
        </label>
        <label className="ap-check"><input type="checkbox" checked={confirmed} onChange={e=>set("confirmed",e.target.checked)}/>{notice[kind]}</label>
        <button type="button" disabled={!valid || busy} onClick={save}>{busy?"Saving…":"Save draft review"}</button>
      </>}
    </details>}
    {log.length>0 && <details className="ap-block"><summary>Reconciliation history ({log.length})</summary>
      {[...log].reverse().map((row,i)=><div className="ap-row" key={row._id||i}>
        <strong>{row.workDate||periodKey} · {names[row.kind]}</strong> · {row.by} · {stamp(row.at)}
        <div>{detail(row)}</div><div>{row.reason}</div>
      </div>)}</details>}
  </section>;
}
