export type UserRole = 'admin' | 'viewer';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  repName: string;
  active: boolean;
  createdAt: number;
  updatedAt?: number;
}
