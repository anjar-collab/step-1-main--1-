import { Logo } from "@/components/app/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { firebaseAuth, googleAuthProvider } from "@/integrations/firebase/client";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/components/theme-provider";
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  KeyRound,
  Loader2,
  LockKeyhole,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  UserRound,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

type AuthView = "email" | "otp" | "password" | "signup";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in | ANJAR AI — Intelligence OS" },
      {
        name: "description",
        content: "Sign in to ANJAR AI, your intelligent workspace for chat, analysis, and creative work.",
      },
      { property: "og:title", content: "Sign in | ANJAR AI — Intelligence OS" },
      {
        property: "og:description",
        content: "One intelligent platform. Endless possibilities.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [otp, setOtp] = useState("");
  const [view, setView] = useState<AuthView>("email");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) void navigate({ to: "/" });
  }, [user, loading, navigate]);

  const sendEmailCode = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      toast.error("Enter a valid email address to continue.");
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: false },
      });
      if (error) {
        toast.error("We couldn't send a sign-in code. Check your email and try again.");
        return;
      }
      setEmail(cleanEmail);
      setOtp("");
      setView("otp");
      toast.success("A verification code has been sent to your email.");
    } catch {
      toast.error("Email sign-in is temporarily unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const verifyEmailCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(otp)) {
      toast.error("Enter the 6-digit code from your email.");
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: otp,
        type: "email",
      });
      if (error) {
        toast.error("That code is invalid or has expired. Request a new one and try again.");
        return;
      }
      void navigate({ to: "/" });
    } catch {
      toast.error("We couldn't verify that code. Please request a new one.");
    } finally {
      setBusy(false);
    }
  };

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        toast.error("We couldn't sign you in. Check your email and password, then try again.");
        return;
      }
      void navigate({ to: "/" });
    } catch {
      toast.error("Sign-in is temporarily unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const signUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
          data: { display_name: name.trim() || email.split("@")[0] },
        },
      });
      if (error) {
        toast.error("We couldn't create your account. Check your details and try again.");
        return;
      }
      toast.success("Your account is ready. Check your email if confirmation is required.");
    } catch {
      toast.error("Account creation is temporarily unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const signInWithGoogle = async () => {
    setBusy(true);
    try {
      googleAuthProvider.setCustomParameters({ prompt: "select_account" });
      const credentialResult = await signInWithPopup(firebaseAuth, googleAuthProvider);
      const googleCredential = GoogleAuthProvider.credentialFromResult(credentialResult);
      const idToken = googleCredential?.idToken;
      if (!idToken) throw new Error("Google did not return an ID token.");

      const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken });
      if (error) {
        console.error("Google OAuth failed", error);
        toast.error("Google berhasil masuk, tetapi Supabase belum menerima login Google. Periksa konfigurasi provider Google di Supabase.");
        return;
      }
      void navigate({ to: "/" });
    } catch (error) {
      console.error("Firebase Google sign-in failed", error);
      const code = error instanceof Error && "code" in error ? String(error.code) : "";
      toast.error(
        code === "auth/unauthorized-domain"
          ? "Domain aplikasi belum diizinkan di Firebase Authentication."
          : "Login Google gagal. Periksa koneksi dan pengaturan Google di Firebase.",
      );
    } finally {
      setBusy(false);
    }
  };

  const signInAsGuest = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) {
        toast.error("Guest sign-in is temporarily unavailable. Please try again.");
        return;
      }
      toast.success("You're in as a guest. You have 5 free questions.");
      void navigate({ to: "/" });
    } catch {
      toast.error("Guest sign-in is temporarily unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    const cleanEmail = email.trim();
    if (!isValidEmail(cleanEmail)) {
      toast.error("Enter your email address first.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (error) {
        toast.error("We couldn't send a password reset email. Please try again.");
        return;
      }
      toast.success("Password reset instructions have been sent to your email.");
    } catch {
      toast.error("Password reset is temporarily unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const resendCode = () => void sendEmailCode();

  return (
    <main className="auth-page grid min-h-dvh w-full overflow-hidden bg-background lg:grid-cols-[1.04fr_.96fr]">
      <section className="auth-brand-panel" aria-label="ANJAR AI introduction">
        <div className="auth-brand-grid" aria-hidden="true" />
        <div className="auth-brand-glow auth-brand-glow-one" aria-hidden="true" />
        <div className="auth-brand-glow auth-brand-glow-two" aria-hidden="true" />
        <NeuralVisual />

        <div className="auth-brand-content">
          <div className="auth-brand-topline">
            <Logo className="size-10" alt="ANJAR AI" />
            <div className="min-w-0">
              <p className="auth-brand-name">ANJAR AI</p>
              <p className="auth-brand-edition">INTELLIGENCE OS</p>
            </div>
            <span className="auth-brand-status"><span aria-hidden="true" /> AI WORKSPACE</span>
          </div>

          <div className="auth-brand-copy">
            <div className="auth-eyebrow"><Sparkles className="size-3.5" /> THINK BEYOND</div>
            <h1>Your Intelligence.<br /><span>Your Future.</span></h1>
            <p>One intelligent platform. Endless possibilities.</p>
          </div>

          <div className="auth-brand-footer">
            <div className="auth-footer-rule" />
            <span>© 2026 ANJAR AI — Intelligence OS</span>
          </div>
        </div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-controls">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="auth-theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </Button>
        </div>

        <div className="auth-form-content">
          <div className="auth-card soft-pop">
            <div className="auth-card-mark"><span><Logo className="size-7" alt="" /></span></div>
            <div className="auth-card-heading">
              <p className="auth-card-kicker">YOUR SPACE, REIMAGINED</p>
              <h2>{view === "otp" ? "Check your email" : view === "signup" ? "Create your account" : view === "password" ? "Welcome back" : "Welcome Back"}</h2>
              <p>
                {view === "otp"
                  ? `Enter the 6-digit code we sent to ${email}.`
                  : view === "signup"
                    ? "Start your journey with ANJAR AI."
                    : "Sign in to continue to ANJAR AI."}
              </p>
            </div>

            {view === "email" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="auth-google-button w-full"
                  disabled={busy}
                  onClick={() => void signInWithGoogle()}
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <GoogleMark />}
                  Continue with Google
                </Button>

                <div className="auth-divider"><span>OR CONTINUE WITH EMAIL</span></div>

                <form
                  className="auth-form-fields"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void sendEmailCode();
                  }}
                >
                  <AuthField
                    id="email"
                    label="Email address"
                    placeholder="you@example.com"
                    value={email}
                    onChange={setEmail}
                    type="email"
                    autoComplete="email"
                    icon={Mail}
                    required
                  />
                  <Button type="submit" className="auth-primary-button w-full" disabled={busy}>
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <>Continue with Email <ArrowRight className="size-4" /></>}
                  </Button>
                </form>

                <div className="auth-alternate-actions">
                  <button type="button" onClick={() => setView("password")}>
                    <KeyRound className="size-3.5" /> Use password instead
                  </button>
                  <button type="button" onClick={() => setView("signup")}>
                    Create an account <ArrowRight className="size-3" />
                  </button>
                </div>
              </>
            ) : null}

            {view === "otp" ? (
              <form className="auth-form-fields" onSubmit={(event) => void verifyEmailCode(event)}>
                <div className="auth-code-badge"><ShieldCheck className="size-4" /> Secure email verification</div>
                <div className="space-y-2">
                  <Label htmlFor="email-code">Verification code</Label>
                  <Input
                    id="email-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    placeholder="000000"
                    value={otp}
                    onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    className="auth-code-input"
                    required
                  />
                </div>
                <Button type="submit" className="auth-primary-button w-full" disabled={busy}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <>Verify and continue <ArrowRight className="size-4" /></>}
                </Button>
                <div className="auth-otp-actions">
                  <button type="button" onClick={resendCode} disabled={busy}>Resend code</button>
                  <button type="button" onClick={() => { setOtp(""); setView("email"); }} disabled={busy}>
                    <ArrowLeft className="size-3.5" /> Change email
                  </button>
                </div>
              </form>
            ) : null}

            {view === "password" ? (
              <form className="auth-form-fields" onSubmit={(event) => void signIn(event)}>
                <AuthField
                  id="password-email"
                  label="Email address"
                  placeholder="you@example.com"
                  value={email}
                  onChange={setEmail}
                  type="email"
                  autoComplete="email"
                  icon={Mail}
                  required
                />
                <AuthField
                  id="password"
                  label="Password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={setPassword}
                  type="password"
                  autoComplete="current-password"
                  icon={LockKeyhole}
                  required
                />
                <button type="button" className="auth-forgot-link" onClick={() => void resetPassword()} disabled={busy}>
                  Forgot password?
                </button>
                <Button type="submit" className="auth-primary-button w-full" disabled={busy}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <>Sign in <ArrowRight className="size-4" /></>}
                </Button>
                <AuthBackLink onClick={() => setView("email")} label="Use an email code instead" />
              </form>
            ) : null}

            {view === "signup" ? (
              <form className="auth-form-fields" onSubmit={(event) => void signUp(event)}>
                <AuthField
                  id="name"
                  label="Your name"
                  placeholder="Full name"
                  value={name}
                  onChange={setName}
                  type="text"
                  autoComplete="name"
                  icon={UserRound}
                />
                <AuthField
                  id="signup-email"
                  label="Email address"
                  placeholder="you@example.com"
                  value={email}
                  onChange={setEmail}
                  type="email"
                  autoComplete="email"
                  icon={Mail}
                  required
                />
                <AuthField
                  id="signup-password"
                  label="Create password"
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={setPassword}
                  type="password"
                  autoComplete="new-password"
                  icon={LockKeyhole}
                  required
                  minLength={6}
                />
                <Button type="submit" className="auth-primary-button w-full" disabled={busy}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <>Create account <ArrowRight className="size-4" /></>}
                </Button>
                <AuthBackLink onClick={() => setView("email")} label="Back to sign in" />
              </form>
            ) : null}

            {view !== "otp" ? (
              <div className="auth-guest-row">
                <span>Just exploring?</span>
                <button type="button" onClick={() => void signInAsGuest()} disabled={busy}>
                  Continue as guest <ArrowRight className="size-3.5" />
                </button>
              </div>
            ) : null}

            <div className="auth-security-note"><Check className="size-3.5" /> Your account stays private and secure</div>
          </div>

          <p className="auth-mobile-copyright">© 2026 ANJAR AI — Intelligence OS</p>
        </div>
      </section>
    </main>
  );
}

