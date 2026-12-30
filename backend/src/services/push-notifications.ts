const webPush = require('web-push');
const db = require('../config/db');

const publicKey = process.env.WEB_PUSH_PUBLIC_KEY?.trim() || '';
const privateKey = process.env.WEB_PUSH_PRIVATE_KEY?.trim() || '';
const vapidSubject = process.env.WEB_PUSH_SUBJECT?.trim() || 'mailto:admin@localhost';

if (Boolean(publicKey) !== Boolean(privateKey)) {
  throw new Error('WEB_PUSH_PUBLIC_KEY dan WEB_PUSH_PRIVATE_KEY harus dikonfigurasi bersama.');
}

if (publicKey && privateKey) {
  webPush.setVapidDetails(vapidSubject, publicKey, privateKey);
}

function getPublicKey() {
  return publicKey || null;
}

async function sendCriticalPushNotification(
  payload,
  targetRoles: string[] = ['manajemen']
) {
  if (!publicKey || !privateKey) {
    console.warn('Web Push belum dikirim: konfigurasi VAPID belum tersedia.');
    return { sent: 0, failed: 0, warning: 'Konfigurasi VAPID belum tersedia.' };
  }

  const normalizedRoles = Array.isArray(targetRoles)
    ? [...new Set(targetRoles.filter((role) => typeof role === 'string' && role.trim() !== ''))]
    : [];
  if (normalizedRoles.length === 0) {
    return { sent: 0, failed: 0, warning: 'Role penerima Web Push belum ditentukan.' };
  }

  const [subscriptions] = await db.execute(
    `SELECT ps.id_subscription, ps.endpoint, ps.p256dh, ps.auth
     FROM push_subscriptions ps
     INNER JOIN users u ON u.id_user = ps.id_user
     WHERE u.role = ANY(?::text[])`,
    [normalizedRoles]
  );
  if (subscriptions.length === 0) {
    return {
      sent: 0,
      failed: 0,
      warning: `Belum ada perangkat (${normalizedRoles.join(', ')}) yang berlangganan.`,
    };
  }

  let sent = 0;
  let failed = 0;
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webPush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: {
            p256dh: subscription.p256dh,
            auth: subscription.auth,
          },
        },
        JSON.stringify(payload)
      );
      sent += 1;
    } catch (err) {
      failed += 1;
      console.error(`Web Push gagal untuk subscription ${subscription.id_subscription}:`, err.message);
      if (err.statusCode === 404 || err.statusCode === 410) {
        try {
          await db.execute(
            'DELETE FROM push_subscriptions WHERE id_subscription = ?',
            [subscription.id_subscription]
          );
        } catch (deleteError) {
          console.error('Gagal menghapus subscription Web Push kedaluwarsa:', deleteError.message);
        }
      }
    }
  }));

  return {
    sent,
    failed,
    ...(failed > 0 ? { warning: 'Sebagian perangkat tidak menerima notifikasi push.' } : {}),
  };
}

module.exports = {
  getPublicKey,
  sendCriticalPushNotification,
};

export {};
