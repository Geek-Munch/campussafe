import type { UserProfile } from "../types/auth";
import StudentDashboard from "./StudentDashboard";
import SecurityOfficerDashboard from "./SecurityOfficerDashboard";
import AdminDashboard from "./AdminDashboard";
import VisitorDashboard from "./VisitorDashboard";

interface RoleDashboardProps {
  user: UserProfile;
}

export default function RoleDashboard({ user }: RoleDashboardProps) {
  const normalizedRole = (user.role || "").toUpperCase();

  if (normalizedRole.includes("ADMIN")) {
    return <AdminDashboard user={user} />;
  }

  if (normalizedRole.includes("OFFICER") || normalizedRole.includes("SECURITY")) {
    return <SecurityOfficerDashboard user={user} />;
  }

  if (normalizedRole.includes("VISITOR")) {
    return <VisitorDashboard user={user} />;
  }

  return <StudentDashboard user={user} />;
}