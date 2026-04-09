import './globals.css';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
export const metadata = { title: 'ClipOps AI｜片务台', description: '导入素材、AI 理解、自动切片、多版本包装、资产归档与发布准备的一体化视频工作台。' };
export default async function RootLayout({ children }: { children: React.ReactNode }){ const user=await getCurrentUser(); return <html lang="zh-CN"><body><header className="topbar"><div className="container nav-row"><Link href="/" className="brand">ClipOps AI｜片务台</Link><nav className="nav-links">{user ? <><Link href="/app">我的工作区</Link><span>{user.name || user.email}</span><form action="/api/auth/logout" method="post"><button className="btn btn-ghost" type="submit">退出</button></form></> : <><Link href="/login">登录</Link><Link href="/signup">注册</Link></>}</nav></div></header>{children}</body></html>; }