function AuthField({
  id,
  label,
  value,
  onChange,
  type,
  placeholder,
  autoComplete,
  icon: Icon,
  required = false,
  minLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type: "text" | "email" | "password";
  placeholder: string;
  autoComplete: string;
  icon: typeof Mail;
  required?: boolean;
  minLength?: number;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="auth-input-wrap">
        <Icon className="auth-input-icon size-4" aria-hidden="true" />
        <Input
          id={id}
          type={type}
          placeholder={placeholder}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="auth-text-input"
          required={required}
          minLength={minLength}
        />
      </div>
    </div>
  );
}

function AuthBackLink({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className="auth-back-link" onClick={onClick}>
      <ArrowLeft className="size-3.5" /> {label}
    </button>
  );
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="#4285F4" d="M21.35 12.23c0-.72-.06-1.42-.18-2.09H12v3.96h5.24a4.48 4.48 0 0 1-1.94 2.94v2.45h3.14c1.84-1.69 2.91-4.18 2.91-7.26Z" />
      <path fill="#34A853" d="M12 21.75c2.63 0 4.84-.87 6.45-2.36l-3.14-2.45c-.87.58-1.98.93-3.31.93-2.54 0-4.69-1.72-5.46-4.04H3.3v2.53A9.75 9.75 0 0 0 12 21.75Z" />
      <path fill="#FBBC05" d="M6.54 13.83a5.86 5.86 0 0 1 0-3.66V7.64H3.3a9.75 9.75 0 0 0 0 8.72l3.24-2.53Z" />
      <path fill="#EA4335" d="M12 6.13c1.43 0 2.72.49 3.73 1.46l2.8-2.8C16.84 3.18 14.63 2.25 12 2.25a9.75 9.75 0 0 0-8.7 5.39l3.24 2.53c.77-2.32 2.92-4.04 5.46-4.04Z" />
    </svg>
  );
}

