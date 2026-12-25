import { useEffect, useState } from "react";
import { clearSession, loadSession, type AuthSession } from "@/lib/auth";
import LoginPage from "@/pages/LoginPage";
import DashboardPage from "@/pages/DashboardPage";

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(() => loadSession());
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const handleLogout = () => {
    clearSession();
    setSession(null);
  };

  if (!session) {
    return <LoginPage onSuccess={setSession} isOnline={isOnline} />;
  }

  return <DashboardPage session={session} onLogout={handleLogout} isOnline={isOnline} />;
}
