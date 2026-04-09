import { NextResponse } from 'next/server';
import { createUserSession, verifyUserPassword } from '@/lib/auth';
import { listUserWorkspaces } from '@/lib/workspaces';
export const runtime='nodejs';
export async function POST(request: Request){ const form=await request.formData(); const email=String(form.get('email')||'').trim().toLowerCase(); const password=String(form.get('password')||''); const user=await verifyUserPassword(email,password); if(!user) return NextResponse.json({ error:'邮箱或密码错误。' },{ status:401 }); await createUserSession(user.id); const workspaces=await listUserWorkspaces(user.id); return NextResponse.json({ ok:true, redirectTo: workspaces[0] ? `/w/${workspaces[0].workspace.slug}` : '/app' }); }
