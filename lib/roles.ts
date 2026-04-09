import { WorkspaceRole } from '@prisma/client';
const rank: Record<WorkspaceRole, number> = { MEMBER:1, ADMIN:2, OWNER:3 };
export function hasRole(userRole: WorkspaceRole, minimum: WorkspaceRole) { return rank[userRole] >= rank[minimum]; }
export function canInvite(actorRole: WorkspaceRole, desiredRole: WorkspaceRole) { if (actorRole === 'OWNER') return true; if (actorRole === 'ADMIN') return desiredRole === 'MEMBER'; return false; }
