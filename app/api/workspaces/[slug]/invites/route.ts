import { NextResponse } from 'next/server';
import { WorkspaceRole } from '@prisma/client';
import { getCurrentUser } from '@/lib/auth';
import { createWorkspaceInvite } from '@/lib/workspaces';
export const runtime='nodejs';
export async function POST(request: Request, { params }: { params: { slug:string } }){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); const form=await request.formData(); const email=String(form.get('email')||'').trim().toLowerCase(); const role=String(form.get('role')||'MEMBER') as WorkspaceRole; if(!email) return NextResponse.json({ error:'邮箱不能为空。' },{ status:400 }); if(!Object.values(WorkspaceRole).includes(role)) return NextResponse.json({ error:'角色不合法。' },{ status:400 }); try{ const result=await createWorkspaceInvite({ slug:params.slug, actorUserId:user.id, email, role }); return NextResponse.json({ ok:true, inviteId:result.invite.id, acceptUrl:result.acceptUrl }); } catch(error:any){ return NextResponse.json({ error:error.message || '邀请失败。' },{ status:400 }); } }
