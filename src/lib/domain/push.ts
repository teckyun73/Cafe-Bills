import webpush from 'web-push';
import { isWebPushConfigured } from '../env';
import type { CafeBillsRepository } from '../store/repository';

let vapidConfigured = false;

function ensureVapid(): boolean {
  if (!isWebPushConfigured()) return false;
  if (!vapidConfigured) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'mailto:admin@company.com',
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!
    );
    vapidConfigured = true;
  }
  return true;
}

export async function sendWebPushToUsers(
  repo: CafeBillsRepository,
  userIds: string[],
  payload: { title: string; body: string; url: string }
): Promise<{ sent: number; failed: number }> {
  if (!ensureVapid() || userIds.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const subscriptions = await repo.listPushSubscriptionsByUsers(userIds);
  if (subscriptions.length === 0) {
    return { sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;
  const serialized = JSON.stringify(payload);

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          serialized
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await repo.deletePushSubscriptionByEndpoint(sub.endpoint);
        }
      }
    })
  );

  return { sent, failed };
}
