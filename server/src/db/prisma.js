import { PrismaClient } from '@prisma/client';

let prismaInstance = null;

export function getPrisma() {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient();
  }
  return prismaInstance;
}

export const prisma = getPrisma();

export async function disconnectPrisma(client = prismaInstance) {
  if (client) {
    await client.$disconnect();
  }
}
