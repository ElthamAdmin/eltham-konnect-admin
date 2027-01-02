import { useEffect, useState } from "react";
import api from "../api";
import "./AttendancePractice.css";

const localTime = time => time ? new Date(time).toLocaleTimeString("en-JM",{
  hour:"numeric",minute:"2-digit",timeZone:"America/Jamaica"
}) : "—";
const stamp = t => new Date(t).toLocaleString("en-JM",{timeZone:"America/Jamaica"});
const hasLog = d => Boolean(d.attendanceNumber || d.clockInTime || d.sourceWorkedMinutes);
const hours = mins => mins===null?"Pending": (Number(mins || 0)/60).toFixed(2)+" h";
const message = e => e.response?.data?.message || "Could not confirm the change. Refresh before trying again.";

function ClockSettings({profile,busy,save}) {
  const [liveFrom,setLiveFrom] = useState(profile.liveFrom);
  const [reason,setReason] = useState("");
  const [checked,setChecked] = useState(false);
  const verb = profile.from ? "Update onboarding date" : "Enable practice";
  return <details className="ap-block">
    <summary>Practice mode and onboarding</summary>
    <p>Applies to {profile.name} from today in Jamaica, regardless of the attendance month selected above. The first live day returns the clock to regular attendance. HR status, pay rates and eligibility stay unchanged.</p>
    <div className="ap-fields">
      <label>First live day (onboarding)
        <input type="date" value={liveFrom} min={profile.today} onChange={e=>setLiveFrom(e.target.value)}/>
        <small>Leave blank to continue practice until you set a date.</small>
      </label>
      <label>Reason for change
        <input type="text" value={reason} maxLength={500} placeholder="Purpose or approval reference" onChange={e=>setReason(e.target.value)}/>
      </label>
    </div>
    <label className="ap-check"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>
      I confirm the clock setting for {profile.name}. I will record actual work and required testing separately.
    </label>
    <button type="button" disabled={busy || !checked || reason.trim().length<8 || (profile.from ? liveFrom===profile.liveFrom : !profile.linked || liveFrom===profile.today)}
      onClick={()=>save({confirmed:checked,day:profile.today,version:profile.version,liveFrom,reason})}>{verb}</button>
    {!profile.linked && <p>Link a system account before enabling practice.</p>}
    {profile.changes?.length>0 && <details><summary>Clock history ({profile.changes.length})</summary>
      {[...profile.changes].reverse().map((c,i)=><div className="ap-row" key={i}>
        {stamp(c.at)} · {c.by} · Practice from {c.from} · First live day {c.liveFrom || "open"} · {c.reason}
      </div>)}</details>}
  </details>;
}

