import { Queue } from 'bullmq';
import { JobStatus, JobType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getRedis } from '@/lib/redis';

export const JOB_QUEUE = 'clipops-jobs';

let queueSingleton: Queue | null = null;

function getQueue() {
  if (!queueSingleton) {
    queueSingleton = new Queue(JOB_QUEUE, { connection: getRedis() });
  }
  return queueSingleton;
}

export async function enqueueJob(type: JobType, payload: Record<string, unknown>, projectId?: string) {
  const dbJob = await prisma.job.create({
    data: {
      type,
      projectId,
      status: JobStatus.PENDING,
      payloadJson: JSON.stringify(payload),
    },
  });

  const queueJob = await getQueue().add(type, { dbJobId: dbJob.id }, {
    removeOnComplete: 100,
    removeOnFail: 100,
  });

  await prisma.job.update({
    where: { id: dbJob.id },
    data: { queueJobId: String(queueJob.id) },
  });

  return prisma.job.findUnique({ where: { id: dbJob.id } });
}
