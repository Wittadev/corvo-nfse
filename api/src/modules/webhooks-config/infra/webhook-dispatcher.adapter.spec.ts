import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { lookup as dnsLookup } from 'node:dns';
import {
  verifyWebhookSignature,
  WebhookDeliveryHttpError,
  WebhookDispatcherAdapter,
} from './webhook-dispatcher.adapter';
import { WebhookValidationError } from '../domain/errors';
import { WebhookEvent } from '../domain/webhook-event';

jest.mock('node:dns', () => ({
  ...jest.requireActual<typeof import('node:dns')>('node:dns'),
  lookup: jest.fn(),
}));

const event = {
  id: 'evt_123',
  type: 'nfse.invoice.authorized',
  environment: 'test',
} as unknown as WebhookEvent;

// Test-only adapter that skips the address check, so a local server can stand in for a public host.
class PermissiveAdapter extends WebhookDispatcherAdapter {
  protected override readonly lookup = ((
    _host: string,
    options: { all?: boolean },
    cb: (e: null, a: unknown, f?: number) => void,
  ) =>
    options.all
      ? cb(null, [{ address: '127.0.0.1', family: 4 }])
      : cb(null, '127.0.0.1', 4)) as never;
}

describe('WebhookDispatcherAdapter', () => {
  let server: Server;
  let port: number;
  let seen:
    | {
        method?: string;
        sig?: string;
        eventId?: string;
        eventType?: string;
        body: string;
      }
    | undefined;
  let respond: (res: import('node:http').ServerResponse) => void;

  beforeEach(async () => {
    seen = undefined;
    respond = (res) => res.writeHead(204).end();
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        seen = {
          method: req.method,
          sig: String(req.headers['x-conceito-signature']),
          eventId: String(req.headers['x-conceito-event-id']),
          eventType: String(req.headers['x-conceito-event-type']),
          body,
        };
        respond(res);
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  });
  afterEach(() => new Promise<void>((r) => server.close(() => r())));

  it('posts the signed event with timestamped HMAC and event headers', async () => {
    const adapter = new PermissiveAdapter();
    const nowSec = Math.floor(Date.now() / 1000);
    const sig = adapter.sign(event, 'whsec_test', nowSec);
    await expect(
      adapter.send(`http://hook.example:${port}/x`, event, sig),
    ).resolves.toEqual({ statusCode: 204 });
    expect(seen).toMatchObject({
      method: 'POST',
      sig,
      eventId: 'evt_123',
      eventType: 'nfse.invoice.authorized',
    });
    expect(seen!.sig).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(
      verifyWebhookSignature(seen!.body, seen!.sig, 'whsec_test', 300, nowSec),
    ).toBe(true);
    expect(JSON.parse(seen!.body)).toMatchObject({ id: 'evt_123' });
  });

  it('verifyWebhookSignature rejects altered body, old timestamp, and wrong secret', () => {
    const adapter = new PermissiveAdapter();
    const t = 1_700_000_000;
    const sig = adapter.sign(event, 'whsec_real', t);
    const rawBody = JSON.stringify(event);

    expect(verifyWebhookSignature(rawBody, sig, 'whsec_real', 300, t + 10)).toBe(true);
    expect(verifyWebhookSignature(`${rawBody} `, sig, 'whsec_real', 300, t + 10)).toBe(false);
    expect(verifyWebhookSignature(rawBody, sig, 'whsec_real', 300, t + 301)).toBe(false);
    expect(verifyWebhookSignature(rawBody, sig, 'whsec_wrong', 300, t + 10)).toBe(false);
    expect(verifyWebhookSignature(rawBody, undefined, 'whsec_real', 300, t)).toBe(false);
  });

  it('does not follow a redirect to an internal address (3xx fails the delivery)', async () => {
    let hits = 0;
    const internal = createServer((_q, res) => {
      hits++;
      res.writeHead(200).end();
    });
    await new Promise<void>((r) => internal.listen(0, '127.0.0.1', r));
    const internalPort = (internal.address() as AddressInfo).port;
    respond = (res) =>
      res
        .writeHead(307, { Location: `http://127.0.0.1:${internalPort}/` })
        .end();

    await expect(
      new PermissiveAdapter().send(
        `http://hook.example:${port}/x`,
        event,
        'abc',
      ),
    ).rejects.toMatchObject({ statusCode: 307 });
    expect(hits).toBe(0);
    await new Promise<void>((r) => internal.close(() => r()));
  });

  it('rejects a literal private IP without connecting', async () => {
    await expect(
      new WebhookDispatcherAdapter().send(
        `http://127.0.0.1:${port}/x`,
        event,
        'abc',
      ),
    ).rejects.toBeInstanceOf(WebhookValidationError);
    await expect(
      new WebhookDispatcherAdapter().send(
        `http://[::ffff:7f00:1]:${port}/x`,
        event,
        'abc',
      ),
    ).rejects.toBeInstanceOf(WebhookValidationError);
    expect(seen).toBeUndefined();
  });

  it('refuses a hostname that resolves to a private address at connect time (DNS rebinding)', async () => {
    (dnsLookup as unknown as jest.Mock).mockImplementation(
      (_h: string, _o: unknown, cb: (e: null, a: unknown[]) => void) =>
        cb(null, [{ address: '10.0.0.5', family: 4 }]),
    );
    await expect(
      new WebhookDispatcherAdapter().send(
        `http://rebind.example:${port}/x`,
        event,
        'abc',
      ),
    ).rejects.toBeInstanceOf(WebhookValidationError);
    expect(seen).toBeUndefined();
  });

  it('maps non-2xx responses to WebhookDeliveryHttpError', async () => {
    respond = (res) => res.writeHead(500).end();
    await expect(
      new PermissiveAdapter().send(
        `http://hook.example:${port}/x`,
        event,
        'abc',
      ),
    ).rejects.toBeInstanceOf(WebhookDeliveryHttpError);
  });
});
