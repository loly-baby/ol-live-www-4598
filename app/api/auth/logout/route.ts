import { NextResponse } from 'next/server';
import { destroyCurrentSession } from '@/lib/auth';
export const runtime='nodejs';
export async function POST(){ await destroyCurrentSession(); return NextResponse.redirect(new URL('/login', process.env.APP_URL || 'http://127.0.0.1:3000')); }
