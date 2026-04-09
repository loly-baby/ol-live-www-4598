import { NextResponse } from 'next/server';
import { JobType } from '@prisma/client';
import { getCurrentUser } from '@/lib/auth';
import { getWorkspaceMembership } from '@/lib/workspaces';
import { prisma } from '@/lib/prisma';
import { enqueueJob } from '@/lib/queue';
export const runtime='nodejs';
export async function POST(request: Request, { params }: { params: { slug:string; id:string } }){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); const membership=await getWorkspaceMembership(params.slug,user.id); if(!membership) return NextResponse.json({ error:'无权限。' },{ status:403 }); const body=await request.json().catch(()=>({})); const clipSuggestionId=String(body.clipSuggestionId||''); if(!clipSuggestionId) return NextResponse.json({ error:'clipSuggestionId is required' },{ status:400 }); const clip=await prisma.clipSuggestion.findFirst({ where:{ id: clipSuggestionId, project:{ id:params.id, workspaceId: membership.workspaceId } } }); if(!clip) return NextResponse.json({ error:'找不到该切片建议。' },{ status:404 }); const job=await enqueueJob(JobType.EXPORT_CLIP, { projectId: params.id, clipSuggestionId }, params.id); return NextResponse.json({ ok:true, jobId: job?.id }); }
