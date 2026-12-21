import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Run the browser helper in the existing Node suite, including Node 22 before native TS support.
const source = await readFile(new URL('../../src/lib/googleAuth.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const googleAuth = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

function setup(t) {
  const values = new Map();
  const id = {
    initialize: t.mock.fn(),
    prompt: t.mock.fn(),
    cancel: t.mock.fn(),
    disableAutoSelect: t.mock.fn(),
  };
  const descriptors = Object.getOwnPropertyDescriptors(globalThis);
  const globals = {
    window: { google: { accounts: { id, oauth2: {} } } },
    localStorage: {
      getItem: key => values.get(key),
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (descriptors[name]) Object.defineProperty(globalThis, name, descriptors[name]);
      else delete globalThis[name];
    });
  }
  const controller = new AbortController();
  const config = t.mock.fn(async () => ({ googleClientId: 'test-client' }));
  const signIn = t.mock.fn(async () => {});
  const start = () => googleAuth.startGoogleOneTap(config, signIn, controller.signal);
  return { id, controller, config, signIn, start };
}

test('One Tap requests automatic selection and exchanges a single ID credential', async t => {
  const { id, signIn, start } = setup(t);
  await start();
  const [options] = id.initialize.mock.calls[0].arguments;
  assert.equal(options.client_id, 'test-client');
  assert.equal(options.auto_select, true);
  assert.equal(id.prompt.mock.callCount(), 1);
  options.callback({});
  options.callback({ credential: 'google-id-token' });
  options.callback({ credential: 'duplicate' });
  assert.deepEqual(signIn.mock.calls.map(call => call.arguments), [['google-id-token']]);
});

test('manual sign-in cancels One Tap and ignores delayed credentials', async t => {
  const { controller, id, signIn, start } = setup(t);
  await start();
  controller.abort();
  assert.equal(id.cancel.mock.callCount(), 1);
  id.initialize.mock.calls[0].arguments[0].callback({ credential: 'late' });
  assert.equal(signIn.mock.callCount(), 0);
});

test('cancelling while the config loads prevents a late prompt', async t => {
  const { controller, id, start } = setup(t);
  const pending = start();
  controller.abort();
  await pending;
  assert.equal(id.initialize.mock.callCount(), 0);
});

test('logout suppresses auto-login until a successful manual Google sign-in', async t => {
  const { config, id, start } = setup(t);
  googleAuth.disableGoogleAutoSignIn();
  assert.equal(id.disableAutoSelect.mock.callCount(), 1);
  await start();
  assert.equal(config.mock.callCount(), 0);
  googleAuth.allowGoogleAutoSignIn();
  await start();
  assert.equal(id.prompt.mock.callCount(), 1);
});
