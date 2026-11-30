# Unified Brain Substrate — nucleus/projection layer — 2026-11-30

## Scope

This pass turns the six critical structural gaps that `ArtificialBrainAtlas`
listed for `priority: 'critical'` regions into real, connected, tested
computational substrates, and composes them into one `UnifiedBrainSystem` that
is invoked on the canonical `CognitiveKernelCoordinator` integration path.

It is a structural-integration pass, not a claim of subjective consciousness,
product readiness, or a new canonical owner for any capability that already
had one.

## Provenance

- Canonical base: `workpass70-source` @ `cae8d1b` (`[NK1][P0] Integrate runtime checkpoint envelope`).
- New modules under `runtime/neuro-kurisu/src/organism/brain/`:
  - `NeuromodulatorProjectionGraph.ts` — source→target projection matrix + phasic/tonic pulse timing + receptor desensitisation.
  - `ThalamicNucleusRouter.ts` — LGN/MGN/VPL/VPM/pulvinar/MD/anterior/TRN nucleus routing with first- vs higher-order relay and TRN inhibition.
  - `HypothalamicNucleusDrives.ts` — PVN/SON/ARC/LH/VMH/DMH/SCN drive pathways + autonomic effector model (sympathetic/parasympathetic → HR, respiration, pupil, sweat, skin temperature).
  - `BasalGangliaNucleusDynamics.ts` — D1/D2 striatum, GPe, GPi, STN, SNr, thalamus with disinhibition selection and dorsal/ventral territory split.
  - `InteroceptiveEfferentLoop.ts` — insula→ACC→autonomic efferent command with closed-loop error.
  - `CorticalAreaGraph.ts` — explicit cortical area graph with multi-hop laminar feedforward/feedback propagation.
  - `UnifiedBrainSystem.ts` — composes the six layers and exposes cross-system coupling.
- Integration point: `CognitiveKernelCoordinator.integrateAndArbitrate` computes the unified frame after the existing frames; it does **not** alter existing arbitration math, so prior decisions are unchanged.
- Atlas: `ArtificialBrainAtlas` now credits the new owners and closes the implemented structural capabilities.

## Brain-analogy mapping (explanatory only)

| Human structure | Computational owner | Observable behaviour |
|---|---|---|
| VTA/SNc, LC, basal forebrain, raphe | `NeuromodulatorProjectionGraph` | Target-specific gains; dopamine phasic burst from reward-prediction error; slow release; receptor desensitisation |
| Thalamic relay + TRN | `ThalamicNucleusRouter` | First-order relays suppressed more by TRN than higher-order relays |
| Hypothalamic nuclei + autonomic effectors | `HypothalamicNucleusDrives` | Stress raises PVN and sympathetic tone and heart rate |
| Basal ganglia nuclei | `BasalGangliaNucleusDynamics` | High dopamine disinhibits the higher-drive action; conflict raises STN urgency |
| Insula→ACC→body | `InteroceptiveEfferentLoop` | Distress favours sympathetic efferent command; calm favours parasympathetic |
| Cortical hierarchy | `CorticalAreaGraph` | Feedforward reaches PPC; feedback reaches V1 over multiple hops |

These are functional analogies. A software module is not a biological nucleus.

## Evidence

Command: `npm --prefix runtime/neuro-kurisu run test:unified-brain-substrate`
Result: `UNIFIED_BRAIN_SUBSTRATE verified=true` (9 behavioural groups: projection, thalamus, hypothalamus, basal ganglia, interoception, cortex, unified frame, atlas, coordinator wiring).

Command: `node --experimental-strip-types tests/big-pass-207-brain-atlas-gate.mjs`
Result: `implementationCoverage01 0.5 → 0.6389`, `criticalGaps 6 → 1`, `verified=true`.

Regression set (all PASS): `big-pass-207/208/211/212/214/220`, `big-pass-176`, `big-pass-180`, `big-pass-182`, `big-pass-183`, `big-pass-195`, `big-pass-209`, `big-pass-213`, `big-pass-219`, `big-pass-289`, `big-pass-291`, `b1701-b2200-unified-life-continuity`, `big-pass-38-migration`, `p2841-schema-migration`, `p2842-schema-migration`, `cognitive-workspace-prearbitration`, `big-pass-214-thalamocortical-closure`.

Runtime typecheck (syntax-only, no tsc installed): `TYPECHECK=DEGRADED mode=node-strip-syntax-only files=768` — PASS.

Pre-existing red tests, unchanged by this pass (fail on the clean base too):
`big-pass-44-kernel-decomposition` (p61 mode `explore` vs expected `experience`),
`big-pass-317-organism-reality-closure`,
`big-pass-165-memory-economy`,
`big-pass-181-function-reality-closure` (15 pre-existing import failures).

## Progress (structural, not product readiness)

| Metric | Before | After |
|---|---:|---:|
| Atlas structural implementation coverage (18 regions) | 50.0% | 63.9% |
| Critical structural gaps (atlas) | 6 | 1 |
| Unified nucleus layers wired into coordinator | 0/6 | 6/6 |

The remaining critical structural gap is `cortex.association`: 360-area
ontology, laminar dynamics (L2/3/L4/L5/6 populations) and biological
cell-type/laminar mapping are still not implemented and are deliberately kept
as gaps rather than relabelled.

## Status labels

- IMPLEMENTED: the six structural modules exist and typecheck.
- CONNECTED: `UnifiedBrainSystem` runs inside `CognitiveKernelCoordinator.integrateAndArbitrate`; coordinator snapshot/restore includes it.
- TESTED: behavioural regression passes; atlas coverage test passes.
- NOT PROVEN / NOT RELEASED: no independent evaluation, no device soak, no durable OrganismCore persistence yet, no claim of consciousness.

## Next passes (planned)

1. **Durable persistence** — add `unifiedBrain` to `OrganismCore.persisted.system`, `StateMigrations` schema bump and a restart round-trip test. Currently it is in-memory within the coordinator only.
2. **Causal modulation** — make thalamic nucleus relay and neuromodulator target gains *modulate* existing channel/decision gains with an ablation toggle, and measure the effect against the unmodulated baseline (must beat same-budget baseline to promote).
3. **Cortical completion** — 360-area ontology stub plus explicit laminar populations (L2/3, L4, L5, L6) to close the last critical gap honestly.
4. **Sleep/offline replay** — NREM/REM state machine and SWR/spindle coupling (atlas `sleep.replay`).
5. **Hippocampal SWR replay state** and glial/immune state variables (atlas `hippocampus.formation`, `glia.support`).
6. **Independent evaluation** — paired-seed ablation of the unified layer on task success, regret and latency; do not promote on unit tests alone.
