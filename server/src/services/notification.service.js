const MAX_CONNECTIONS_PER_USER = 3;

export function createNotificationService() {
  const clientsByUser = new Map();

  function addSseClient(userId, res) {
    let userClients = clientsByUser.get(userId);
    if (!userClients) {
      userClients = new Set();
      clientsByUser.set(userId, userClients);
    }

    while (userClients.size >= MAX_CONNECTIONS_PER_USER) {
      const oldest = userClients.values().next().value;
      userClients.delete(oldest);
      try {
        oldest.end();
      } catch {
        // Ignore already-closed response
      }
    }

    userClients.add(res);
  }

  function removeSseClient(userId, res) {
    const userClients = clientsByUser.get(userId);
    if (!userClients) return;
    userClients.delete(res);
    if (userClients.size === 0) {
      clientsByUser.delete(userId);
    }
  }

  function pushToUser(userId, payload) {
    const userClients = clientsByUser.get(userId);
    if (!userClients || userClients.size === 0) return;

    const frame = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of userClients) {
      try {
        res.write(frame);
      } catch {
        userClients.delete(res);
      }
    }
  }

  async function notifyUser(prisma, { userId, type, title, body, link = null }) {
    const notification = await prisma.notification.create({
      data: {
        userId,
        type,
        title,
        body,
        link,
      },
    });

    pushToUser(userId, notification);
    return notification;
  }

  function getConnectionCount(userId) {
    return clientsByUser.get(userId)?.size ?? 0;
  }

  return {
    addSseClient,
    removeSseClient,
    pushToUser,
    notifyUser,
    getConnectionCount,
  };
}
