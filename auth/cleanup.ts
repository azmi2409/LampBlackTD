import { sign, type KeyObject } from 'node:crypto';
import { attachDatabasePool } from '@neon/functions';
import { parseTriggerInvocation } from '@neon/functions/triggers';
import type { Pool } from 'pg';
import WebSocket from 'ws';
import { hex64, production, publicHex, runtimePool, signingKey, subjectId } from './settings.ts';

export const cleanupSchedule = 'lampblack-auth-cleanup';

export async function purgeUsers(pool: Pool, key: KeyObject, socket: WebSocket) {
  try {
    const publicKey = publicHex(key);
    const deadline = AbortSignal.timeout(20000);
    const abort = () => socket.terminate();
    deadline.addEventListener('abort', abort, { once: true });
    try {
      // One response and its rotated challenge may arrive in the same network frame.
      const inbox: WebSocket.RawData[] = [];
      let wake: (() => void) | undefined;
      socket.on('message', (data) => {
        if (inbox.length >= 4) socket.terminate();
        else inbox.push(data);
        wake?.();
      });
      socket.on('close', () => wake?.());
      socket.on('error', () => socket.terminate());
      const receive = async (kind: string) => {
        for (;;) {
          if (!inbox.length && socket.readyState <= WebSocket.OPEN) {
            const { promise, resolve } = Promise.withResolvers<void>();
            wake = resolve;
            await promise;
            wake = undefined;
          }
          const data = inbox.shift();
          if (!data) throw new Error('Cleanup socket closed');
          const message = JSON.parse(data.toString()) as { k?: unknown; nonce?: unknown; subject?: unknown };
          if (message?.k === 'hi') continue;
          if (message?.k !== kind) throw new Error('Unexpected cleanup response');
          return message;
        }
      };
      const challenge = async () => {
        const { nonce } = await receive('challenge');
        if (typeof nonce !== 'string' || !hex64.test(nonce)) throw new Error('Invalid cleanup challenge');
        return nonce;
      };
      const send = (k: 'cleanup' | 'ack', nonce: string, subject?: string) => {
        const text = `lampblack:${k}:${nonce}${subject ? `:${subject}` : ''}`;
        const proof = sign(null, Buffer.from(text), key).toString('hex');
        socket.send(JSON.stringify({ k, publicKey, proof, subject }));
      };
      for (let i = 0; i < 8; i++) {
        send('cleanup', await challenge());
        const { subject } = await receive('purge');
        if (subject === '') return;
        if (typeof subject !== 'string' || !subjectId.test(subject)) throw new Error('Invalid cleanup subject');
        const nonce = await challenge();
        // Session, OAuth account and completed handoff all cascade from the user.
        // Deleting zero rows is success on a redelivery after a lost ACK.
        await pool.query('DELETE FROM lampblack_auth."user" WHERE id = $1', [subject]);
        send('ack', nonce, subject);
        await receive('acked');
      }
    } finally {
      deadline.removeEventListener('abort', abort);
      socket.terminate();
    }
  } catch (error) {
    socket.terminate();
    throw error;
  }
}

let pool: Pool | undefined;
export default {
  async fetch(request: Request) {
    if (new URL(request.url).pathname !== '/' || request.method !== 'POST') return new Response(null, { status: 404 });
    const delivery = await parseTriggerInvocation(request);
    if (!delivery.ok || delivery.invocation.trigger.name !== cleanupSchedule) return new Response(null, { status: 403 });
    try {
      if (!production(process.env)) return new Response(null, { status: 403 });
      const key = signingKey(process.env, 'AUTH_CLEANUP_PRIVATE_KEY');
      if (!pool) {
        pool = runtimePool(process.env, 'cleanup');
        attachDatabasePool(pool, { onUnexpectedError: () => console.error('Lampblack auth cleanup database connection error') });
      }
      // Pool opens a connection only once Blood has a subject to delete.
      await purgeUsers(pool, key, new WebSocket('wss://play.lampblack.web.id/ws', {
        origin: 'https://play.lampblack.web.id', maxPayload: 1024, handshakeTimeout: 5000,
      }));
      return new Response(null, { status: 204 });
    } catch {
      // 503 requests trigger redelivery; never include subject, proof or DB/provider details.
      return new Response(null, { status: 503, headers: { 'Retry-After': '60' } });
    }
  },
};
