import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getWorkspaceMembership } from '@/lib/workspaces';
import { serializeProject } from '@/lib/serializers';
export const runtime='nodejs';
export async function GET(_: Request, { params }: { params: { slug:string; id:string } }){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); const membership=await getWorkspaceMembership(params.slug,user.id); if(!membership) return NextResponse.json({ error:'无权限。' },{ status:403 }); const project=await prisma.project.findFirst({ where:{ id:params.id, workspaceId: membership.workspaceId }, include:{ workspace:true, assets:{ orderBy:{ createdAt:'desc' } }, jobs:{ orderBy:{ createdAt:'desc' } }, transcriptSegments:{ orderBy:{ idx:'asc' } }, transcriptChunks:{ orderBy:{ idx:'asc' } }, clipSuggestions:{ orderBy:{ idx:'asc' }, include:{ packagingVariants:true } }, packagingVariants:true } }); if(!project) return NextResponse.json({ error:'项目不存在。' },{ status:404 }); return NextResponse.json(serializeProject(project)); }
