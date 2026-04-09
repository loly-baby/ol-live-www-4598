import { NextResponse } from 'next/server';
import { createUserSession, signupUser } from '@/lib/auth';
import { createWorkspaceForUser } from '@/lib/workspaces';
export const runtime='nodejs';
export async function POST(request: Request){ const form=await request.formData(); const name=String(form.get('name')||'').trim()||null; const email=String(form.get('email')||'').trim().toLowerCase(); const password=String(form.get('password')||''); if(!email || !password || password.length<8) return NextResponse.json({ error:'邮箱和至少 8 位密码是必填项。' },{ status:400 }); try{ const user=await signupUser({ email,password,name }); const workspace=await createWorkspaceForUser(user.id, `${name || email.split('@')[0]} 的工作区`); await createUserSession(user.id); return NextResponse.json({ ok:true, redirectTo:`/w/${workspace.slug}` }); } catch(error:any){ return NextResponse.json({ error:error.message || '注册失败。' },{ status:400 }); } }
