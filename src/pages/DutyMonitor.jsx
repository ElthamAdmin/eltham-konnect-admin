import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../api";
import { useAuth } from "../context/AuthContext";

const openShift = a => a && !a.clockOutTime && ["At Lunch","On Duty"].includes(a.sessionStatus);

export default function DutyMonitor() {
  const { user } = useAuth();

  const [workDate, setWorkDate] = useState("");
  const [attendance, setAttendance] = useState([]);
  const [users, setUsers] = useState([]);

  const [historyAttendance, setHistoryAttendance] = useState([]);
  const [working,setWorking] = useState(false);
  const [onlyAutomatic,setOnlyAutomatic] = useState(false);
  const [onlyDuplicates,setOnlyDuplicates]=useState(false);
  const historyRequest = useRef(0);
  const dutyRequest = useRef(0);
  const visibleHistory = historyAttendance.filter(row=>(!onlyAutomatic || row.clockOutInfo?.automatic) && (!onlyDuplicates || row.duplicateWith?.length));
  const mismatches = historyAttendance.filter(row=>row.clockOutInfo?.mismatch).length;
  const [summary, setSummary] = useState([]);
  const [historyRange, setHistoryRange] = useState({
    filter: "today",
    startDate: "",
    endDate: "",
    userId: "",
    branch: "",
  });

  const fetchDuty = useCallback(async () => {
    const id=++dutyRequest.current;
    try {
      const res = await api.get("/api/auth/attendance-today");
      if (id!==dutyRequest.current) return;
      setWorkDate(res.data?.data?.workDate || "");
      setAttendance(res.data?.data?.attendance || []);
      setUsers(res.data?.data?.users || []);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.message || "Could not load duty monitor.");
    }
  },[]);

  const fetchHistory = useCallback(async () => {
    const id=++historyRequest.current;
    setHistoryAttendance([]);
    setSummary([]);
    if (historyRange.filter==="custom" && (!historyRange.startDate || !historyRange.endDate || historyRange.startDate > historyRange.endDate)) return;
    try {
      const params = {
        filter: historyRange.filter,
      };

      if (historyRange.filter === "custom") {
        params.startDate = historyRange.startDate;
        params.endDate = historyRange.endDate;
      }

      if (historyRange.userId) {
        params.userId = historyRange.userId;
      }

      if (historyRange.branch) {
        params.branch = historyRange.branch;
      }

      const res = await api.get("/api/auth/attendance-history", { params });

      if (id!==historyRequest.current) return;
      setHistoryAttendance(res.data?.data?.attendance || []);

      setSummary(res.data?.data?.summary || []);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.message || "Could not load attendance history.");
    }
  },[historyRange]);

  useEffect(() => {
    fetchDuty();
    const interval = setInterval(fetchDuty, 15000);
    return () => clearInterval(interval);
  }, [fetchDuty]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const attendanceMap = useMemo(() => {
    const map = Object.create(null);
    // The server sorts newest first. Keep the newest open shift, otherwise the latest entry.
    for (const row of attendance) {
      const prev=map[row.userId];
      if (!prev || (!openShift(prev) && openShift(row))) map[row.userId]=row;
    }
    return map;
  }, [attendance]);

  const getLiveStatus = (u) => {
    const a = attendanceMap[u.userId];
    return a?.sessionStatus || (["Clocked In","At Lunch"].includes(u?.dutyStatus) ? "Off Duty" : u?.dutyStatus || "Off Duty");
  };

  const badge = (status) => {
  const normalizedStatus = String(status || "")
    .trim()
    .toLowerCase();

  const color =
    normalizedStatus === "on duty" ||
    normalizedStatus === "clocked in"
      ? "#16a34a"
      : normalizedStatus === "at lunch" ||
        normalizedStatus === "lunch out"
      ? "#f59e0b"
      : normalizedStatus === "completed"
      ? "#475569"
      : "#dc2626";

    return (
      <span
        style={{
          backgroundColor: color,
          color: "white",
          padding: "4px 10px",
          borderRadius: "6px",
          fontWeight: "bold",
        }}
      >
        {status}
      </span>
    );
  };

  const formatDate = (value) => {
    if (!value) return "";
    try {
      return String(value).slice(0, 10);
    } catch {
      return value;
    }
  };

  const formatTime = (value) => {
    if (!value) return "";
    try {
      return new Date(value).toLocaleTimeString("en-US",{timeZone:"America/Jamaica",hour:"numeric",minute:"2-digit",second:"2-digit"});
    } catch {
      return "";
    }
  };

  const formatMinutes = (minutes) => {
    const numericMinutes = Number(minutes || 0);
    const hours = Math.floor(numericMinutes / 60);
    const mins = numericMinutes % 60;
    return `${hours}h ${mins}m`;
  };

  const adminAction = async (u,shift,signOut) => {
    const prompt = signOut
      ? "Sign out "+u.fullName+" on all devices? Attendance and worked time will stay unchanged."
      : "End the current shift for "+u.fullName+"? This records a clock-out and leaves their account signed in.";
    if (working || !window.confirm(prompt)) return;
    setWorking(true);
    try {
      const path=signOut?"force-sign-out":"force-clock-out";
      const body=signOut ? {lastLoginAt:u.lastLoginAt || null,securityVersion:u.securityVersion || 0}
        : {day:workDate,attendanceNumber:shift.attendanceNumber};
      const res=await api.post("/api/auth/"+path+"/"+encodeURIComponent(u.userId),body,{timeout:20000});
      if (!signOut) window.dispatchEvent(new Event("ek-clock-changed"));
      alert(res.data.message);
    } catch (err) {
      alert(err?.response?.data?.message || "Could not confirm the action. Check the current status before trying again.");
    } finally {
      setWorking(false);
      fetchDuty();
      if (!signOut) fetchHistory();
    }
  };

  const handleHistoryChange = (e) => {
    const { name, value } = e.target;
    setHistoryRange((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  if (!user?.permissions?.includes("users") && user?.role !== "Admin") {
    return (
      <div
        style={{
          backgroundColor: "white",
          padding: "20px",
          borderRadius: "10px",
          border: "1px solid #e5e7eb",
        }}
      >
        <h2 style={{ marginTop: 0 }}>Duty Monitor</h2>
        <p>You do not have permission to view this page.</p>
      </div>
    );
  }

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "16px",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <h1 style={{ margin: 0 }}>Duty Monitor</h1>
        <button
          onClick={() => {
            fetchDuty();
            fetchHistory();
          }}
          style={{
            backgroundColor: "#16c784",
            color: "white",
            border: "none",
            padding: "10px 16px",
            borderRadius: "6px",
            cursor: "pointer",
            fontWeight: "bold",
          }}
        >
          Refresh
        </button>
      </div>

      <div
        style={{
          backgroundColor: "white",
          padding: "14px 18px",
          borderRadius: "10px",
          border: "1px solid #e5e7eb",
          marginBottom: "18px",
        }}
      >
        <strong>Date:</strong> {workDate || "—"} &nbsp; | &nbsp;
        <strong>Auto refresh:</strong> every 15 seconds
        <div style={{marginTop:6,fontSize:13,color:"#40516b"}}>
          Times are shown in Jamaica time. Accounts with no update for five minutes display Inactive. This leaves their login and shift unchanged. Day shifts close automatically at 6 PM.
          Force Clock Out ends the shift. Sign Out ends staff access on all devices and leaves the shift unchanged.
        </div>
      </div>

      <div
        style={{
          backgroundColor: "white",
          padding: "20px",
          borderRadius: "10px",
          border: "1px solid #e5e7eb",
          marginBottom: "20px",
        }}
      >
        <h2 style={{ marginTop: 0 }}>Staff on Duty</h2>

        <div
  style={{
    overflowX: "auto",
    overflowY: "auto",
    maxHeight: "70vh",
    border: "1px solid #e5e7eb",
    borderRadius: "10px",
  }}
>
          <table border="1" cellPadding="10" style={{ minWidth: "1350px", width: "100%" }}>
            <thead
  style={{
    backgroundColor: "#eef4ff",
    position: "sticky",
    top: 0,
    zIndex: 5,
  }}
>
              <tr>
                <th>User ID</th>
                <th>Full Name</th>
                <th>Role</th>
                <th>Branch</th>
                <th>Account activity</th>
                <th>Shift</th>
                <th>Clock In</th>
                <th>Lunch Out</th>
                <th>Lunch In</th>
                <th>Clock Out</th>
                <th>Lunch Minutes</th>
                <th>Worked Minutes</th>
                <th
  style={{
    position: "sticky",
    right: 0,
    backgroundColor: "#eef4ff",
    zIndex: 6,
    minWidth: "160px",
  }}
>
  Admin Action
</th>
              </tr>
            </thead>
            <tbody>
              {users.length > 0 ? (
                users.map((u) => {
                  const a = attendanceMap[u.userId];
                  const s = getLiveStatus(u);
                  const canForce = user.role==="Admin" && openShift(a);
                  const canSignOut = user.role==="Admin" && u.userId!==user.userId && u.role!=="Admin";

                  return (
                    <tr key={u._id}>
                      <td>{u.userId}</td>
                      <td>{u.fullName}</td>
                      <td>{u.role}</td>
                      <td>{u.branch}</td>
                      <td>
                        <strong>{u.accountActivity || u.onlineStatus || "Unknown"}</strong>
                        {u.lastSeenAt && <div style={{color:"#536178",fontSize:12,whiteSpace:"nowrap"}}>
                          {new Date(u.lastSeenAt).toLocaleDateString("en-GB",{timeZone:"America/Jamaica"})} · {formatTime(u.lastSeenAt)}
                        </div>}
                      </td>
                      <td>{badge(s)}</td>
                      <td>{formatTime(a?.clockInTime)}</td>
                      <td>{formatTime(a?.lunchOutTime)}</td>
                      <td>{formatTime(a?.lunchInTime)}</td>
                      <td>{formatTime(a?.clockOutTime)}</td>
                      <td>{a?.lunchMinutes ?? ""}</td>
                      <td>{a?.workedMinutes ?? ""}</td>
                      <td
  style={{
    position: "sticky",
    right: 0,
    backgroundColor: "white",
    zIndex: 4,
    minWidth: "160px",
    boxShadow: "-4px 0 8px rgba(15,23,42,0.08)",
  }}
>
                        <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                          {canForce && <button type="button" disabled={working}
                            onClick={()=>adminAction(u,a,false)}
                            style={{background:"#aa3022",color:"white",border:0,padding:"7px 10px",borderRadius:5,fontWeight:700,cursor:"pointer"}}>
                            Force Clock Out
                          </button>}
                          {canSignOut && <button type="button" disabled={working}
                            onClick={()=>adminAction(u,a,true)}
                            style={{background:"#eef4ff",color:"#164187",border:"1px solid #bfcee5",padding:"7px 10px",borderRadius:5,fontWeight:700,cursor:"pointer"}}>
                            Sign Out
                          </button>}
                          {!canSignOut && !canForce && <span>—</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="13">No staff users found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div style={{ marginTop: "12px", color: "#64748b", fontSize: "13px" }}>
          “Completed” means that shift ended. Attendance history lists each shift separately.
        </div>
      </div>

      <div
        style={{
          backgroundColor: "white",
          padding: "20px",
          borderRadius: "10px",
          border: "1px solid #e5e7eb",
          marginBottom: "20px",
        }}
      >
        <h2 style={{ marginTop: 0 }}>Attendance History Filters</h2>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: "15px",
          }}
        >
          <select
            name="filter"
            value={historyRange.filter}
            onChange={handleHistoryChange}
            style={{ padding: "10px" }}
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="thisWeek">This Week</option>
            <option value="lastWeek">Last Week</option>
            <option value="thisMonth">This Month</option>
            <option value="lastMonth">Last Month</option>
            <option value="thisYear">This Year</option>
            <option value="custom">Custom Range</option>
          </select>

          <select
            name="userId"
            value={historyRange.userId}
            onChange={handleHistoryChange}
            style={{ padding: "10px" }}
          >
            <option value="">All Staff</option>
            {users.map((u) => (
              <option key={u._id} value={u.userId}>
                {u.fullName} ({u.userId})
              </option>
            ))}
          </select>

          <select
            name="branch"
            value={historyRange.branch}
            onChange={handleHistoryChange}
            style={{ padding: "10px" }}
          >
            <option value="">All Branches</option>
            <option value="Eltham Park">Eltham Park</option>
            <option value="Brown's Town Square">Brown's Town Square</option>
            <option value="Browns Town Square">Browns Town Square</option>
          </select>

          <div
            style={{
              padding: "10px",
              border: "1px solid #cbd5e1",
              borderRadius: "6px",
              backgroundColor: "#f8fafc",
              display: "flex",
              alignItems: "center",
              fontWeight: "bold",
            }}
          >
            Records: {historyAttendance.length}
          </div>

          {historyRange.filter === "custom" && (
            <>
              <input
                type="date"
                name="startDate"
                value={historyRange.startDate}
                onChange={handleHistoryChange}
                style={{ padding: "10px" }}
              />
              <input
                type="date"
                name="endDate"
                value={historyRange.endDate}
                onChange={handleHistoryChange}
                style={{ padding: "10px" }}
              />
            </>
          )}
        </div>
      </div>

      <div
        style={{
          backgroundColor: "white",
          padding: "20px",
          borderRadius: "10px",
          border: "1px solid #e5e7eb",
          marginBottom: "20px",
        }}
      >
        <h2 style={{ marginTop: 0 }}>Staff Work Summary</h2>
        <p style={{fontSize:13,color:"#435972"}}>Each punch date counts once, even with multiple sessions. Time here comes from punches, before HR corrections. Confirmed copies are omitted from counted time. Use HR for verified hours.</p>

        <div
  style={{
    overflowX: "auto",
    overflowY: "auto",
    maxHeight: "55vh",
    border: "1px solid #e5e7eb",
    borderRadius: "10px",
  }}
>
          <table border="1" cellPadding="10" style={{ minWidth: "1000px", width: "100%" }}>
            <thead
  style={{
    backgroundColor: "#eef4ff",
    position: "sticky",
    top: 0,
    zIndex: 5,
  }}
>
              <tr>
                <th>User ID</th>
                <th>Full Name</th>
                <th>Role</th>
                <th>Branch</th>
                <th>Sessions</th>
                <th>Punch dates</th>
                <th>Dates with a completed shift</th>
                <th>Excluded copies</th>
                <th>Raw minutes</th>
                <th>Counted minutes</th>
                <th>Counted time</th>
                <th>Total Lunch Minutes</th>
                <th>Total Lunch Time</th>
              </tr>
            </thead>
            <tbody>
              {summary.length > 0 ? (
                summary.map((item) => (
                  <tr key={item.userId}>
                    <td>{item.userId}</td>
                    <td>{item.fullName}</td>
                    <td>{item.role}</td>
                    <td>{item.branch}</td>
                    <td>{item.sessionCount ?? "—"}</td>
                    <td>{item.totalDays}</td>
                    <td>{item.completedDays ?? "—"}</td>
                    <td>{item.excludedCount ?? "—"}</td>
                    <td>{item.rawMinutes ?? "—"}</td>
                    <td>{item.totalWorkedMinutes}</td>
                    <td>{item.totalWorkedLabel}</td>
                    <td>{item.totalLunchMinutes}</td>
                    <td>{item.totalLunchLabel}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="13">No attendance summary found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div
        style={{
          backgroundColor: "white",
          padding: "20px",
          borderRadius: "10px",
          border: "1px solid #e5e7eb",
        }}
      >
        <h2 style={{marginTop:0}}>Attendance History Records</h2>
        <div style={{marginBottom:12,color:"#40516b",fontSize:14}}>
          <label style={{display:"inline-flex",alignItems:"center",gap:6,fontWeight:600}}>
            <input type="checkbox" checked={onlyAutomatic} onChange={e=>setOnlyAutomatic(e.target.checked)} />
            Automatic clock-outs only
          </label>
          <label style={{display:"inline-flex",alignItems:"center",gap:6,fontWeight:600,marginLeft:14}}>
            <input type="checkbox" checked={onlyDuplicates} onChange={e=>setOnlyDuplicates(e.target.checked)} />
            Possible duplicates only
          </label>{" · "}{visibleHistory.length} of {historyAttendance.length} sessions · Jamaica time
          {historyAttendance.some(row=>row.duplicateWith?.length>0) && <div style={{padding:10,background:"#eaf3ff",marginTop:8,borderRadius:6}}>
            Matching sessions found. Check the session IDs in HR → Attendance → Attendance reconciliation before excluding a copy.
          </div>}
          {mismatches>0 && <div role="status" style={{padding:12,marginTop:10,background:"#fff2c9",color:"#723d00",borderRadius:7}}>
            {mismatches} automatic clock-out{mismatches===1?"":"s"} outside the 6 PM cutoff. Verify actual work in HR before using these hours.
            Original timestamps are preserved. An unrecorded source cannot be identified from the time alone.
          </div>}
        </div>

        <div
  style={{
    overflowX: "auto",
    overflowY: "auto",
    maxHeight: "70vh",
    border: "1px solid #e5e7eb",
    borderRadius: "10px",
  }}
>
          <table border="1" cellPadding="10" style={{ minWidth: "1450px", width: "100%" }}>
            <thead
  style={{
    backgroundColor: "#eef4ff",
    position: "sticky",
    top: 0,
    zIndex: 5,
  }}
>
              <tr>
                <th>Work Date</th>
                <th>Session</th>
                <th>User ID</th>
                <th>Full Name</th>
                <th>Role</th>
                <th>Clock In</th>
                <th>Lunch Out</th>
                <th>Lunch In</th>
                <th>Clock Out</th>
                <th>Clock-out source</th>
                <th>Status</th>
                <th>Lunch Minutes</th>
                <th>Worked Minutes</th>
                <th>Worked Time</th>
              </tr>
            </thead>
            <tbody>
              {visibleHistory.length > 0 ? (
                visibleHistory.map((row) => (
                  <tr key={row._id}>
                    <td>{formatDate(row.workDate)}</td>
                    <td style={{whiteSpace:"nowrap"}}>{row.attendanceNumber}
                      {row.duplicateWith?.length>0 && <div style={{fontWeight:700,color:row.excluded?"#8f2513":"#885000"}}>
                        {row.excluded?"Excluded copy":"Matching session"}<div style={{fontWeight:400}}>{row.duplicateWith.join(", ")}</div>
                      </div>}
                    </td>
                    <td>{row.userId}</td>
                    <td>{row.fullName}</td>
                    <td>{row.role}</td>
                    <td>{formatTime(row.clockInTime)}</td>
                    <td>{formatTime(row.lunchOutTime)}</td>
                    <td>{formatTime(row.lunchInTime)}</td>
                    <td>{formatTime(row.clockOutTime)}</td>
                    <td style={{color:row.clockOutInfo?.mismatch?"#9e3100":"#274067",fontWeight:600,minWidth:150}}>
                      {row.clockOutInfo?.label || "Unknown"}
                    </td>
                    <td>{badge(row.sessionStatus)}</td>
                    <td>{row.lunchMinutes}</td>
                    <td>{row.workedMinutes}</td>
                    <td>{formatMinutes(row.workedMinutes)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="14">No matching attendance records.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}