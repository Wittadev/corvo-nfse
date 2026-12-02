import express, { type Request, type Response } from 'express';
import { verifyWebhookSignature } from '../../../api/src/modules/webhooks-config/domain/webhook-signature';

export function createWebhookHandler(secret: string, toleranceSec = 300) {
  return (req: Request, res: Response) => {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : typeof req.body === 'string'
        ? req.body
        : '';

    const sigHeader = req.header('X-Conceito-Signature');
    if (!verifyWebhookSignature(rawBody, sigHeader, secret, toleranceSec)) {
      return res.status(401).json({ error: 'invalid_signature' });
    }

    const eventId = req.header('X-Conceito-Event-Id') ?? null;
    const eventType = req.header('X-Conceito-Event-Type') ?? null;
    const payload = JSON.parse(rawBody || '{}') as Record<string, unknown>;

    return res.status(200).json({
      received: true,
      eventId,
      eventType,
      id: payload.id ?? eventId,
    });
  };
}

export function createWebhookApp(secret = process.env.CONCEITO_WEBHOOK_SECRET ?? '') {
  const app = express();
  app.post(
    '/webhooks/conceito-fiscal',
    express.raw({ type: 'application/json' }),
    createWebhookHandler(secret),
  );
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? 4000);
  createWebhookApp().listen(port, () => {
    console.log(`Conceito Fiscal webhook receiver listening on :${port}`);
  });
}
