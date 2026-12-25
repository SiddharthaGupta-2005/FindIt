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

export async function upsertGoogleUser(prisma, { googleSub, email, name, avatarUrl }) {
  return prisma.user.upsert({
    where: { googleSub },
    update: { name, avatarUrl, email },
    create: { googleSub, email, name, avatarUrl },
  });
}

export async function findUserById(prisma, id) {
  return prisma.user.findUnique({
    where: { id },
  });
}
