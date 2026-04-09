import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { acceptInvite } from '@/lib/workspaces';
export const runtime='nodejs';
export async function POST(_: Request, { params }: { params: { token:string } }){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); try{ const invite=await acceptInvite(params.token,user.id); return NextResponse.json({ ok:true, slug:invite.workspace.slug }); } catch(error:any){ return NextResponse.json({ error:error.message || '接受邀请失败。' },{ status:400 }); } }
