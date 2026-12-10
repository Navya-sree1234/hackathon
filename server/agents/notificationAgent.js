import crypto from 'node:crypto';

export function dispatchNotification(
  db,
  {
    recipientName,
    recipientContact,
    channel = 'IN_APP',
    type,
    title,
    message,
    relatedItemId = null,
    relatedMatchId = null,
  },
  emitEvent = () => {}
) {
  const id = `notif-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO notifications (id, recipientName, recipientContact, channel, type, title, message, relatedItemId, relatedMatchId, isRead, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    recipientName,
    recipientContact,
    channel,
    type,
    title,
    message,
    relatedItemId,
    relatedMatchId,
    createdAt
  );

  const notification = {
    id,
    recipientName,
    recipientContact,
    channel,
    type,
    title,
    message,
    relatedItemId,
    relatedMatchId,
    isRead: 0,
    createdAt,
  };

  emitEvent('notification', notification);
  return notification;
}
