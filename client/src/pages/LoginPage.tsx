import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ShieldCheck, Lock, Mail } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button, Card, CardContent, Input, Label } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(email, password);
      showToast("Welcome to TripLedger!");
      navigate("/");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Login failed", "error");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-gradient-to-br from-slate-50 via-emerald-50/40 to-slate-100 dark:from-slate-950 dark:via-emerald-950/20 dark:to-slate-900 p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0f4c3a] to-[#059669] text-white font-heading text-2xl font-bold shadow-md">
            ₹
          </div>
          <h1 className="font-heading text-2xl font-bold text-[#0f4c3a] dark:text-emerald-400">
            TripLedger
          </h1>
          <p className="text-sm text-muted-foreground">
            Every Rupee. Every Journey. Accounted For.
          </p>
        </div>

        <Card className="shadow-lg">
          <CardContent className="p-6 space-y-5">
            <div>
              <h2 className="font-heading text-lg font-semibold">Sign in to your trip</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Family South India Trip 2026–27 • 25 Dec 2026 – 4 Jan 2027
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="login-email">Email Address</Label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-muted-foreground absolute left-3 top-3" />
                  <Input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="login-password">Password</Label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-muted-foreground absolute left-3 top-3" />
                  <Input
                    id="login-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>
              <Button type="submit" className="w-full h-11" disabled={loading}>
                {loading ? "Signing in..." : "Sign In"}
              </Button>
            </form>

            <div className="border-t border-border pt-4 space-y-2">
              <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Expense logins
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo("jitendra@gmail.com", "jitendra123")}
                  className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-left text-xs hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40"
                >
                  <ShieldCheck className="h-4 w-4 text-[#0f4c3a] dark:text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-semibold">Jitendra Deshpande</div>
                    <div className="text-[10px] text-muted-foreground">JD family • can log expenses</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo("kishor@gmail.com", "kishor123")}
                  className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-left text-xs hover:bg-muted"
                >
                  <ShieldCheck className="h-4 w-4 text-sky-600 shrink-0" />
                  <div>
                    <div className="font-semibold">Kishor Lokhande</div>
                    <div className="text-[10px] text-muted-foreground">KL family • can log expenses</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo("ajay@gmail.com", "ajay123")}
                  className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-left text-xs hover:bg-muted"
                >
                  <ShieldCheck className="h-4 w-4 text-violet-600 shrink-0" />
                  <div>
                    <div className="font-semibold">Ajay Shikhare</div>
                    <div className="text-[10px] text-muted-foreground">AS family • can log expenses</div>
                  </div>
                </button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
