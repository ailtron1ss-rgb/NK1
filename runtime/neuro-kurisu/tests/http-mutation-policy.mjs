import assert from 'node:assert/strict';
import test from 'node:test';
import { httpMutationPolicySnapshot, shouldSerializeHttpMutation } from '../src/server/HttpMutationPolicy.mjs';

test('known Core write and review routes enter the shared Runtime queue', () => {
  for (const [method, path] of [
    ['POST', '/api/organism/personhood/interest'],
    ['POST', '/api/organism/integration/hexis/outbox/claim'],
    ['POST', '/api/organism/integration/hexis/outbox/ack'],
    ['POST', '/api/organism/integration/outbound'],
    ['POST', '/api/organism/constitution/proposals'],
    ['POST', '/api/organism/constitution/proposals/p-123/review'],
    ['POST', '/api/organism/learning/skills/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/promote'],
    ['PATCH', '/api/organism/memory/write-policy'],
    ['DELETE', '/api/organism/memory/entry/123'],
  ]) {
    assert.equal(shouldSerializeHttpMutation(method, path), true, `${method} ${path} must be serialized`);
  }
});

test('long external I/O and known read-only POST routes do not hold the mutation queue', () => {
  for (const path of [
    '/api/organism/learning/compound-repair-revision',
    '/api/organism/integration/web/validate',
    '/api/organism/voice/speak',
    '/api/organism/voice/listen',
    '/api/organism/voice/turn',
    '/api/organism/chat',
    '/api/organism/vision/capture',
    '/api/organism/vision/capture-if-useful',
    '/api/organism/skills/execute',
    '/api/organism/projects/tool',
    '/api/organism/projects/step',
    '/api/organism/memory-benchmark',
    '/api/organism/memory/mem0/search',
  ]) {
    assert.equal(shouldSerializeHttpMutation('POST', path), false, `${path} must stay outside the request-wide queue`);
  }
});

test('legacy state-changing GET routes are serialized while ordinary reads are not', () => {
  for (const path of [
    '/api/organism/integration/capability/authorize',
    '/api/organism/integration/search',
    '/api/organism/integration/pma',
    '/api/organism/integration/hexis/outbox',
  ]) assert.equal(shouldSerializeHttpMutation('GET', path), true, path);

  for (const path of ['/health', '/api/health', '/api/organism/status', '/api/organism/avatar']) {
    assert.equal(shouldSerializeHttpMutation('GET', path), false, path);
  }
  assert.equal(shouldSerializeHttpMutation('OPTIONS', '/api/organism/personhood/interest'), false);
  assert.equal(shouldSerializeHttpMutation('POST', '/health'), false);
});

test('the policy is explicit and enumerable for audit tooling', () => {
  assert.deepEqual(httpMutationPolicySnapshot.mutatingMethods, ['POST', 'PUT', 'PATCH', 'DELETE']);
  assert.ok(httpMutationPolicySnapshot.nonSerializedPostPaths.length >= 10);
  assert.ok(httpMutationPolicySnapshot.mutatingGetPaths.includes('/api/organism/integration/capability/authorize'));
});
