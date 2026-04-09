import { PrismaClient } from '@prisma/client';
declare global { var __clipopsPrisma: PrismaClient | undefined; }
export const prisma = global.__clipopsPrisma || new PrismaClient({ log: process.env.NODE_ENV === 'development' ? ['error','warn'] : ['error'] });
if (process.env.NODE_ENV !== 'production') global.__clipopsPrisma = prisma;
