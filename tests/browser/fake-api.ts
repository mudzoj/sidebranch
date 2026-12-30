// A stand-in for api.anthropic.com on this machine. The browser is told to
// resolve the real name to it, so the shipped extension needs no test hook.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Obviously not a real key. */
export const KEY = 'sk-ant-test-not-real';

/** The usual answer to the automatic explanation, unlike that to anything typed. */
export const EXPLAINED = 'It is about when to water.';

/** Whether a request's latest question is the one asked without anything being typed. */
const explains = (body: any) => /(^|My question:\n\n)Explain this$/.test(body?.messages?.at(-1).content.at(-1).text ?? '');

export type Step =
  | { text: string }
  | { wait: number }
  /** Until `release()`. */
  | { hold: true }
  | { stop: string }
  | { error: string; message?: string }
  | { fallback: true }
  | { drop: true };

export type Reply =
  | { status: number; type?: string; message?: string; errorCode?: string; headers?: Record<string, string> }
  | { steps: Step[] };

export interface Seen {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: any;
}

let certificate: { key: Buffer; cert: Buffer } | undefined;
function selfSigned() {
  if (certificate) return certificate;
  const dir = mkdtempSync(join(tmpdir(), 'sidebranch-cert-'));
  const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  execFileSync(
    'openssl',
    ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=api.anthropic.com', '-keyout', key, '-out', cert],
    { stdio: 'ignore' },
  );
  certificate = { key: readFileSync(key), cert: readFileSync(cert) };
  rmSync(dir, { recursive: true });
  return certificate;
}

export async function startFakeApi() {
  const requests: Seen[] = [];
  const queued: Reply[] = [];
  const explanations: Reply[] = [];
  const held: (() => void)[] = [];
  const state = { aborted: 0 };

  const fail = (response: ServerResponse, reply: Extract<Reply, { status: number }>) => {
    response.writeHead(reply.status, { 'content-type': 'application/json', ...reply.headers });
    const details = reply.errorCode ? { details: { error_code: reply.errorCode } } : {};
    response.end(
      JSON.stringify({ type: 'error', error: { type: reply.type ?? 'api_error', message: reply.message ?? 'Failed', ...details } }),
    );
  };

  async function stream(response: ServerResponse, model: string, steps: Step[]) {
    let over = false;
    response.on('close', () => {
      if (!response.writableFinished && !over) state.aborted++;
      over = true;
    });
    const send = (type: string, data: object = {}) => {
      if (!over) response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    };
    const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    send('message_start', {
      message: { id: 'msg_1', type: 'message', role: 'assistant', model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } },
    });
    let index = 0;
    send('content_block_start', { index, content_block: { type: 'thinking', thinking: '', signature: '' } });
    send('ping');
    send('content_block_delta', { index, delta: { type: 'thinking_delta', thinking: 'SECRET THOUGHTS' } });
    send('content_block_delta', { index, delta: { type: 'signature_delta', signature: 'sig' } });
    send('content_block_stop', { index });
    let open = false;
    const close = () => {
      if (open) send('content_block_stop', { index });
      open = false;
    };
    let stop = 'end_turn';
    for (const step of steps) {
      await pause(5);
      if (over) return;
      if ('text' in step) {
        if (!open) send('content_block_start', { index: ++index, content_block: { type: 'text', text: '' } });
        open = true;
        send('content_block_delta', { index, delta: { type: 'text_delta', text: step.text } });
      } else if ('wait' in step) await pause(step.wait);
      else if ('hold' in step) await new Promise<void>((done) => held.push(done));
      else if ('stop' in step) stop = step.stop;
      else if ('fallback' in step) {
        close();
        const content_block = { type: 'fallback', from: { model }, to: { model: 'claude-other' }, trigger: { type: 'refusal', category: 'cyber' } };
        send('content_block_start', { index: ++index, content_block });
        send('content_block_stop', { index });
      } else if ('error' in step) {
        send('error', { error: { type: step.error, message: step.message ?? 'Failed' } });
        over = true;
        return response.end();
      } else if ('drop' in step) {
        await pause(50);
        over = true;
        return response.destroy();
      }
    }
    close();
    send('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } });
    send('message_stop');
    over = true;
    response.end();
  }

  const server = createServer(selfSigned(), (request, response) => {
    let text = '';
    request.on('data', (chunk) => (text += chunk));
    request.on('end', () => {
      if (request.method === 'OPTIONS') return response.writeHead(204).end();
      const body = text ? JSON.parse(text) : null;
      const path = request.url!;
      requests.push({ method: request.method!, path, headers: request.headers, body });
      // The SDK sends the key as a bearer token.
      if (request.headers.authorization !== `Bearer ${KEY}`) {
        return fail(response, { status: 401, type: 'authentication_error', message: 'invalid x-api-key' });
      }
      const explaining = explains(body);
      const reply = (explaining ? explanations : queued).shift();
      if (reply && 'status' in reply) return fail(response, reply);
      if (path.startsWith('/v1/models')) {
        response.writeHead(200, { 'content-type': 'application/json' });
        return response.end(JSON.stringify({ data: [], has_more: false, first_id: null, last_id: null }));
      }
      const usual = explaining ? [{ text: EXPLAINED }] : [{ text: 'Morning water soaks in ' }, { text: 'before the heat.' }];
      void stream(response, body.model, reply?.steps ?? usual);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));

  return {
    port: (server.address() as AddressInfo).port,
    requests,
    /** The questions asked, without the key checks. */
    asked: () => requests.filter((request) => request.path.startsWith('/v1/messages')),
    /** Answers the next request but for an automatic explanation, instead of the usual answer. */
    reply: (reply: Reply) => void queued.push(reply),
    /** The same, for the next automatic explanation. */
    explain: (reply: Reply) => void explanations.push(reply),
    /** How many replies are holding now. Wait for one before releasing it. */
    get holding() {
      return held.length;
    },
    release: () => held.splice(0).forEach((done) => done()),
    get aborted() {
      return state.aborted;
    },
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}

export type FakeApi = Awaited<ReturnType<typeof startFakeApi>>;
