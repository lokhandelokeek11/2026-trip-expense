import React, { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  ReceiptText,
  PlusCircle,
  CalendarDays,
  Users,
  UserCheck,
  PieChart,
  MapPin,
  CalendarRange,
  Wallet,
  FileSpreadsheet,
  UserCog,
  Settings,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  Plus,
  UserCircle,
  Moon,
  Sun,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTrip } from "@/context/TripContext";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/primitives";
import { ExpenseForm } from "@/components/expenses/ExpenseForm";
import { useToast } from "@/components/ui/Toast";

export function AppLayout() {
  const { user, isAdmin, logout } = useAuth();
  const { activeTrip, isOnline, queueItems, syncing, runSync, darkMode, toggleDarkMode } = useTrip();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const pendingCount = queueItems.filter(
    (q) => q.status === "PENDING_SYNC" || q.status === "SYNC_FAILED"
  ).length;

  const handleSync = async () => {
    const res = await runSync();
    if (res.syncedCount > 0) {
      showToast(`Synced ${res.syncedCount} offline expense(s)`);
    } else if (res.failedCount > 0) {
      showToast(`${res.failedCount} expense(s) failed to sync`, "error");
    } else {
      showToast("All expenses are up to date", "info");
    }
  };

  // Desktop sidebar items (12 exact items matching Section 4)
  const sidebarItems = [
    { to: "/", label: "Dashboard", icon: LayoutDashboard, adminOnly: false },
    { to: "/expenses", label: "Expenses", icon: ReceiptText, adminOnly: false },
    { to: "/expenses/new", label: "Add Expense", icon: PlusCircle, adminOnly: true },
    { to: "/trip-plan", label: "Trip Plan", icon: CalendarRange, adminOnly: false },
    { to: "/daily", label: "Daily Summary", icon: CalendarDays, adminOnly: false },
    { to: "/families", label: "Family Statements", icon: Users, adminOnly: false },
    { to: "/individuals", label: "Individual Statements", icon: UserCheck, adminOnly: false },
    { to: "/analytics", label: "Categories & Analytics", icon: PieChart, adminOnly: false },
    { to: "/destinations", label: "Destinations", icon: MapPin, adminOnly: false },
    { to: "/budget", label: "Budget", icon: Wallet, adminOnly: false },
    { to: "/reports", label: "Reports", icon: FileSpreadsheet, adminOnly: false },
    { to: "/members", label: "Members & Families", icon: UserCog, adminOnly: true },
    { to: "/settings", label: "Settings", icon: Settings, adminOnly: false },
  ].filter((item) => !item.adminOnly || isAdmin);

  // Mobile bottom navigation (5 exact items matching Section 4)
  const mobileNavItems = [
    { to: "/", label: "Home", icon: LayoutDashboard },
    { to: "/expenses", label: "Expenses", icon: ReceiptText },
    { to: "/analytics", label: "Analytics", icon: PieChart },
    { to: "/families", label: "Families", icon: Users },
    { to: "/profile", label: "Profile", icon: UserCircle },
  ];

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-card">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-border">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f4c3a] to-[#059669] text-white font-heading font-bold text-lg shadow-sm">
            ₹
          </div>
          <div className="min-w-0">
            <div className="font-heading font-bold text-base leading-tight text-[#0f4c3a] dark:text-emerald-400">
              TripLedger
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              Every Rupee. Accounted For.
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {sidebarItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-[#0f4c3a] text-white shadow-sm"
                    : "text-slate-600 hover:bg-muted hover:text-foreground dark:text-slate-300"
                }`
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border p-3 space-y-2">
          <div className="flex items-center justify-between px-2 py-1">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{user?.name}</div>
              <div className="text-[11px] text-muted-foreground">
                {isAdmin ? "Can log expenses" : "Trip Member (Read-Only)"}
              </div>
            </div>
            <button
              onClick={toggleDarkMode}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              title="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start text-xs"
            onClick={async () => {
              await logout();
              navigate("/login");
            }}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur-md px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="lg:hidden flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0f4c3a] text-white font-bold">
                ₹
              </div>
              <div className="min-w-0">
                <div className="font-heading text-sm sm:text-base font-semibold truncate">
                  {activeTrip?.name || "TripLedger"}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    {isOnline ? (
                      <>
                        <Wifi className="h-3 w-3 text-emerald-600" /> Online
                      </>
                    ) : (
                      <>
                        <WifiOff className="h-3 w-3 text-amber-600" /> Offline Mode
                      </>
                    )}
                  </span>
                  {pendingCount > 0 && (
                    <button
                      onClick={handleSync}
                      disabled={!isOnline || syncing}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
                      {pendingCount} Pending Sync
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isAdmin && (
                <Button
                  size="sm"
                  onClick={() => setQuickAddOpen(true)}
                  className="hidden sm:inline-flex"
                >
                  <Plus className="h-4 w-4" />
                  Quick Add Expense
                </Button>
              )}
              <button
                onClick={toggleDarkMode}
                className="lg:hidden rounded-xl p-2 text-muted-foreground hover:bg-muted"
                aria-label="Toggle theme"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 pb-24 sm:p-6 lg:pb-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Prominent Floating Add Expense Button on Mobile (Admin Only) */}
      {isAdmin && (
        <button
          onClick={() => setQuickAddOpen(true)}
          className="lg:hidden fixed bottom-20 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#0f4c3a] to-[#059669] text-white shadow-lg shadow-emerald-950/25 active:scale-95 transition-transform"
          aria-label="Add Expense"
        >
          <Plus className="h-7 w-7" />
        </button>
      )}

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur-md">
        <div className="grid grid-cols-5 h-16">
          {mobileNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive
                    ? "text-[#0f4c3a] dark:text-emerald-400 font-semibold"
                    : "text-muted-foreground"
                }`
              }
            >
              <item.icon className="h-5 w-5" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      {/* Quick Add Expense Modal */}
      {isAdmin && (
        <Modal
          open={quickAddOpen}
          onClose={() => setQuickAddOpen(false)}
          title="Record New Expense"
          subtitle="Recorded by the signed-in family lead • Splits automatically across beneficiaries"
          maxWidth="max-w-2xl"
        >
          <ExpenseForm
            onSuccess={() => setQuickAddOpen(false)}
            onCancel={() => setQuickAddOpen(false)}
          />
        </Modal>
      )}
    </div>
  );
}
