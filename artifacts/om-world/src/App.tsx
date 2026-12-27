import { useCallback, useEffect, useState } from "react";
import { clearSession, loadSession, type AuthSession } from "@/lib/auth";
import LoginPage from "@/pages/LoginPage";
import DashboardPage from "@/pages/DashboardPage";
import PreloaderPreview from "@/pages/PreloaderPreview";
import ExplainerTestPage from "@/pages/ExplainerTestPage";
import Preloader from "@/components/Preloader";

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(() => loadSession());
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [showPreloader, setShowPreloader] = useState(true);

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

  const handlePreloaderFinish = useCallback(() => {
    setShowPreloader(false);
  }, []);

  const pathname =
    typeof window !== "undefined"
      ? window.location.pathname.replace(/\/+$/, "").toLowerCase()
      : "";
  const isPreloaderPreview = pathname === "/preloader";
  const isTestPreview = pathname === "/test";

  const handleLogout = () => {
    clearSession();
    setSession(null);
  };

  if (isPreloaderPreview) {
    return <PreloaderPreview />;
  }

  if (isTestPreview) {
    return <ExplainerTestPage />;
  }

  return (
    <>
      {showPreloader && <Preloader onFinish={handlePreloaderFinish} />}
      {!session ? (
        <LoginPage onSuccess={setSession} isOnline={isOnline} />
      ) : (
        <DashboardPage session={session} onLogout={handleLogout} isOnline={isOnline} />
      )}
    </>
  );
}
