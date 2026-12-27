export function toSafeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export async function upsertGoogleUser(
  prisma,
  { googleSub, email, name, avatarUrl, role = 'student' }
) {
  try {
    return await prisma.user.upsert({
      where: { googleSub },
      update: { name, avatarUrl, email, ...(role === 'admin' ? { role: 'admin' } : {}) },
      create: { googleSub, email, name, avatarUrl, role },
    });
  } catch (err) {
    if (err?.code === 'P2002') {
      const existingByEmail = await prisma.user.findUnique({
        where: { email },
      });
      if (existingByEmail) {
        return prisma.user.update({
          where: { id: existingByEmail.id },
          data: {
            googleSub,
            name,
            avatarUrl,
            ...(role === 'admin' ? { role: 'admin' } : {}),
          },
        });
      }
    }
    throw err;
  }
}

export async function findUserById(prisma, id) {
  return prisma.user.findUnique({
    where: { id },
  });
}
