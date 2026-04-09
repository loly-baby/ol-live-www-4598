import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getWorkspaceMembership } from '@/lib/workspaces';
import { searchWorkspace } from '@/lib/search';
export const runtime='nodejs';
export async function GET(request: Request, { params }: { params: { slug:string } }){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); const membership=await getWorkspaceMembership(params.slug,user.id); if(!membership) return NextResponse.json({ error:'无权限。' },{ status:403 }); const url=new URL(request.url); const q=url.searchParams.get('q') || ''; return NextResponse.json(await searchWorkspace(membership.workspaceId,q)); }
