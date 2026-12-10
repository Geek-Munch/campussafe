export type UserRole = "STUDENT" | "SECURITY_OFFICER" | "ADMIN" | string;

export interface UserProfile {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  phone?: string | null;
  student_id_number?: string | null;
  is_residential?: boolean;
}

export interface TokenPairResponse {
  access: string;
  refresh: string;
}