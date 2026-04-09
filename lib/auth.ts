import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { hashPassword, randomToken, sha256, verifyPassword } from '@/lib/security';
export const SESSION_COOKIE = 'clipops_session';
const SESSION_DAYS = Number(process.env.SESSION_DAYS || 30);
export async function signupUser({ email, password, name }: { email: string; password: string; name?: string | null }) { const normalized=email.trim().toLowerCase(); const existing=await prisma.user.findUnique({ where:{ email: normalized } }); if (existing) throw new Error('该邮箱已存在。'); return prisma.user.create({ data:{ email: normalized, name: name?.trim()||null, password:{ create:{ passwordHash: hashPassword(password) } } } }); }
export async function verifyUserPassword(email:string,password:string){ const normalized=email.trim().toLowerCase(); const user=await prisma.user.findUnique({ where:{ email: normalized }, include:{ password:true } }); if(!user?.password) return null; return verifyPassword(password,user.password.passwordHash)?user:null; }
export async function createUserSession(userId:string){ const token=randomToken(32); const tokenHash=sha256(token); const expiresAt=new Date(Date.now()+SESSION_DAYS*86400000); const hdrs=headers(); await prisma.session.create({ data:{ userId, tokenHash, expiresAt, userAgent: hdrs.get('user-agent')||undefined, ipAddress: hdrs.get('x-forwarded-for')||undefined } }); cookies().set(SESSION_COOKIE, token, { httpOnly:true, sameSite:'lax', secure:process.env.NODE_ENV==='production', path:'/', expires:expiresAt }); return token; }
export async function destroyCurrentSession(){ const token=cookies().get(SESSION_COOKIE)?.value; if(token) await prisma.session.deleteMany({ where:{ tokenHash: sha256(token) } }); cookies().delete(SESSION_COOKIE); }
export async function getCurrentSession(){ const token=cookies().get(SESSION_COOKIE)?.value; if(!token) return null; const session=await prisma.session.findUnique({ where:{ tokenHash: sha256(token) }, include:{ user:{ include:{ memberships:{ include:{ workspace:true } } } } } }); if(!session || session.expiresAt < new Date()){ if(session) await prisma.session.delete({ where:{ id: session.id } }).catch(()=>null); cookies().delete(SESSION_COOKIE); return null; } return session; }
export async function getCurrentUser(){ return (await getCurrentSession())?.user || null; }
export async function requireUser(){ const user = await getCurrentUser(); if(!user) redirect('/login'); return user; }
