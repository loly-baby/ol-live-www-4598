import { NextResponse } from 'next/server';
import { Readable } from 'node:stream';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { getObjectResponse } from '@/lib/storage';
export const runtime='nodejs';
export async function GET(_: Request, { params }: { params: { assetId:string } }){ const user=await getCurrentUser(); if(!user) return NextResponse.json({ error:'请先登录。' },{ status:401 }); const asset=await prisma.asset.findUnique({ where:{ id: params.assetId }, include:{ project:{ include:{ workspace:{ include:{ members:true } } } } } }); if(!asset?.project) return NextResponse.json({ error:'文件不存在。' },{ status:404 }); const allowed=asset.project.workspace.members.some((m)=>m.userId===user.id); if(!allowed) return NextResponse.json({ error:'无权限。' },{ status:403 }); const object=await getObjectResponse(asset.objectKey); const body=object.Body as any; const stream: Readable = body?.transformToWebStream ? Readable.fromWeb(body.transformToWebStream() as any) : body; return new NextResponse(stream as any, { headers:{ 'Content-Type': asset.mimeType, 'Content-Length': String(asset.byteSize), 'Content-Disposition': `inline; filename="${encodeURIComponent(asset.originalName || asset.title || params.assetId)}"` } }); }
