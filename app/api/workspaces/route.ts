import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { createWorkspaceForUser, listUserWorkspaces } from '@/lib/workspaces';
export const runtime='nodejs';
export async function GET(){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); return NextResponse.json(await listUserWorkspaces(user.id)); }
export async function POST(request: Request){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); const form=await request.formData(); const name=String(form.get('name')||'').trim(); if(!name) return NextResponse.json({ error:'工作区名称不能为空。' },{ status:400 }); const workspace=await createWorkspaceForUser(user.id,name); return NextResponse.json({ id:workspace.id, slug:workspace.slug, name:workspace.name }); }
