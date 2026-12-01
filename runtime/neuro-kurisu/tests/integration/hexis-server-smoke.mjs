import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { hexisEvidenceHttpStatus } from '../../src/server/hexis-evidence-http-status.mjs';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

assert.equal(hexisEvidenceHttpStatus('canonical-memory-not-found'), 404);
assert.equal(hexisEvidenceHttpStatus('source-trace-id-conflict'), 409);
assert.equal(hexisEvidenceHttpStatus('canonical-evidence-write-failed'), 500,
  'canonical persistence failures must not masquerade as client conflicts');
assert.equal(hexisEvidenceHttpStatus('invalid-evidence-payload'), 400);

const root = path.resolve(process.cwd());
const stateDir = await mkdtemp(path.join(tmpdir(), 'nk-hexis-'));
const port = 35600 + Math.floor(Math.random() * 800);
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), STATE_DIR: stateDir };
const child = spawn(process.execPath, ['--experimental-strip-types', 'src/server/server.mjs'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
let restartedChild = null;
let restartedOutput = '';
let output = '';
child.stdout.on('data', d => output += d);
child.stderr.on('data', d => output += d);
const base = `http://127.0.0.1:${port}`;
const post = async (route, payload) => fetch(`${base}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
const stopChild = async childProcess => {
  if (!childProcess || childProcess.exitCode !== null || childProcess.signalCode !== null) return;
  let timeout;
  const exited = new Promise(resolve => childProcess.once('exit', resolve));
  childProcess.kill('SIGTERM');
  const graceful = await Promise.race([
    exited.then(() => true),
    new Promise(resolve => { timeout = setTimeout(() => resolve(false), 3000); }),
  ]);
  if (timeout) clearTimeout(timeout);
  if (!graceful && childProcess.exitCode === null && childProcess.signalCode === null) {
    childProcess.kill('SIGKILL');
    await exited;
  }
};
try {
  let ready = false;
  for (let i = 0; i < 180; i++) {
    await new Promise(r => setTimeout(r, 100));
    try { const response = await fetch(`${base}/api/health`); const data = await response.json(); if (response.ok && data.ready === true) { ready = true; break; } } catch {}
  }
  if (!ready) throw new Error(`server-not-ready:${output.slice(-800)}`);
  const overview = await (await fetch(`${base}/api/organism/integration/hexis`)).json();
  if (!overview.ok || overview.hexis?.source?.name !== 'Hexis-main') throw new Error('hexis-overview');
  const sync = await (await post('/api/organism/integration/hexis/sync-memory', { limit: 16 })).json();
  if (!sync.ok || typeof sync.scanned !== 'number') throw new Error('hexis-sync');
  const memoryIndex = await (await fetch(`${base}/api/organism/integration/hexis/memories?limit=8`)).json();
  if (!memoryIndex.ok || !Array.isArray(memoryIndex.memoryIndex)) throw new Error('hexis-memory-index');
  if (memoryIndex.memoryIndex[0]?.id) {
    const memoryId = memoryIndex.memoryIndex[0].id;
    const sourceContent = 'Hexis server smoke direct source observation';
    const capturedAt = Date.now();
    const lineagePayload = {
      memoryId, sourceContent,
      trace: {
        id: 'hexis-server-smoke-lineage-001', source: 'world', kind: 'smoke-observation',
        confidence: .85, epistemicStatus: 'observation', at: capturedAt,
        provenance: {
          sourceId: 'smoke:source:001', sourceKind: 'server-smoke', capturedAt,
          evidenceClass: 'direct-observation',
          contentFingerprint: createHash('sha256').update(sourceContent, 'utf8').digest('hex'),
        },
      },
    };
    const initialConflictDiagnostics = await (await fetch(base + '/api/organism/integration/hexis')).json();
    const initialConflictCount = Number(initialConflictDiagnostics.hexis?.sourceTraceConflicts ?? 0);
    const lineageResponse = await post('/api/organism/integration/hexis/evidence/lineage', lineagePayload);
    const lineage = await lineageResponse.json();
    if (lineageResponse.status !== 200 || !lineage.ok || !lineage.result?.accepted || !lineage.result?.added) {
      throw new Error('hexis-live-evidence-lineage:' + JSON.stringify(lineage));
    }
    const replayResponse = await post('/api/organism/integration/hexis/evidence/lineage', lineagePayload);
    const replay = await replayResponse.json();
    if (replayResponse.status !== 200 || !replay.ok || !replay.result?.accepted || replay.result?.added) {
      throw new Error('hexis-live-evidence-lineage-replay:' + JSON.stringify(replay));
    }

    const replayConflictDiagnostics = await (await fetch(base + '/api/organism/integration/hexis')).json();
    if (Number(replayConflictDiagnostics.hexis?.sourceTraceConflicts ?? 0) !== initialConflictCount) {
      throw new Error('hexis-exact-replay-must-not-increment-conflict-counter:' + JSON.stringify({
        before: initialConflictCount,
        after: replayConflictDiagnostics.hexis?.sourceTraceConflicts,
      }));
    }
    const tamperedResponse = await post('/api/organism/integration/hexis/evidence/lineage', {
      ...lineagePayload, sourceContent: sourceContent + ' tampered',
    });
    if (tamperedResponse.status !== 400) throw new Error('hexis-live-evidence-fingerprint-guard:' + tamperedResponse.status);

    // Conflicting provenance for an immutable trace ID must be rejected as a
    // resource conflict, without replacing the first accepted source lineage.
    const conflictDiagnosticsBefore = await (await fetch(base + '/api/organism/integration/hexis')).json();
    const conflictCountBefore = Number(conflictDiagnosticsBefore.hexis?.sourceTraceConflicts ?? 0);
    const conflictingTraceResponse = await post('/api/organism/integration/hexis/evidence/lineage', {
      ...lineagePayload,
      trace: {
        ...lineagePayload.trace,
        provenance: {
          ...lineagePayload.trace.provenance,
          sourceId: 'smoke:spoofed-source:002',
        },
      },
    });
    const conflictingTrace = await conflictingTraceResponse.json();
    if (conflictingTraceResponse.status !== 409 || conflictingTrace.ok ||
        conflictingTrace.result?.accepted !== false || conflictingTrace.result?.added !== false ||
        conflictingTrace.result?.reason !== 'source-trace-id-conflict') {
      throw new Error('hexis-conflicting-trace-id-must-fail-closed:' + JSON.stringify(conflictingTrace));
    }

    const conflictDiagnosticsAfter = await (await fetch(base + '/api/organism/integration/hexis')).json();
    if (Number(conflictDiagnosticsAfter.hexis?.sourceTraceConflicts) !== conflictCountBefore + 1) {
      throw new Error('hexis-source-trace-conflict-must-increment-audit-counter:' + JSON.stringify({
        before: conflictCountBefore,
        after: conflictDiagnosticsAfter.hexis?.sourceTraceConflicts,
      }));
    }

    const originalAfterConflictResponse = await post('/api/organism/integration/hexis/evidence/lineage', lineagePayload);
    const originalAfterConflict = await originalAfterConflictResponse.json();
    if (originalAfterConflictResponse.status !== 200 || !originalAfterConflict.ok ||
        !originalAfterConflict.result?.accepted || originalAfterConflict.result?.added ||
        originalAfterConflict.result?.reason !== 'duplicate-source-lineage') {
      throw new Error('hexis-original-lineage-must-survive-conflict:' + JSON.stringify(originalAfterConflict));
    }
    await stopChild(child);
    restartedChild = spawn(process.execPath, ['--experimental-strip-types', 'src/server/server.mjs'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    restartedChild.stdout.on('data', d => restartedOutput += d);
    restartedChild.stderr.on('data', d => restartedOutput += d);
    let restartedReady = false;
    for (let i = 0; i < 180; i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
      try {
        const response = await fetch(base + '/api/health');
        const data = await response.json();
        if (response.ok && data.ready === true) { restartedReady = true; break; }
      } catch {}
    }
    if (!restartedReady) throw new Error('server-restart-not-ready:' + restartedOutput.slice(-1200));
    const restoredDiagnostics = await (await fetch(base + '/api/organism/integration/hexis')).json();
    if (Number(restoredDiagnostics.hexis?.sourceTraceConflicts) !== conflictCountBefore + 1) {
      throw new Error('hexis-source-trace-conflict-counter-must-survive-restart:' + JSON.stringify({
        expected: conflictCountBefore + 1,
        actual: restoredDiagnostics.hexis?.sourceTraceConflicts,
      }));
    }
    const restoredReplayResponse = await post('/api/organism/integration/hexis/evidence/lineage', lineagePayload);
    const restoredReplay = await restoredReplayResponse.json();
    if (restoredReplayResponse.status !== 200 || !restoredReplay.ok ||
        !restoredReplay.result?.accepted || restoredReplay.result?.added ||
        restoredReplay.result?.reason !== 'duplicate-source-lineage') {
      throw new Error('hexis-evidence-lineage-root-persistence:' + JSON.stringify(restoredReplay));
    }
  }
  if (memoryIndex.memoryIndex[0]?.id) {
    const belief = await (await post('/api/organism/integration/hexis/belief/revise', { memoryId: memoryIndex.memoryIndex[0].id, stance: 'supports', context: 'server-smoke', evidence: { ref: 'server-smoke-evidence', trust01: .8 } })).json();
    if (!belief.ok || !belief.result?.audit) throw new Error('hexis-belief-revise');
    const duplicate = await (await post('/api/organism/integration/hexis/belief/revise', { memoryId: memoryIndex.memoryIndex[0].id, stance: 'supports', context: 'server-smoke', evidence: { ref: 'server-smoke-evidence', trust01: .8 } })).json();
    if (!duplicate.ok || duplicate.result?.audit?.applied !== false) throw new Error('hexis-belief-dedupe');
  }
  const exportRes = await (await fetch(`${base}/api/organism/integration/hexis/hmx/export`)).json();
  if (!exportRes.ok || exportRes.document?.hmx_version !== '1.7' || !Array.isArray(exportRes.document?.sections?.memories)) throw new Error('hexis-hmx-export');
  const stageRes = await (await post('/api/organism/integration/hexis/hmx/stage', { document: exportRes.document, intent: 'port', strategy: 'additive' })).json();
  if (!stageRes.ok || stageRes.stage?.status !== 'staged') throw new Error('hexis-hmx-stage');
  const acceptRes = await (await post('/api/organism/integration/hexis/hmx/decide', { stagingId: stageRes.stage.stagingId, decision: 'accept' })).json();
  if (!acceptRes.ok || acceptRes.stage?.status !== 'accepted') throw new Error('hexis-hmx-accept');
  if (memoryIndex.memoryIndex[0]?.id) {
    const proposal = await (await post('/api/organism/integration/hexis/retention/propose', { memoryId: memoryIndex.memoryIndex[0].id, action: 'archive', reason: 'server-smoke' })).json();
    if (!proposal.ok || !proposal.proposal?.id) throw new Error('hexis-retention-propose');
    const blocked = await (await post('/api/organism/integration/hexis/retention/apply', { proposalId: proposal.proposal.id, confirmed: false })).json();
    if (blocked.ok !== false && blocked.error !== 'retention-explicit-confirmation-required') throw new Error('hexis-retention-confirmation');
    const applied = await (await post('/api/organism/integration/hexis/retention/apply', { proposalId: proposal.proposal.id, confirmed: true })).json();
    if (!applied.ok || applied.proposal?.status !== 'accepted') throw new Error('hexis-retention-apply');
  }
  const execution = await (await post('/api/organism/integration/hexis/execution-plan', { actionKind: 'tool.execute', requestedPlacement: 'local', risk01: .9 })).json();
  if (!execution.ok || execution.plan?.resolvedPlacement !== 'sandbox') throw new Error('hexis-execution');
  const policy = await (await post('/api/organism/integration/hexis/policy', { connectorId: 'telegram', actionKind: 'send', contexts: ['chat'], requiresApproval: true, allowAutonomous: false, allowedTargets: ['smoke-user'] })).json();
  if (!policy.ok || !policy.policy?.id) throw new Error('hexis-policy-grant');
  const denied = await fetch(`${base}/api/organism/integration/hexis/policy/evaluate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ connectorId: 'telegram', actionKind: 'send', context: 'chat', target: 'smoke-user', confirmed: false }) });
  if (denied.status !== 403) throw new Error(`hexis-policy-deny:${denied.status}`);
  const allowed = await (await post('/api/organism/integration/hexis/policy/evaluate', { connectorId: 'telegram', actionKind: 'send', context: 'chat', target: 'smoke-user', confirmed: true })).json();
  if (!allowed.ok || allowed.result?.allowed !== true) throw new Error('hexis-policy-allow');
  const out = await (await post('/api/organism/integration/hexis/outbox/enqueue', { idempotencyKey: 'server-smoke-hexis', kind: 'notify', channel: 'telegram', payload: { text: 'smoke' } })).json();
  if (!out.ok || !out.result?.id) throw new Error('hexis-outbox-enqueue');
  const replay = await (await post('/api/organism/integration/hexis/outbox/enqueue', { idempotencyKey: 'server-smoke-hexis', kind: 'notify', channel: 'telegram', payload: { text: 'smoke' } })).json();
  if (!replay.ok || replay.result?.id !== out.result.id) throw new Error('hexis-outbox-idempotency-replay');
  const conflictResponse = await post('/api/organism/integration/hexis/outbox/enqueue', { idempotencyKey: 'server-smoke-hexis', kind: 'notify', channel: 'telegram', payload: { text: 'different logical action' } });
  const conflict = await conflictResponse.json();
  if (conflictResponse.status !== 409 || conflict.error !== 'idempotency-key-conflict') throw new Error('hexis-outbox-idempotency-conflict');
  const missingKeyResponse = await post('/api/organism/integration/hexis/outbox/enqueue', { idempotencyKey: '', kind: 'notify', channel: 'telegram', payload: { text: 'invalid' } });
  if (missingKeyResponse.status !== 400) throw new Error('hexis-outbox-missing-idempotency-key');
  const claimResponse = await post('/api/organism/integration/hexis/outbox/claim', { id: out.result.id, leaseMs: 10_000 });
  const claim = await claimResponse.json();
  if (claimResponse.status !== 200 || !claim.ok || claim.result?.status !== 'publishing' || !claim.result?.leaseToken) {
    throw new Error('hexis-outbox-claim:' + JSON.stringify(claim));
  }
  const visibleOutbox = await (await fetch(base + '/api/organism/integration/hexis/outbox')).json();
  const visibleClaim = visibleOutbox.outbox?.find(entry => entry.id === out.result.id);
  if (!visibleClaim || Object.hasOwn(visibleClaim, 'leaseToken')) throw new Error('hexis-outbox-list-must-redact-lease-token');
  const duplicateClaim = await post('/api/organism/integration/hexis/outbox/claim', { id: out.result.id, leaseMs: 10_000 });
  if (duplicateClaim.status !== 409) throw new Error('hexis-outbox-active-lease-must-have-single-owner');
  const missingLeaseAck = await post('/api/organism/integration/hexis/outbox/ack', { id: out.result.id, published: true });
  if (missingLeaseAck.status !== 400) throw new Error('hexis-outbox-ack-requires-lease-token');
  const wrongLeaseAck = await post('/api/organism/integration/hexis/outbox/ack', { id: out.result.id, leaseToken: 'wrong-worker-token', published: true });
  if (wrongLeaseAck.status !== 409) throw new Error('hexis-outbox-ack-rejects-non-owner');
  const ackResponse = await post('/api/organism/integration/hexis/outbox/ack', {
    id: out.result.id, leaseToken: claim.result.leaseToken, published: true,
  });
  const ack = await ackResponse.json();
  if (ackResponse.status !== 200 || !ack.ok || ack.result?.status !== 'published' ||
      ack.result?.leaseToken !== undefined || ack.result?.leaseExpiresAt !== undefined) {
    throw new Error('hexis-outbox-ack:' + JSON.stringify(ack));
  }

  const expiringOut = await (await post('/api/organism/integration/hexis/outbox/enqueue', {
    idempotencyKey: 'server-smoke-hexis-expiring', kind: 'notify', channel: 'telegram', payload: { text: 'expired-lease' },
  })).json();
  const expiringClaimResponse = await post('/api/organism/integration/hexis/outbox/claim', { id: expiringOut.result.id, leaseMs: 1_000 });
  const expiringClaim = await expiringClaimResponse.json();
  if (expiringClaimResponse.status !== 200 || !expiringClaim.ok || !expiringClaim.result?.leaseToken) {
    throw new Error('hexis-outbox-expiring-claim:' + JSON.stringify(expiringClaim));
  }
  await new Promise(resolve => setTimeout(resolve, 1_050));
  const expiredAck = await post('/api/organism/integration/hexis/outbox/ack', {
    id: expiringOut.result.id, leaseToken: expiringClaim.result.leaseToken, published: true,
  });
  if (expiredAck.status !== 409) throw new Error('hexis-outbox-expired-lease-ack-must-be-rejected');
  const reclaimResponse = await post('/api/organism/integration/hexis/outbox/reclaim', { maxAgeMs: 1_000 });
  const reclaim = await reclaimResponse.json();
  if (reclaimResponse.status !== 200 || reclaim.reclaimed !== 1) throw new Error('hexis-outbox-expired-lease-reclaim:' + JSON.stringify(reclaim));
  const reclaimedClaimResponse = await post('/api/organism/integration/hexis/outbox/claim', { id: expiringOut.result.id, leaseMs: 10_000 });
  const reclaimedClaim = await reclaimedClaimResponse.json();
  if (reclaimedClaimResponse.status !== 200 || !reclaimedClaim.ok ||
      reclaimedClaim.result?.leaseToken === expiringClaim.result.leaseToken) {
    throw new Error('hexis-outbox-reclaim-must-rotate-lease-token');
  }
  const staleLeaseAck = await post('/api/organism/integration/hexis/outbox/ack', {
    id: expiringOut.result.id, leaseToken: expiringClaim.result.leaseToken, published: true,
  });
  if (staleLeaseAck.status !== 409) throw new Error('hexis-outbox-stale-lease-cannot-ack-new-claim');
  const reclaimedAckResponse = await post('/api/organism/integration/hexis/outbox/ack', {
    id: expiringOut.result.id, leaseToken: reclaimedClaim.result.leaseToken, published: true,
  });
  if (reclaimedAckResponse.status !== 200) throw new Error('hexis-outbox-reclaimed-lease-ack');

  // Concurrent independent writes must share the Runtime mutation queue and
  // both survive the checkpoint/restart boundary.
  const concurrentOutboxPayloads = [
    { idempotencyKey: 'server-smoke-hexis-concurrent-a', kind: 'notify', channel: 'telegram', payload: { text: 'concurrent-a' } },
    { idempotencyKey: 'server-smoke-hexis-concurrent-b', kind: 'notify', channel: 'telegram', payload: { text: 'concurrent-b' } },
  ];
  const concurrentOutboxResults = await Promise.all(concurrentOutboxPayloads.map(async payload => {
    const response = await post('/api/organism/integration/hexis/outbox/enqueue', payload);
    return { status: response.status, body: await response.json() };
  }));
  for (const result of concurrentOutboxResults) {
    if (result.status !== 200 || !result.body.ok || !result.body.result?.id) {
      throw new Error('hexis-concurrent-outbox-enqueue:' + JSON.stringify(result));
    }
  }
  const concurrentOutboxIds = concurrentOutboxResults.map(result => result.body.result.id);
  if (new Set(concurrentOutboxIds).size !== 2) throw new Error('hexis-concurrent-outbox-identities-must-be-distinct');
  const persistedLeaseOut = await (await post('/api/organism/integration/hexis/outbox/enqueue', {
    idempotencyKey: 'server-smoke-hexis-persisted-lease', kind: 'notify', channel: 'telegram', payload: { text: 'persisted-lease' },
  })).json();
  const persistedLeaseClaim = await (await post('/api/organism/integration/hexis/outbox/claim', {
    id: persistedLeaseOut.result.id, leaseMs: 10_000,
  })).json();
  if (!persistedLeaseClaim.ok || !persistedLeaseClaim.result?.leaseToken) throw new Error('hexis-persisted-lease-claim');
  const beforeConcurrentRestart = await (await fetch(base + '/api/organism/integration/hexis/outbox')).json();
  for (const id of [...concurrentOutboxIds, persistedLeaseOut.result.id]) {
    if (!beforeConcurrentRestart.ok || !beforeConcurrentRestart.outbox?.some(entry => entry.id === id)) {
      throw new Error('hexis-concurrent-outbox-missing-before-restart:' + id);
    }
  }
  const listedPersistedLease = beforeConcurrentRestart.outbox.find(entry => entry.id === persistedLeaseOut.result.id);
  if (Object.hasOwn(listedPersistedLease, 'leaseToken')) throw new Error('hexis-outbox-list-leaks-persisted-lease-token');

  await stopChild(restartedChild);
  restartedChild = null;
  restartedOutput = '';
  restartedChild = spawn(process.execPath, ['--experimental-strip-types', 'src/server/server.mjs'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  restartedChild.stdout.on('data', d => restartedOutput += d);
  restartedChild.stderr.on('data', d => restartedOutput += d);
  let concurrentRestartReady = false;
  for (let i = 0; i < 180; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
    try {
      const response = await fetch(base + '/api/health');
      const data = await response.json();
      if (response.ok && data.ready === true) { concurrentRestartReady = true; break; }
    } catch {}
  }
  if (!concurrentRestartReady) throw new Error('hexis-concurrent-restart-not-ready:' + restartedOutput.slice(-1200));
  const afterConcurrentRestart = await (await fetch(base + '/api/organism/integration/hexis/outbox')).json();
  for (const id of [...concurrentOutboxIds, persistedLeaseOut.result.id]) {
    if (!afterConcurrentRestart.ok || !afterConcurrentRestart.outbox?.some(entry => entry.id === id)) {
      throw new Error('hexis-concurrent-outbox-lost-after-restart:' + id);
    }
  }
  const persistedLeaseAckResponse = await post('/api/organism/integration/hexis/outbox/ack', {
    id: persistedLeaseOut.result.id,
    leaseToken: persistedLeaseClaim.result.leaseToken,
    published: true,
  });
  const persistedLeaseAck = await persistedLeaseAckResponse.json();
  if (persistedLeaseAckResponse.status !== 200 || persistedLeaseAck.result?.status !== 'published') {
    throw new Error('hexis-persisted-lease-ack-after-restart:' + JSON.stringify(persistedLeaseAck));
  }
  console.log('HEXIS_CONCURRENT_OUTBOX=PASS');
  console.log('HEXIS_OUTBOX_LEASE=PASS');
  console.log('HEXIS_SERVER_SMOKE=PASS');
} finally {
  // Both server processes must be fully reaped before deleting their shared
  // persistence directory; a fixed sleep does not close the file-handle race.
  await Promise.all([stopChild(child), stopChild(restartedChild)]);
  await rm(stateDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