function NeuralVisual() {
  return (
    <svg className="auth-neural-visual" viewBox="0 0 620 520" role="img" aria-label="Abstract glowing neural network illustration">
      <defs>
        <radialGradient id="auth-core-glow">
          <stop offset="0" stopColor="var(--auth-cyan)" stopOpacity=".72" />
          <stop offset=".42" stopColor="var(--auth-blue)" stopOpacity=".18" />
          <stop offset="1" stopColor="var(--auth-violet)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="auth-network-line" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--auth-cyan)" stopOpacity=".1" />
          <stop offset=".52" stopColor="var(--auth-blue)" stopOpacity=".58" />
          <stop offset="1" stopColor="var(--auth-violet)" stopOpacity=".16" />
        </linearGradient>
        <filter id="auth-soft-glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="8" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <circle cx="310" cy="260" r="185" fill="url(#auth-core-glow)" className="auth-core-pulse" />
      <g className="auth-neural-orbits" fill="none" stroke="url(#auth-network-line)">
        <ellipse cx="310" cy="260" rx="208" ry="78" transform="rotate(-25 310 260)" />
        <ellipse cx="310" cy="260" rx="208" ry="78" transform="rotate(35 310 260)" />
        <ellipse cx="310" cy="260" rx="153" ry="110" transform="rotate(88 310 260)" />
        <circle cx="310" cy="260" r="142" />
      </g>
      <g className="auth-neural-links" fill="none" stroke="url(#auth-network-line)">
        <path d="M78 169 178 203 226 112 310 164 390 88 451 177 542 147" />
        <path d="m61 285 103-45 62 91 89-62 73 91 88-65 88 49" />
        <path d="m113 409 87-78 93 98 72-69 98 63 77-89" />
        <path d="m178 203-14 37m62-128 84 52m80-76 61 89m-225 66 62 91m89-62 73 91m-220-2 93 98m72-69 98 63" />
        <path d="m226 112 84 52 89-76 52 89-21 64 109-94m-378 56 136-81 80 114 146 12" />
      </g>
      <g className="auth-neural-nodes" filter="url(#auth-soft-glow)">
        <circle cx="78" cy="169" r="4" /><circle cx="178" cy="203" r="5" />
        <circle cx="226" cy="112" r="4" /><circle cx="310" cy="164" r="6" />
        <circle cx="390" cy="88" r="4" /><circle cx="451" cy="177" r="5" />
        <circle cx="542" cy="147" r="3" /><circle cx="61" cy="285" r="3" />
        <circle cx="164" cy="240" r="5" /><circle cx="226" cy="331" r="4" />
        <circle cx="315" cy="269" r="8" className="auth-node-core" />
        <circle cx="388" cy="360" r="4" /><circle cx="476" cy="295" r="5" />
        <circle cx="564" cy="344" r="3" /><circle cx="113" cy="409" r="4" />
        <circle cx="200" cy="331" r="3" /><circle cx="293" cy="429" r="5" />
        <circle cx="365" cy="360" r="3" /><circle cx="463" cy="423" r="4" />
        <circle cx="540" cy="334" r="3" />
      </g>
    </svg>
  );
}