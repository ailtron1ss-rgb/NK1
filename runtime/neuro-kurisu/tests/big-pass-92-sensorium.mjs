import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { access, chmod, mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { inspectCameraFile } from '../src/organism/body/CameraEvidenceProcessor.ts';
import { OrganismRuntime } from '../src/organism/core/OrganismRuntime.ts';
import { MemoryStateStore } from '../src/organism/persistence/MemoryStateStore.ts';
import { BoundedOperationalJournal } from '../src/organism/persistence/BoundedOperationalJournal.ts';

const previousEnv = {
  PATH: process.env.PATH,
  DEVICE_VISION_LIVE: process.env.DEVICE_VISION_LIVE,
  NEURO_ACTION_RECEIPT_DIR: process.env.NEURO_ACTION_RECEIPT_DIR,
  NK1_TEST_CAMERA_MARKER: process.env.NK1_TEST_CAMERA_MARKER,
};
const dir = await mkdtemp(path.join(os.tmpdir(), 'nk-p92-'));
const semanticDir = await mkdtemp(path.join(os.tmpdir(), 'nk-p92-backend-'));
let rt;
let rtBackend;

const jpeg = Buffer.from([
  0xff,0xd8,0xff,0xc0,0x00,0x11,0x08,0x00,0xf0,0x01,0x40,
  0x03,0x01,0x11,0x00,0x02,0x11,0x01,0x03,0x11,0x01,0xff,0xd9,
]);

try {
  const image = path.join(dir, 'sample.jpg');
  await writeFile(image, jpeg);
  const first = await inspectCameraFile({ path: image, cameraId: 0, previousHash: '' });
  const second = await inspectCameraFile({ path: image, cameraId: 0, previousHash: first.sha256 });
  assert.equal(first.width, 320);
  assert.equal(first.height, 240);
  assert.equal(first.novelty01, 1);
  assert.equal(second.novelty01, 0);

  rt = new OrganismRuntime({
    stateFile: path.join(dir, 'organism.json'),
    worldStateFile: path.join(dir, 'world.json'),
    autoRun: false,
    stateStore: new MemoryStateStore(),
    worldStateStore: new MemoryStateStore(),
    journal: new BoundedOperationalJournal(),
  });
  await rt.init();
  const ev = rt.core.recordCameraEvidence(first);
  assert.equal(ev.captures, 1);
  assert.equal(rt.core.snapshot().facets.embodiment.cameraEvidence.last?.sha256, first.sha256);
  assert.equal(rt.core.snapshot().facets.embodiment.cameraEvidence.semanticVisionAvailable, false);

  // Exercise the real ActionGateway camera tool without touching Android hardware.
  // The fake Termux executable writes the same bounded JPEG fixture to the requested output path.
  const binDir = path.join(semanticDir, 'bin');
  await mkdir(binDir, { recursive: true });
  const fakeCamera = path.join(binDir, 'termux-camera-photo');
  const fakeCameraSource = [
    '#!/usr/bin/env node',
    "const fs = require('node:fs');",
    'const args = process.argv.slice(2);',
    'if (process.env.NK1_TEST_CAMERA_MARKER) fs.writeFileSync(process.env.NK1_TEST_CAMERA_MARKER, "ran");',
    "if (args[0] !== '-c' || !args[2]) process.exit(2);",
    'fs.writeFileSync(args[2], Buffer.from([0xff,0xd8,0xff,0xc0,0x00,0x11,0x08,0x00,0xf0,0x01,0x40,0x03,0x01,0x11,0x00,0x02,0x11,0x01,0x03,0x11,0x01,0xff,0xd9]));',
    '',
  ].join('\n');
  await writeFile(fakeCamera, fakeCameraSource, { mode: 0o755 });
  await chmod(fakeCamera, 0o755);

  process.env.PATH = `${binDir}${path.delimiter}${previousEnv.PATH ?? ''}`;
  process.env.DEVICE_VISION_LIVE = '1';
  process.env.NEURO_ACTION_RECEIPT_DIR = path.join(semanticDir, 'receipts');
  const cameraMarker = path.join(semanticDir, 'camera-command-ran');
  process.env.NK1_TEST_CAMERA_MARKER = cameraMarker;

  const semanticBackend = {
    id: 'test-vision',
    async analyze(input) {
      const file = await stat(input.imagePath);
      assert.equal(file.size, jpeg.length, 'semantic backend must receive the exact camera fixture');
      return {
        semantic: true,
        sceneLabel: 'lab',
        confidence01: .91,
        objects: [{ label: 'desk', kind: 'object', confidence01: .94 }],
        relations: [{ from: 'desk', relation: 'inside', to: 'lab', confidence01: .77 }],
        events: [],
        backend: 'test-vision',
        latencyMs: 1,
        evidenceKind: 'model-output',
      };
    },
  };
  rtBackend = new OrganismRuntime({
    stateFile: path.join(semanticDir, 'organism.json'),
    worldStateFile: path.join(semanticDir, 'world.json'),
    autoRun: false,
    stateStore: new MemoryStateStore(),
    worldStateStore: new MemoryStateStore(),
    journal: new BoundedOperationalJournal(),
    visionBackend: semanticBackend,
  });
  await rtBackend.init();

  const cameraInput = rtBackend.cameraCaptureToolInput(0, false);
  const cameraOptions = { idempotencyKey: 'a'.repeat(64) };
  const blocked = await rtBackend.captureCamera(0, false, cameraOptions);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.outcomeClass, 'approval-required');
  await assert.rejects(access(cameraMarker), { code: 'ENOENT' }, 'camera command must not run before one-shot approval');

  const approval = await rtBackend.core.requestActionToolApproval(
    'organism.device.capture', cameraInput, 'p92-synthetic-camera-test', cameraOptions, 'execute',
  );
  assert.equal(approval.created, true);
  assert.ok(approval.request?.id);
  const resolved = await rtBackend.core.resolveActionToolApproval(approval.request.id, true);
  assert.equal(resolved.ok, true);

  const captured = await rtBackend.captureCamera(0, false, { ...cameraOptions, approvalId: approval.request.id });
  assert.equal(captured.ok, true);
  assert.equal(await readFile(cameraMarker, 'utf8'), 'ran');
  assert.equal(captured.semanticVision, true);
  assert.equal(captured.semanticBackend, 'test-vision');
  assert.equal(rtBackend.core.cameraEvidenceSnapshot().semanticFrames, 1);
  assert.equal(rtBackend.core.p41PerceptionSnapshot().scene.label, 'lab');
  assert.equal(rtBackend.core.p41NextPerception(), null);
  assert.ok(captured.evidence?.path, 'camera evidence must retain a path through semantic analysis');
  await assert.rejects(access(captured.evidence.path), { code: 'ENOENT' }, 'temporary camera payload must be removed after semantic analysis');

  console.log(`P92_SENSORIUM=PASS bytes=${first.byteLength} size=${first.width}x${first.height} entropy=${first.byteEntropy01.toFixed(3)} novelty2=${second.novelty01} semanticBackend=PASS actionGateway=PASS cleanup=PASS`);
} finally {
  if (rtBackend) await rtBackend.stop().catch(() => {});
  if (rt) await rt.stop().catch(() => {});
  if (previousEnv.PATH === undefined) delete process.env.PATH; else process.env.PATH = previousEnv.PATH;
  if (previousEnv.DEVICE_VISION_LIVE === undefined) delete process.env.DEVICE_VISION_LIVE; else process.env.DEVICE_VISION_LIVE = previousEnv.DEVICE_VISION_LIVE;
  if (previousEnv.NEURO_ACTION_RECEIPT_DIR === undefined) delete process.env.NEURO_ACTION_RECEIPT_DIR; else process.env.NEURO_ACTION_RECEIPT_DIR = previousEnv.NEURO_ACTION_RECEIPT_DIR;
  if (previousEnv.NK1_TEST_CAMERA_MARKER === undefined) delete process.env.NK1_TEST_CAMERA_MARKER; else process.env.NK1_TEST_CAMERA_MARKER = previousEnv.NK1_TEST_CAMERA_MARKER;
  await rm(dir, { recursive: true, force: true });
  await rm(semanticDir, { recursive: true, force: true });
}
