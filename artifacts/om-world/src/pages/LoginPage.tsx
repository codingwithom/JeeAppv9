import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  Lock,
  Mail,
  Mic,
  ScanFace,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { createSession, verifyCredentials, type AuthSession } from "@/lib/auth";
import { BotrixSparkline } from "@/components/BotrixWidgets";

interface LoginPageProps {
  onSuccess: (session: AuthSession) => void;
  isOnline: boolean;
}

export default function LoginPage({ onSuccess, isOnline }: LoginPageProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await verifyCredentials(email, password);
      if (!result.ok) {
        setError(result.error || "Login failed.");
        return;
      }
      const session = createSession(remember);
      onSuccess(session);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="bx-shell rounded-[28px] w-full max-w-[980px] p-5 sm:p-7"
      >
        {/* Top bar matching Botrix header */}
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-black/[0.05]">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-white flex items-center justify-center shadow-sm border border-black/[0.04]">
              <span className="font-display font-extrabold text-[15px] tracking-tight text-[#111315]">
                OM
              </span>
            </div>
            <span className="text-[17px] font-semibold tracking-tight text-[#111315]">
              OM World
            </span>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold ${
              isOnline
                ? "bg-[#DCFCE7] text-[#15803D]"
                : "bg-[#FEE2E2] text-[#DC2626]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isOnline ? "bg-[#16A34A]" : "bg-[#EF4444]"
              }`}
            />
            {isOnline ? "Online" : (
              <span className="inline-flex items-center gap-1">
                <WifiOff className="h-3 w-3" /> Offline PWA
              </span>
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left summary panel */}
          <div className="lg:col-span-5 bx-panel p-6 flex flex-col justify-between">
            <div>
              <h1 className="text-[28px] font-semibold tracking-tight text-[#111315] leading-tight">
                Command Center
              </h1>
              <p className="text-[13px] text-[#5C6360] mt-2 leading-relaxed">
                Offline-first personal hub uniting your everyday media &amp; file utilities
                with <span className="font-semibold text-[#111315]">StudE</span> and{" "}
                <span className="font-semibold text-[#111315]">CloudUpload</span>.
              </p>

              <div className="mt-6 pt-5 border-t border-black/[0.05]">
                <div className="flex items-end justify-between">
                  <div>
                    <div className="text-[36px] font-medium tabular leading-none text-[#111315]">
                      98%
                    </div>
                    <div className="text-[12px] text-[#5C6360] mt-1.5">Offline Ready</div>
                  </div>
                  <div className="h-8 w-8 rounded-full bg-white flex items-center justify-center border border-black/[0.05]">
                    <CheckCircle2 className="h-4 w-4 text-[#111315]" />
                  </div>
                </div>
                <BotrixSparkline activeStart={10} activeEnd={26} total={34} />
              </div>
            </div>

            <div className="mt-6 space-y-2.5 pt-4 border-t border-black/[0.05] text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-[#5C6360]">Primary Auth</span>
                <span className="font-semibold text-[#15803D] bg-[#DCFCE7] px-2.5 py-0.5 rounded-full text-[11px]">
                  Active
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5C6360]">Biometric 2FA</span>
                <span className="font-semibold text-[#5C6360] bg-white/80 px-2.5 py-0.5 rounded-full text-[11px]">
                  Paused
                </span>
              </div>
            </div>
          </div>

          {/* Right login form */}
          <div className="lg:col-span-7 bx-subcard p-6 sm:p-8 flex flex-col justify-center">
            <div className="mb-6">
              <h2 className="text-[22px] font-semibold tracking-tight text-[#111315]">
                Sign in to OM World
              </h2>
              <p className="text-[13px] text-[#5C6360] mt-1">
                Enter your email and password to unlock your workspace.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C6360] mb-1.5"
                >
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D8480]" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="omkumar.working@gmail.com"
                    className="bx-input w-full pl-10 pr-4 py-2.5 text-[14px]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C6360] mb-1.5"
                >
                  Password *
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D8480]" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="bx-input w-full pl-10 pr-11 py-2.5 text-[14px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#7D8480] hover:text-[#111315] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5 text-[12px]">
                <label className="inline-flex items-center gap-2 text-[#5C6360] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 accent-[#222426] rounded"
                  />
                  Remember this device offline
                </label>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  SHA-256
                </span>
              </div>

              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl bg-[#FEE2E2] text-[#DC2626] px-3.5 py-2.5 text-[12px] font-medium"
                >
                  {error}
                </motion.div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="bx-btn-dark w-full rounded-xl py-3 px-4 text-[14px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? "Verifying..." : "Unlock OM World"}
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            {/* Paused optional 2nd factor pills */}
            <div className="mt-6 pt-5 border-t border-black/[0.05]">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#7D8480]">
                  Optional 2nd Factor
                </span>
                <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F3F5F2] text-[#5C6360]">
                  Paused for laptop session
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: "Voice ID", icon: Mic },
                  { label: "Face ID", icon: ScanFace },
                  { label: "Fingerprint", icon: Fingerprint },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl bg-[#F3F5F2] border border-black/[0.04] py-2.5 px-2 flex flex-col items-center text-center opacity-75"
                    >
                      <Icon className="h-4 w-4 text-[#222426] mb-1" />
                      <span className="text-[11px] font-medium text-[#111315]">{item.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