function DayReview({period,profile,busy,save}) {
  const days=period.dailyEntries;
  const pending=x=> x.reviewKind==="Unrecorded" || (!x.reviewKind && (period.assistanceHold || period.duplicateExclusions?.some(ex=>ex.workDate===x.workDate)));
  const drills=period.drillDates || [];
  const practice=period.practiceDates || [];
  const mixed=days.some(d=>d.reviewKind && !practice.includes(d.workDate));
  const waiting=days.filter(d=>!d.reviewKind && (drills.includes(d.workDate) || (hasLog(d) && (mixed || practice.includes(d.workDate)))));
  const [date,setDate]=useState("");
  const [kind,setKind]=useState("");
  const [minutes,setMinutes]=useState("");
  const [reason,setReason]=useState("");
  const [confirmed,setConfirm]=useState(false);
  const [unscheduled,setUnscheduled]=useState(false);
  const d=days.find(x=>x.workDate===date);
  const protectedWork=["Unrecorded","Correction"].includes(d?.reviewKind);
  const prior=[...(period.dayReviews || [])].reverse().find(r=>r.workDate===date);
  const original=d?.reviewKind ? (prior?.original || d) : d;
  const reset=()=>{setKind("");setReason("");setMinutes("");setConfirm(false);setUnscheduled(false);};
  const closed=period.periodEnd<profile.today;
  const assisting=kind==="Assistance";
  const excluded=["No shift","Simulation"].includes(kind);
  const possible=d && !d.approvedLeave && !period.adjustments?.some(a=>a.workDate===date && ["Pending","Approved"].includes(a.status));
  const valid=possible && kind && confirmed && reason.trim().length>=8 &&
    (!assisting || (Number.isInteger(Number(minutes)) && Number(minutes)>0 && Number(minutes)<=1440));
  const items=profile.drills.find(s=>s.day===date);
  const reported=period.reportedWorkDates?.includes(date) || items?.reports?.length>0;
  const submit=async()=>{
    const ok=await save({periodKey:period.periodKey,employeeId:period.employeeId,workDate:date,kind,
      confirmed,minutes:assisting?Number(minutes):0,unscheduled:assisting && unscheduled,reason,
      revision:period.dayReviews?.length || 0,updatedAt:period.updatedAt});
    if(ok){reset();setDate("");}
  };
  return <details className="ap-block">
    <summary>Review test days and actual assistance{waiting.length ? " · "+waiting.length+" to verify" : ""}</summary>
    <p>Attendance period {period.periodStart} to {period.periodEnd}. For unrecorded hours or corrected punches, use Attendance reconciliation above. Verify one date at a time. Original clock events stay on file. A decision changes the draft totals and creates a review entry. No money moves.</p>
    {!closed ? <p>Review days after this period ends. Refresh Attendance first to include the latest records.</p> : <>
      {waiting.length>0 && <p className="ap-hint">Verify {waiting.map(x=>x.workDate).join(", ")} before submitting.</p>}
      <div className="ap-fields">
        <label>Work date
          <select value={date} onChange={e=>{reset();setDate(e.target.value);}}>
            <option value="">Choose a date</option>
            {days.map(x=><option key={x.workDate} value={x.workDate}>{x.workDate} · {x.reviewKind || x.dayStatus} · {pending(x)?"Pending":hours(x.payableWorkedMinutes)}{drills.includes(x.workDate)?" · Drill":""}</option>)}
          </select>
        </label>
        {d && possible && <label>Review decision
          <select value={kind} onChange={e=>{reset();setKind(e.target.value);}}>
            <option value="">Choose after verifying</option>
            {!reported && !protectedWork && (hasLog(d) || drills.includes(date)) && <option value="Simulation">Simulation only · no work performed</option>}
            <option value="Assistance">Actual assistance or required testing</option>
            {!protectedWork && original.dayStatus==="Absent" && !hasLog(d) && !drills.includes(date) && <option value="No shift">No shift was scheduled</option>}
            {!protectedWork && !period.duplicateExclusions?.some(ex=>ex.workDate===date) && original.dayStatus==="Present" && hasLog(d) && original.payablePhysicalWorkedMinutes>0 && !practice.includes(date) && !drills.includes(date) && <option value="Keep">Confirm original payable time</option>}
            {d.reviewKind && <option value="Restore">Restore original day</option>}
          </select>
        </label>}
      </div>
      {d && <div className="ap-hint">
        <strong>{date}</strong> · Original punches {localTime(d.clockInTime)} – {localTime(d.clockOutTime)} · Source {hours(d.sourceWorkedMinutes)} · Draft time {pending(d)?"Pending":hours(d.payableWorkedMinutes)}
        {d.attendanceNumber && <div>Source records {d.attendanceNumber}</div>}
        {items?.events?.length>0 && <div>Practice events {items.events.map(e=>e.action+" "+localTime(e.at)).join(" · ")}</div>}
        {items?.reports?.map((r,i)=><div key={i}><strong>Work reported · {r.minutes} min</strong> · {stamp(r.at)} · {r.evidence}</div>)}
        {reported && <strong>Verify the latest full-day total. Each report replaces the previous total.</strong>}
        {original.exceptionNotes && <div>{original.exceptionNotes}</div>}
        {!possible && <div>Leave or an existing adjustment requires a separate review.</div>}
      </div>}
      {kind && possible && <>
        {assisting && <div className="ap-fields">
          <label>Verified work in minutes
            <input type="number" min="1" max="1440" step="1" value={minutes} onChange={e=>setMinutes(e.target.value)}/>
            <small>Full day total after unpaid breaks. This replaces the draft minutes for this date. Include actual work during tests.</small>
          </label>
          {original.scheduledWorkday && <label className="ap-check"><input type="checkbox" checked={unscheduled} onChange={e=>setUnscheduled(e.target.checked)}/>Assistance was unscheduled. Remove the regular shift for this date.</label>}
        </div>}
        <label>Evidence and reason
          <textarea rows="2" maxLength={500} value={reason} placeholder="What happened, how you verified it and any actual work times" onChange={e=>setReason(e.target.value)}/>
        </label>
        <label className="ap-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirm(e.target.checked)}/>
          {excluded ? "I verified there was no work, required training or scheduled duty on this day. Payable time and absence will both be zero." :
          kind==="Restore" ? "Restore the original draft values and keep the full decision history." :
          "I verified all working time, including any required testing, and checked the breaks."}
        </label>
        <button type="button" disabled={!valid || busy} onClick={submit}>Save day review</button>
      </>}
    </>}
  </details>;
}

