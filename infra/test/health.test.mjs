import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { App } = require('aws-cdk-lib');
const { Template } = require('aws-cdk-lib/assertions');
const stackModule = require('../lib/pitwall-f1-stack.ts');

const { version } = require('../package.json');

test('/health mengembalikan versi dari package.json', async () => {
  const stack = new stackModule.PitwallF1Stack(new App(), 'Test', { envName: 'test' });
  const functions = Object.values(Template.fromStack(stack).findResources('AWS::Lambda::Function'));
  const code = functions.map((f) => f.Properties.Code.ZipFile).find((c) => c?.includes('version'));
  const exports = {};
  new Function('exports', code)(exports);
  assert.equal(JSON.parse((await exports.handler()).body).version, version);
});

test('Versi semua package BE sama', () => {
  for (const file of ['../../package.json', '../../game-server/package.json', '../../game-server/package-lock.json', '../package-lock.json']) {
    assert.equal(require(file).version, version, file);
  }
});
