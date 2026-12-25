import React from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  UserCheck,
  MapPin,
  Wallet,
  FileSpreadsheet,
  UserCog,
  Settings,
  LogOut,
  ChevronRight,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Badge, Button, Card, CardContent } from "@/components/ui/primitives";

export function ProfilePage() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  const links = [
    { to: "/daily", label: "Daily Summary", icon: CalendarDays },
    { to: "/individuals", label: "Individual Statements", icon: UserCheck },
    { to: "/destinations", label: "Destinations", icon: MapPin },
    { to: "/budget", label: "Budget Tracker", icon: Wallet },
    { to: "/reports", label: "PDF & Excel Reports", icon: FileSpreadsheet },
    ...(isAdmin ? [{ to: "/members", label: "Members & Categories", icon: UserCog }] : []),
    { to: "/settings", label: "Settings", icon: Settings },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 flex items-center justify-between">
          <div>
            <div className="font-heading text-lg font-bold">{user?.name}</div>
            <div className="text-xs text-muted-foreground">{user?.email}</div>
          </div>
          <Badge variant={isAdmin ? "success" : "default"}>
            {isAdmin ? "Can log expenses" : "Read-Only"}
          </Badge>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0 divide-y divide-border">
          {links.map((item) => (
            <button
              key={item.to}
              onClick={() => navigate(item.to)}
              className="w-full flex items-center justify-between px-4 py-3.5 text-sm font-medium hover:bg-muted/50"
            >
              <span className="flex items-center gap-3">
                <item.icon className="h-4 w-4 text-[#0f4c3a] dark:text-emerald-400" />
                {item.label}
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
          ))}
        </CardContent>
      </Card>

      <Button
        variant="danger"
        className="w-full"
        onClick={async () => {
          await logout();
          navigate("/login");
        }}
      >
        <LogOut className="h-4 w-4" /> Sign Out
      </Button>
    </div>
  );
}