export default function AttendancePractice({employeeId,period,reload,onSettingsChange}) {
  const [profile,setProfile]=useState(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const url="/api/hr/attendance-practice/"+encodeURIComponent(employeeId);
  const from=period?.periodStart, to=period?.periodEnd;
  useEffect(()=>{
    let open=true;
    api.get(url,{params:from && to ? {from,to} : {}}).then(({data})=>{
      if(open && data?.data?.employeeId===employeeId) setProfile(data.data);
    }).catch(e=>{if(open)setError(message(e));});
    return ()=>{open=false;};
  },[url,employeeId,from,to,refresh,period?.updatedAt]);
  const post=async(body,day)=>{
    if(busy) return false;
    setBusy(true);setError("");setNotice("");
    try {
      const target=day?"/api/hr/attendance-periods/"+encodeURIComponent(period.periodNumber)+"/day-review":url;
      const response=await api.post(target,body);
      setNotice(response.data.message);
      if(day) await reload();
      else {setProfile(null);setRefresh(x=>x+1);onSettingsChange();}
      return true;
    } catch(e) {setError(message(e));return false;}
    finally {setBusy(false);}
  };
  const reviews=period?.dayReviews||[];
  return <section className="ap-card" aria-label="Attendance practice">
    <div className="ap-head"><strong>Attendance practice</strong>
      {profile && <span className={profile.from?"ap-practice":"ap-live"}>{profile.from?"Practice":"Live"} · {profile.name}</span>}
    </div>
    {notice && <p role="status" className="ap-ok">{notice}</p>}
    {error && <p role="alert" className="ap-err">{error}</p>}
    {!profile && !error && <p>Checking the clock setting…</p>}
    {profile && <>
      <p>{profile.from ? "Practice started "+profile.from+". "+(profile.liveFrom?"Live attendance starts "+profile.liveFrom+".":"No onboarding date set.")+" Simulated punches stay outside payroll." :
        "Live clock as of "+profile.today+" (Jamaica)."+(profile.latest?.liveFrom?" Onboarding date "+profile.latest.liveFrom+".":"")}</p>
      <ClockSettings key={profile.version} profile={profile} busy={busy} save={b=>post(b,false)}/>
      {period?.status==="Draft" && !period.payrollNumber && <DayReview key={period.updatedAt} period={period} profile={profile} busy={busy} save={b=>post(b,true)}/>}
      {profile.drills.length>0 && <details className="ap-block"><summary>Practice activity · {from ? "selected period" : "today"}</summary>
        {profile.drills.map(s=><div className="ap-row" key={s.day}>{s.day} · {s.events.map(e=>e.action+" "+localTime(e.at)).join(" · ")}
          {s.reports?.map((r,i)=><div key={i}><strong>Work total {r.minutes} min</strong> · {stamp(r.at)} · {r.evidence}</div>)}
        </div>)}
      </details>}
      {reviews.length>0 && <details className="ap-block"><summary>Day review history ({reviews.length})</summary>
        {[...reviews].reverse().map((r,i)=><div className="ap-row" key={i}>
          <strong>{r.workDate} · {r.kind}</strong> · {hours(r.before.payableWorkedMinutes)} → {hours(r.after.payableWorkedMinutes)} · {r.by} · {stamp(r.at)}
          <div>{r.reason}</div>
        </div>)}
      </details>}
    </>}
  </section>;
}
