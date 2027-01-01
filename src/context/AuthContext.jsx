import { createContext, useCallback, useContext, useEffect, useState } from "react";
import api from "../api";

const AuthContext = createContext(null);
const storedToken = () => localStorage.getItem("ek_token") || "";
const clearLocal = () => {
  localStorage.removeItem("ek_token");
  localStorage.removeItem("ek_user");
};
function initialSession() {
  const token = storedToken();
  try {
    const user = JSON.parse(localStorage.getItem("ek_user") || "null");
    if (token && user?.userId) return {token,user};
  } catch { /* Invalid local session. */ }
  clearLocal();
  return {token:"",user:null};
}

export function AuthProvider({ children }) {
  const [{user,token},setSession] = useState(initialSession);
  const [loading,setLoading] = useState(Boolean(token));
  const [validationError,setValidationError] = useState(false);
  const [signOutWarning,setSignOutWarning] = useState(false);

  const forget = useCallback(()=>{
    setSession({user:null,token:""});
    setLoading(false);
    setValidationError(false);
  },[]);

  // A response from the previous person on a shared computer must never restore
  // their name or permissions after Logout or a newer login.
  const accept = useCallback((next)=>{
    if (!token || token !== storedToken() || !next?.userId || next.userId !== user?.userId) return false;
    localStorage.setItem("ek_user",JSON.stringify(next));
    setSession({token,user:next});
    return true;
  },[token,user?.userId]);

  useEffect(()=>{
    const changed = () => {
      if (storedToken() !== token) forget();
    };
    window.addEventListener("storage",changed);
    window.addEventListener("pageshow",changed);
    window.addEventListener("ek-session-ended",changed);
    return ()=>{
      window.removeEventListener("storage",changed);
      window.removeEventListener("pageshow",changed);
      window.removeEventListener("ek-session-ended",changed);
    };
  },[forget,token]);

  useEffect(()=>{
    if (!token || !loading) return;
    let active=true;
    api.get("/api/auth/me/attendance-today",{timeout:15000}).then(res=>{
      if (!active || token!==storedToken()) return;
      if (!accept(res.data?.data?.user)) setValidationError(true);
      setLoading(false);
    }).catch(()=>{
      if (active && token===storedToken()) {
        setValidationError(true);
        setLoading(false);
      }
    });
    return ()=>{active=false;};
  },[token,loading,accept]);

  const login = async (email,password) => {
    const res = await api.post("/api/auth/login",{email,password},{timeout:30000});
    const t=res.data.token, u=res.data.data;
    localStorage.setItem("ek_user",JSON.stringify(u));
    localStorage.setItem("ek_token",t);
    setSignOutWarning(false);
    setValidationError(false);
    setLoading(false);
    setSession({token:t,user:u});
    return u;
  };

  const logout = () => {
    // Clear this device first. The server call must use this exact session,
    // even if another employee signs in before the response arrives.
    if (token && storedToken()===token) clearLocal();
    forget();
    if (!token) return;
    void api.post("/api/auth/logout",{},{
      timeout:8000,headers:{Authorization:"Bearer "+token}
    }).catch(err=>{
      if (!storedToken() && err?.response?.status!==401) setSignOutWarning(true);
    });
  };

  const refreshMyDuty = useCallback(async ()=>{
    const res=await api.get("/api/auth/me/attendance-today",{timeout:15000});
    if (!accept(res.data?.data?.user)) throw new Error("Account changed.");
    return res.data.data;
  },[accept]);

  const updatePresence = async onlineStatus => {
    const res=await api.post("/api/auth/presence",{onlineStatus},{timeout:10000});
    if (accept(res.data?.data)) return res.data.data;
  };

  useEffect(()=>{
    if (!token || loading || validationError) return;
    let active=true;
    const ping=async ()=>{
      if (token!==storedToken()) return;
      try {
        const res=await api.post("/api/auth/presence-ping",{},{timeout:10000});
        if (active) accept(res.data?.data);
      } catch { /* Retry on the next heartbeat. The API handles revoked sessions. */ }
    };
    ping();
    const timer=setInterval(ping,120000);
    return ()=>{active=false;clearInterval(timer);};
  },[token,loading,validationError,accept]);

  const value={user,token,loading,isAuthenticated:Boolean(token && user && !validationError),
    login,logout,refreshMyDuty,updatePresence};
  return <AuthContext.Provider value={value}>
    {signOutWarning && !token && <div role="alert" style={{padding:12,background:"#fff2c9",color:"#613500"}}>
      Signed out on this browser. EKOS could not confirm server sign-out. An admin can end staff sessions in Duty.
    </div>}
    {loading && token ? <div role="status" style={{padding:24}}>
      Checking your account…{" "}<button type="button" onClick={logout}>Logout</button>
    </div> : validationError && token ? <div role="alert" style={{padding:24}}>
      <p>EKOS could not verify your account. Check your connection.</p>
      <button type="button" onClick={()=>{setValidationError(false);setLoading(true);}}>Retry</button>{" "}
      <button type="button" onClick={logout}>Logout</button>
    </div> : children}
  </AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() { return useContext(AuthContext); }
