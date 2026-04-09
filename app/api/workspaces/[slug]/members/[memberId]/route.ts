import { NextResponse } from 'next/server';
import { WorkspaceRole } from '@prisma/client';
import { getCurrentUser } from '@/lib/auth';
import { updateMemberRole, removeMember } from '@/lib/team';
export const runtime='nodejs';
export async function PATCH(request: Request, { params }: { params: { slug:string; memberId:string } }){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); const body=await request.json().catch(()=>({})); const role=String(body.role||'') as WorkspaceRole; if(!Object.values(WorkspaceRole).includes(role)) return NextResponse.json({ error:'角色不合法。' },{ status:400 }); try{ await updateMemberRole({ slug:params.slug, actorUserId:user.id, memberId:params.memberId, role }); return NextResponse.json({ ok:true }); } catch(error:any){ return NextResponse.json({ error:error.message || '修改失败。' },{ status:400 }); } }
export async function DELETE(_: Request, { params }: { params: { slug:string; memberId:string } }){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); try{ await removeMember({ slug:params.slug, actorUserId:user.id, memberId:params.memberId }); return NextResponse.json({ ok:true }); } catch(error:any){ return NextResponse.json({ error:error.message || '移除失败。' },{ status:400 }); } }
