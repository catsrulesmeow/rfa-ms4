const crypto = require('node:crypto');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const webpush = require('web-push');

const projectId = 'rfamessenger-f30ee';
const appUrl = 'https://catsrulesmeow.github.io/rfa-ms4/';
const pageSize = 100;

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function markerId(path) {
  return crypto.createHash('sha256').update(path).digest('hex');
}

function privateRecipient(chatId, senderId) {
  if (!chatId.startsWith('private_')) return null;
  const participants = chatId.slice('private_'.length).split('_');
  return participants.find((uid) => uid && uid !== senderId) || null;
}

async function getRecipients(db, chatId, senderId) {
  if (chatId === 'group') {
    const users = await db.collection('users')
      .where('notificationSettings.group', '==', true)
      .get();
    return users.docs.filter((user) => user.id !== senderId);
  }

  const recipientId = privateRecipient(chatId, senderId);
  if (!recipientId) return [];
  const recipient = await db.collection('users').doc(recipientId).get();
  return recipient.exists && recipient.get('notificationSettings.private') === true
    ? [recipient]
    : [];
}

function messagePreview(message) {
  if (message.type === 'sticker') return 'Te envió un sticker.';
  if (message.type === 'photo') return 'Te envió una foto.';
  const text = String(message.text || 'Tienes un mensaje nuevo.').trim();
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

async function sendToRecipient(db, userDoc, chatId, message) {
  const subscriptions = await userDoc.ref.collection('pushSubscriptions').get();
  const payload = JSON.stringify({
    title: String(message.senderName || 'Aurora Messenger').slice(0, 80),
    body: messagePreview(message),
    url: appUrl,
    tag: `aurora-${chatId}`
  });

  for (const subscriptionDoc of subscriptions.docs) {
    const subscription = subscriptionDoc.get('subscription');
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) continue;
    try {
      await webpush.sendNotification(subscription, payload, { TTL: 86400, urgency: 'high' });
    } catch (error) {
      const status = error.statusCode || error.status;
      if (status === 404 || status === 410) {
        await subscriptionDoc.ref.delete().catch(() => {});
        continue;
      }
      throw error;
    }
  }
}

async function main() {
  const serviceAccount = JSON.parse(requiredEnv('FIREBASE_SERVICE_ACCOUNT_JSON'));
  const vapidPublicKey = requiredEnv('VAPID_PUBLIC_KEY');
  const vapidPrivateKey = requiredEnv('VAPID_PRIVATE_KEY');
  const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:aurora-push@example.com';

  initializeApp({
    credential: cert({ ...serviceAccount, projectId })
  });
  const db = getFirestore();
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const stateRef = db.collection('_auroraPushWorker').doc('state');
  const stateSnapshot = await stateRef.get();
  if (!stateSnapshot.exists) {
    await stateRef.set({ lastProcessedAt: Date.now(), initializedAt: Date.now() });
    console.log('Push polling initialized; existing messages will not be sent.');
    return;
  }

  let cursor = Number(stateSnapshot.get('lastProcessedAt')) || 0;
  let maxCreatedAt = cursor;
  let query = db.collectionGroup('messages')
    .where('createdAt', '>=', cursor)
    .orderBy('createdAt', 'asc')
    .limit(pageSize);
  const processedRef = stateRef.collection('processed');
  let processedCount = 0;
  let sentCount = 0;

  while (true) {
    const page = await query.get();
    if (page.empty) break;

    for (const messageDoc of page.docs) {
      const createdAt = Number(messageDoc.get('createdAt'));
      if (Number.isFinite(createdAt)) maxCreatedAt = Math.max(maxCreatedAt, createdAt);
      const chatDoc = messageDoc.ref.parent.parent;
      if (!chatDoc || chatDoc.parent.id !== 'chats') continue;
      const message = messageDoc.data();

      const markerRef = processedRef.doc(markerId(messageDoc.ref.path));
      const markerSnapshot = await markerRef.get();
      if (markerSnapshot.exists) continue;

      if (!message.senderId || message.type === 'system') {
        await markerRef.set({ path: messageDoc.ref.path, processedAt: Date.now(), skipped: true });
        processedCount++;
        continue;
      }

      const recipients = await getRecipients(db, chatDoc.id, message.senderId);
      for (const recipient of recipients) {
        await sendToRecipient(db, recipient, chatDoc.id, message);
        sentCount++;
      }
      await markerRef.set({ path: messageDoc.ref.path, processedAt: Date.now() });
      processedCount++;
    }

    const lastDocument = page.docs[page.docs.length - 1];
    query = db.collectionGroup('messages')
      .where('createdAt', '>=', cursor)
      .orderBy('createdAt', 'asc')
      .startAfter(lastDocument)
      .limit(pageSize);
  }

  if (maxCreatedAt > cursor) cursor = maxCreatedAt;
  await stateRef.set({ lastProcessedAt: cursor, lastRunAt: Date.now() }, { merge: true });
  console.log(`Push poll complete: ${processedCount} messages, ${sentCount} deliveries.`);
}

main().catch((error) => {
  console.error('Push polling failed:', error.message);
  process.exitCode = 1;
});
