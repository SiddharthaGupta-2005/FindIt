export async function enqueueJob(
  prisma,
  { type, payload, maxAttempts = 3, runAfter = null }
) {
  return prisma.backgroundJob.create({
    data: {
      type,
      payload,
      maxAttempts,
      ...(runAfter ? { runAfter } : {}),
    },
  });
}

export async function claimNextJob(prisma, types = null) {
  return prisma.$transaction(async (tx) => {
    const typeFilter = Array.isArray(types) && types.length > 0 ? types : null;

    const candidates = typeFilter
      ? await tx.$queryRaw`
          SELECT id
          FROM "background_jobs"
          WHERE "status" IN ('pending', 'failed')
            AND "run_after" <= NOW()
            AND "type" = ANY(${typeFilter}::text[])
          ORDER BY "created_at" ASC
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        `
      : await tx.$queryRaw`
          SELECT id
          FROM "background_jobs"
          WHERE "status" IN ('pending', 'failed')
            AND "run_after" <= NOW()
          ORDER BY "created_at" ASC
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        `;

    if (!candidates.length) {
      return null;
    }

    const jobId = candidates[0].id;
    return tx.backgroundJob.update({
      where: { id: jobId },
      data: {
        status: 'processing',
        lockedAt: new Date(),
        attempts: { increment: 1 },
      },
    });
  });
}

export async function reclaimStaleJobs(prisma, staleMinutes = 3) {
  const result = await prisma.$executeRaw`
    UPDATE "background_jobs"
    SET "status" = 'pending',
        "locked_at" = NULL,
        "updated_at" = NOW()
    WHERE "status" = 'processing'
      AND "locked_at" < NOW() - (${staleMinutes} * INTERVAL '1 minute')
  `;
  return Number(result);
}

export async function completeJob(prisma, id) {
  return prisma.backgroundJob.update({
    where: { id },
    data: {
      status: 'completed',
      lockedAt: null,
      lastError: null,
    },
  });
}

export async function failJob(prisma, id, error) {
  const message =
    typeof error === 'string'
      ? error
      : error?.message || 'Unknown background job error';

  const current = await prisma.backgroundJob.findUnique({
    where: { id },
    select: { attempts: true, maxAttempts: true },
  });

  if (!current) {
    return null;
  }

  const isDead = current.attempts >= current.maxAttempts;
  const backoffSeconds = Math.pow(2, current.attempts) * 15;
  const nextRunAfter = new Date(Date.now() + backoffSeconds * 1000);

  return prisma.backgroundJob.update({
    where: { id },
    data: {
      status: isDead ? 'dead' : 'failed',
      lockedAt: null,
      lastError: message.slice(0, 2000),
      ...(isDead ? {} : { runAfter: nextRunAfter }),
    },
  });
}
