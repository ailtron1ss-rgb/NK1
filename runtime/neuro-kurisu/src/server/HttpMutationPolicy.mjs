const NON_SERIALIZED_POST_PATHS = new Set([
  // These handlers already enter Runtime's queue around their Core work, or
  // intentionally remain outside it while waiting on remote/device I/O.
  '/api/organism/learning/compound-repair-revision',
  '/api/organism/integration/web/validate',
  '/api/organism/voice/speak',
  '/api/organism/voice/listen',
  '/api/organism/voice/interrupt',
  '/api/organism/voice/turn',
  '/api/organism/chat',
  '/api/organism/vision/capture',
  '/api/organism/vision/capture-if-useful',
  '/api/organism/skills/execute',
  '/api/organism/projects/tool',
  '/api/organism/projects/step',
  // Bounded read-only operations do not mutate the canonical organism state.
  '/api/organism/memory-benchmark',
  '/api/organism/memory/mem0/search',
]);

const MUTATING_GET_PATHS = new Set([
  // Legacy GET contracts that currently update capability/channel state.
  '/api/organism/integration/capability/authorize',
  '/api/organism/integration/search',
  '/api/organism/integration/pma',
  // Read-after-write consistency: do not expose an outbox snapshot while an
  // enqueue/claim/ack transaction is still awaiting its durable flush.
  '/api/organism/integration/hexis/outbox',
]);

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Default-deny scheduling policy: all write verbs enter Runtime's FIFO queue
 * unless the exact route is explicitly classified as long-running external I/O
 * or read-only. State-changing GET routes must be explicitly listed.
 */
export function shouldSerializeHttpMutation(method, pathname) {
  const verb = String(method || 'GET').trim().toUpperCase();
  const path = String(pathname || '/').split('?', 1)[0] || '/';
  if (!path.startsWith('/api/')) return false;
  if (MUTATING_METHODS.has(verb)) return !NON_SERIALIZED_POST_PATHS.has(path);
  return verb === 'GET' && MUTATING_GET_PATHS.has(path);
}

export const httpMutationPolicySnapshot = Object.freeze({
  mutatingMethods: Object.freeze([...MUTATING_METHODS]),
  nonSerializedPostPaths: Object.freeze([...NON_SERIALIZED_POST_PATHS]),
  mutatingGetPaths: Object.freeze([...MUTATING_GET_PATHS]),
});
