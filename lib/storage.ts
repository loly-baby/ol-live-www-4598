import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
export const LOCAL_TMP_ROOT = path.join(process.cwd(), 'storage', 'tmp');
let client: S3Client | null = null; let bucketChecked = false;
function getClient(){ if(!client){ client = new S3Client({ region: process.env.S3_REGION || 'us-east-1', endpoint: process.env.S3_ENDPOINT, credentials:{ accessKeyId: process.env.S3_ACCESS_KEY_ID || '', secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '' }, forcePathStyle: String(process.env.S3_FORCE_PATH_STYLE || 'true') === 'true' }); } return client; }
export function bucketName(){ return process.env.S3_BUCKET || 'clipops'; }
async function ensureBucket(){ if(bucketChecked) return; try{ await getClient().send(new HeadBucketCommand({ Bucket: bucketName() })); } catch { await getClient().send(new CreateBucketCommand({ Bucket: bucketName() })); } bucketChecked = true; }
export async function ensureLocalTmpDir(){ await fs.mkdir(LOCAL_TMP_ROOT, { recursive:true }); }
export function sanitizeFileName(name:string){ return name.replace(/[^a-zA-Z0-9._-]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,''); }
export function buildObjectKey(projectId:string, stage:string, fileName:string){ const safe = sanitizeFileName(fileName) || crypto.randomUUID(); return `projects/${projectId}/${stage}/${Date.now()}-${safe}`; }
export async function uploadBufferToObject(buffer:Buffer, objectKey:string, contentType:string){ await ensureBucket(); await getClient().send(new PutObjectCommand({ Bucket: bucketName(), Key: objectKey, Body: buffer, ContentType: contentType })); }
export async function uploadFileToObject(localPath:string, objectKey:string, contentType:string){ const buffer=await fs.readFile(localPath); await uploadBufferToObject(buffer, objectKey, contentType); return fs.stat(localPath); }
export async function downloadObjectToTemp(objectKey:string, preferredName?:string){ await ensureBucket(); await ensureLocalTmpDir(); const response = await getClient().send(new GetObjectCommand({ Bucket: bucketName(), Key: objectKey })); const body=response.Body as any; const fileName=`${Date.now()}-${sanitizeFileName(preferredName || path.basename(objectKey) || 'asset.bin')}`; const localPath=path.join(LOCAL_TMP_ROOT,fileName); const writable=createWriteStream(localPath); if(body?.transformToWebStream){ const readable=Readable.fromWeb(body.transformToWebStream() as any); await pipeline(readable,writable); } else { await pipeline(body,writable); } return localPath; }
export async function getObjectResponse(objectKey:string){ await ensureBucket(); return getClient().send(new GetObjectCommand({ Bucket: bucketName(), Key: objectKey })); }
