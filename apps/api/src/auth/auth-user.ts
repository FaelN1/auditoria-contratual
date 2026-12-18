export type Role = 'AUDITOR' | 'MANAGER' | 'ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  regions: string[];
}
