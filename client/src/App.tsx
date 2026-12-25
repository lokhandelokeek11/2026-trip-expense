import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { TripProvider } from "@/context/TripContext";
import { ToastProvider } from "@/components/ui/Toast";
import { AppLayout } from "@/components/layout/AppLayout";
import { LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { ExpensesPage } from "@/pages/ExpensesPage";
import { AddEditExpensePage } from "@/pages/AddEditExpensePage";
import { DailySummaryPage } from "@/pages/DailySummaryPage";
import { FamilyStatementsPage } from "@/pages/FamilyStatementsPage";
import { IndividualStatementsPage } from "@/pages/IndividualStatementsPage";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { DestinationsPage } from "@/pages/DestinationsPage";
import { TripPlanPage } from "@/pages/TripPlanPage";
import { BudgetPage } from "@/pages/BudgetPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { MembersFamiliesPage } from "@/pages/MembersFamiliesPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { ProfilePage } from "@/pages/ProfilePage";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        Loading TripLedger...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <TripProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route path="expenses" element={<ExpensesPage />} />
                <Route
                  path="expenses/new"
                  element={
                    <AdminRoute>
                      <AddEditExpensePage />
                    </AdminRoute>
                  }
                />
                <Route
                  path="expenses/:id/edit"
                  element={
                    <AdminRoute>
                      <AddEditExpensePage />
                    </AdminRoute>
                  }
                />
                <Route path="daily" element={<DailySummaryPage />} />
                <Route path="families" element={<FamilyStatementsPage />} />
                <Route path="individuals" element={<IndividualStatementsPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route path="trip-plan" element={<TripPlanPage />} />
                <Route path="destinations" element={<DestinationsPage />} />
                <Route path="budget" element={<BudgetPage />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route
                  path="members"
                  element={
                    <AdminRoute>
                      <MembersFamiliesPage />
                    </AdminRoute>
                  }
                />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </TripProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
