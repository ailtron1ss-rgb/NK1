import { randomUUID } from 'node:crypto';
import { snapshotPlainData } from '../../core/PlainDataSnapshot.ts';
import { sha256Stable } from '../../core/StableSerialization.ts';
export type HexisEvidenceStance = 'supports' | 'contradicts';
export type HexisReviewDecision = 'approve' | 'correct' | 'forget';
export type HexisHmxIntent = 'port' | 'duplicate' | 'telepathy' | 'analysis';
export type HexisHmxStrategy = 'additive' | 'authoritative' | 'deliberative' | 'analysis_only';
export type HexisOutboxStatus = 'pending' | 'publishing' | 'published' | 'failed';
export type HexisExecutionPlacement = 'local' | 'sandbox' | 'remote' | 'companion';
export interface HexisEvidenceSource {
    ref?: string;
    label?: string;
    contentHash?: string;
    trust01?: number;
    note?: string;
}
export interface HexisBeliefState {
    memoryId: string;
    confidence01: number;
    trust01: number;
    sourceKeys: string[];
    contradictingSourceKeys: string[];
    updatedAt: number;
}
export interface HexisBeliefRevisionAudit {
    id: string;
    memoryId: string;
    stance: HexisEvidenceStance;
    evidence: HexisEvidenceSource;
    priorConfidence01: number;
    posteriorConfidence01: number;
    priorTrust01: number;
    posteriorTrust01: number;
    independent: boolean;
    applied: boolean;
    reason: string;
    policy: 'residual_v1';
    context?: string;
    at: number;
    digest: string;
}
export interface HexisTemporalAssertion {
    id: string;
    memoryId: string;
    valueHash: string;
    summary: string;
    confidence01: number;
    validFrom: number;
    validUntil: number | null;
    supersedesId?: string;
    source: string;
    at: number;
}
export interface HexisLearningReviewItem {
    id: string;
    kind: 'semantic_belief' | 'new_procedure' | 'revised_strategy' | 'proposed_skill';
    title: string;
    content: string;
    sourceMemoryId?: string;
    evidence: Record<string, unknown>;
    status: 'pending' | 'approved' | 'corrected' | 'forgotten';
    correction?: string;
    createdAt: number;
    decidedAt?: number;
}
export interface HexisLearningReview {
    id: string;
    periodStart: number;
    periodEnd: number;
    summary: string;
    status: 'pending' | 'completed';
    items: HexisLearningReviewItem[];
    createdAt: number;
    completedAt?: number;
}
export interface HexisFidelityReceipt {
    id: string;
    operation: 'compression' | 'archive' | 'forget' | 'hmx-import';
    sourceCount: number;
    retainedCount: number;
    sourceBytes: number;
    retainedBytes: number;
    fidelity01: number;
    regret01: number;
    at: number;
    digest: string;
}
export interface HexisRetentionProposal {
    id: string;
    memoryId: string;
    action: 'compress' | 'archive' | 'forget';
    reason: string;
    sourceBytes: number;
    projectedBytes: number;
    estimatedFidelity01: number;
    estimatedRegret01: number;
    status: 'proposed' | 'accepted' | 'rejected';
    createdAt: number;
}
export interface HexisHmxStage {
    stagingId: string;
    exportId: string;
    intent: HexisHmxIntent;
    strategy: HexisHmxStrategy;
    sourceSubjectId?: string;
    sectionCounts: Record<string, number>;
    protectedSections: string[];
    conflicts: Array<{
        path: string;
        kind: string;
        detail: string;
    }>;
    status: 'staged' | 'accepted' | 'rejected';
    createdAt: number;
    digest: string;
    stagedSections: Record<string, unknown>;
}
export interface HexisOutboxEntry {
    id: string;
    idempotencyKey: string;
    kind: string;
    channel: string;
    payload: unknown;
    status: HexisOutboxStatus;
    attempts: number;
    createdAt: number;
    updatedAt: number;
    publishedAt?: number;
    /** Bearer capability issued for the currently active publisher lease. */
    leaseToken?: string;
    /** A claim may be acknowledged only before this deadline. */
    leaseExpiresAt?: number;
    lastError?: string;
}
export interface HexisConnectorPolicy {
    id: string;
    connectorId: string;
    actionKind: string;
    contexts: string[];
    allowAutonomous: boolean;
    requiresApproval: boolean;
    allowedTargets: string[];
    deniedTargets: string[];
    maxPerWindow?: number;
    windowMs: number;
    expiresAt?: number;
    windowStartedAt: number;
    windowCount: number;
    status: 'active' | 'revoked';
    grantedAt: number;
}
export interface HexisExecutionPlan {
    id: string;
    actionKind: string;
    requestedPlacement: HexisExecutionPlacement;
    resolvedPlacement: HexisExecutionPlacement;
    risk01: number;
    requiresApproval: boolean;
    rationale: string;
    at: number;
}
export interface HexisAdaptationState {
    version: 1;
    source: {
        name: 'Hexis-main';
        mode: 'canonical-adapter';
        integratedAt: string;
    };
    beliefs: HexisBeliefState[];
    beliefAudit: HexisBeliefRevisionAudit[];
    temporal: HexisTemporalAssertion[];
    learningReviews: HexisLearningReview[];
    retentionProposals: HexisRetentionProposal[];
    fidelityReceipts: HexisFidelityReceipt[];
    hmxStages: HexisHmxStage[];
    outbox: HexisOutboxEntry[];
    connectorPolicies: HexisConnectorPolicy[];
    executions: HexisExecutionPlan[];
    metrics: {
        beliefRevisions: number;
        duplicateEvidence: number;
        temporalQueries: number;
        reviewsCreated: number;
        reviewDecisions: number;
        retentionProposals: number;
        hmxStaged: number;
        hmxAccepted: number;
        outboxQueued: number;
        outboxPublished: number;
        outboxIdempotencyConflicts: number;
        policyAllows: number;
        policyDenials: number;
        executionPlans: number;
    };
}
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
const digest = (value: unknown) => sha256Stable(value, 'legacy');
const sourceKey = (source: HexisEvidenceSource) => String(source.ref || source.label || source.contentHash || digest(source));
const nowMs = () => Date.now();

const HEXIS_POLICY_MAX_ENTRIES = 256;
const HEXIS_POLICY_MAX_TARGETS = 256;
const HEXIS_POLICY_MAX_WINDOW_MS = 31_536_000_000;
const HEXIS_POLICY_MAX_RATE = 1_000_000;
const HEXIS_OUTBOX_DEFAULT_LEASE_MS = 30_000;
const HEXIS_OUTBOX_MIN_LEASE_MS = 1_000;
const HEXIS_OUTBOX_MAX_LEASE_MS = 300_000;
const HEXIS_OUTBOX_LEGACY_LEASE_GRACE_MS = 60_000;

function isHexisPolicyRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isHexisPolicyText(value: unknown, maxLength: number): value is string {
    return typeof value === 'string' && value.trim().length > 0 &&
        value.length <= maxLength && !/[\u0000-\u001f\u007f]/.test(value);
}

function normalizeHexisPolicyStringList(
    value: unknown,
    maxEntries: number,
    maxStringLength: number,
    lowercase = false,
): string[] | null {
    if (!Array.isArray(value) || value.length > maxEntries) return null;
    const result: string[] = [];
    const seen = new Set<string>();
    for (const item of value) {
        if (!isHexisPolicyText(item, maxStringLength)) return null;
        const normalized = (lowercase ? item.trim().toLowerCase() : item.trim()).normalize('NFKC');
        if (!normalized) return null;
        if (!seen.has(normalized)) {
            seen.add(normalized);
            result.push(normalized);
        }
    }
    return result;
}

/** Persisted connector policy is an authorization boundary; malformed rows never survive restore. */
function normalizeHexisConnectorPolicy(value: unknown): HexisConnectorPolicy | null {
    if (!isHexisPolicyRecord(value)) return null;
    const row = value;
    if (!isHexisPolicyText(row.id, 256) || !isHexisPolicyText(row.connectorId, 128) ||
        !isHexisPolicyText(row.actionKind, 128) ||
        typeof row.allowAutonomous !== 'boolean' || typeof row.requiresApproval !== 'boolean' ||
        (row.status !== 'active' && row.status !== 'revoked')) return null;
    const contexts = normalizeHexisPolicyStringList(row.contexts, 32, 128);
    const allowedTargets = normalizeHexisPolicyStringList(row.allowedTargets, HEXIS_POLICY_MAX_TARGETS, 512);
    const deniedTargets = normalizeHexisPolicyStringList(row.deniedTargets, HEXIS_POLICY_MAX_TARGETS, 512);
    if (!contexts || contexts.length === 0 || !allowedTargets || !deniedTargets) return null;
    if (typeof row.windowMs !== 'number' || !Number.isSafeInteger(row.windowMs) ||
        row.windowMs < 1000 || row.windowMs > HEXIS_POLICY_MAX_WINDOW_MS ||
        typeof row.windowStartedAt !== 'number' || !Number.isSafeInteger(row.windowStartedAt) || row.windowStartedAt < 0 ||
        typeof row.windowCount !== 'number' || !Number.isSafeInteger(row.windowCount) ||
        row.windowCount < 0 || row.windowCount > HEXIS_POLICY_MAX_RATE ||
        typeof row.grantedAt !== 'number' || !Number.isSafeInteger(row.grantedAt) || row.grantedAt < 0) return null;
    if (row.maxPerWindow !== undefined &&
        (typeof row.maxPerWindow !== 'number' || !Number.isSafeInteger(row.maxPerWindow) ||
            row.maxPerWindow < 1 || row.maxPerWindow > HEXIS_POLICY_MAX_RATE)) return null;
    if (row.expiresAt !== undefined &&
        (typeof row.expiresAt !== 'number' || !Number.isSafeInteger(row.expiresAt) || row.expiresAt < 0)) return null;
    return {
        id: row.id.trim().normalize('NFKC'),
        connectorId: row.connectorId.trim().normalize('NFKC').toLowerCase(),
        actionKind: row.actionKind.trim().normalize('NFKC').toLowerCase(),
        contexts,
        allowAutonomous: row.allowAutonomous,
        requiresApproval: row.requiresApproval,
        allowedTargets,
        deniedTargets,
        ...(row.maxPerWindow === undefined ? {} : { maxPerWindow: row.maxPerWindow }),
        windowMs: row.windowMs,
        ...(row.expiresAt === undefined ? {} : { expiresAt: row.expiresAt }),
        windowStartedAt: row.windowStartedAt,
        windowCount: row.windowCount,
        status: row.status,
        grantedAt: row.grantedAt,
    };
}

function normalizeHexisConnectorPolicies(value: unknown): HexisConnectorPolicy[] {
    if (!Array.isArray(value)) return [];
    const candidates = value.slice(-HEXIS_POLICY_MAX_ENTRIES)
        .map(normalizeHexisConnectorPolicy)
        .filter((policy): policy is HexisConnectorPolicy => policy !== null);
    const counts = new Map<string, number>();
    for (const policy of candidates) counts.set(policy.id, (counts.get(policy.id) ?? 0) + 1);
    // Duplicate IDs are ambiguous for revocation; fail closed by dropping every duplicate.
    return candidates.filter(policy => counts.get(policy.id) === 1);
}

const HEXIS_SAFE_TEXT_CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;
function isHexisSafeText(value: unknown, maxLength: number, allowEmpty = false): value is string {
    return typeof value === 'string' && value.length <= maxLength &&
        (allowEmpty || value.trim().length > 0) && !HEXIS_SAFE_TEXT_CONTROL.test(value);
}
function isHexisUnit(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}
function isHexisSafeInteger(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function isHexisTime(value: unknown): value is number {
    return isHexisSafeInteger(value) && value <= 8_640_000_000_000_000;
}
function isHexisStringList(value: unknown, maxItems: number, maxText: number): value is string[] {
    return Array.isArray(value) && value.length <= maxItems &&
        value.every(item => isHexisSafeText(item, maxText));
}
function isHexisDigest(value: unknown): value is string {
    return typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
}
function isHexisRecordOfCounts(value: unknown): value is Record<string, number> {
    if (!isHexisPolicyRecord(value)) return false;
    const entries = Object.entries(value);
    return entries.length <= 128 && entries.every(([key, count]) =>
        isHexisSafeText(key, 128) && isHexisSafeInteger(count) && count <= 100_000);
}
function isHexisEvidenceSource(value: unknown): value is HexisEvidenceSource {
    if (!isHexisPolicyRecord(value)) return false;
    return (value.ref === undefined || isHexisSafeText(value.ref, 512)) &&
        (value.label === undefined || isHexisSafeText(value.label, 256)) &&
        (value.contentHash === undefined || isHexisSafeText(value.contentHash, 256)) &&
        (value.trust01 === undefined || isHexisUnit(value.trust01)) &&
        (value.note === undefined || isHexisSafeText(value.note, 2_000, true));
}
function isHexisBelief(value: unknown): value is HexisBeliefState {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.memoryId, 192) && isHexisUnit(value.confidence01) &&
        isHexisUnit(value.trust01) && isHexisStringList(value.sourceKeys, 256, 512) &&
        isHexisStringList(value.contradictingSourceKeys, 256, 512) && isHexisTime(value.updatedAt);
}
function isHexisBeliefAudit(value: unknown): value is HexisBeliefRevisionAudit {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.id, 128) && isHexisSafeText(value.memoryId, 192) &&
        (value.stance === 'supports' || value.stance === 'contradicts') &&
        isHexisEvidenceSource(value.evidence) && isHexisUnit(value.priorConfidence01) &&
        isHexisUnit(value.posteriorConfidence01) && isHexisUnit(value.priorTrust01) &&
        isHexisUnit(value.posteriorTrust01) && typeof value.independent === 'boolean' &&
        typeof value.applied === 'boolean' && isHexisSafeText(value.reason, 256) &&
        value.policy === 'residual_v1' &&
        (value.context === undefined || isHexisSafeText(value.context, 2_000, true)) &&
        isHexisTime(value.at) && isHexisDigest(value.digest);
}
function isHexisTemporalAssertion(value: unknown): value is HexisTemporalAssertion {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.id, 128) && isHexisSafeText(value.memoryId, 192) &&
        isHexisDigest(value.valueHash) && isHexisSafeText(value.summary, 2_000, true) &&
        isHexisUnit(value.confidence01) && isHexisTime(value.validFrom) &&
        (value.validUntil === null || isHexisTime(value.validUntil)) &&
        (value.supersedesId === undefined || isHexisSafeText(value.supersedesId, 128)) &&
        isHexisSafeText(value.source, 256) && isHexisTime(value.at);
}
function isHexisLearningReviewItem(value: unknown): value is HexisLearningReviewItem {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.id, 128) &&
        ['semantic_belief', 'new_procedure', 'revised_strategy', 'proposed_skill'].includes(String(value.kind)) &&
        isHexisSafeText(value.title, 256) && isHexisSafeText(value.content, 8_000, true) &&
        (value.sourceMemoryId === undefined || isHexisSafeText(value.sourceMemoryId, 192)) &&
        isHexisPolicyRecord(value.evidence) &&
        ['pending', 'approved', 'corrected', 'forgotten'].includes(String(value.status)) &&
        (value.correction === undefined || isHexisSafeText(value.correction, 2_000, true)) &&
        isHexisTime(value.createdAt) &&
        (value.decidedAt === undefined || isHexisTime(value.decidedAt));
}
function isHexisLearningReview(value: unknown): value is HexisLearningReview {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.id, 128) && isHexisTime(value.periodStart) &&
        isHexisTime(value.periodEnd) && value.periodEnd >= value.periodStart &&
        isHexisSafeText(value.summary, 2_000, true) &&
        (value.status === 'pending' || value.status === 'completed') &&
        Array.isArray(value.items) && value.items.length <= 50 &&
        value.items.every(isHexisLearningReviewItem) && isHexisTime(value.createdAt) &&
        (value.completedAt === undefined || isHexisTime(value.completedAt));
}
function isHexisRetentionProposal(value: unknown): value is HexisRetentionProposal {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.id, 128) && isHexisSafeText(value.memoryId, 192) &&
        ['compress', 'archive', 'forget'].includes(String(value.action)) &&
        isHexisSafeText(value.reason, 500, true) &&
        isHexisSafeInteger(value.sourceBytes) && isHexisSafeInteger(value.projectedBytes) &&
        isHexisUnit(value.estimatedFidelity01) && isHexisUnit(value.estimatedRegret01) &&
        ['proposed', 'accepted', 'rejected'].includes(String(value.status)) && isHexisTime(value.createdAt);
}
function isHexisFidelityReceipt(value: unknown): value is HexisFidelityReceipt {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.id, 128) &&
        ['compression', 'archive', 'forget', 'hmx-import'].includes(String(value.operation)) &&
        isHexisSafeInteger(value.sourceCount) && isHexisSafeInteger(value.retainedCount) &&
        isHexisSafeInteger(value.sourceBytes) && isHexisSafeInteger(value.retainedBytes) &&
        isHexisUnit(value.fidelity01) && isHexisUnit(value.regret01) &&
        isHexisTime(value.at) && isHexisDigest(value.digest);
}
function isHexisHmxConflict(value: unknown): boolean {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.path, 512) && isHexisSafeText(value.kind, 128) &&
        isHexisSafeText(value.detail, 2_000, true);
}
function isHexisHmxStage(value: unknown): value is HexisHmxStage {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.stagingId, 128) && isHexisSafeText(value.exportId, 256) &&
        ['port', 'duplicate', 'telepathy', 'analysis'].includes(String(value.intent)) &&
        ['additive', 'authoritative', 'deliberative', 'analysis_only'].includes(String(value.strategy)) &&
        (value.sourceSubjectId === undefined || isHexisSafeText(value.sourceSubjectId, 256)) &&
        isHexisRecordOfCounts(value.sectionCounts) &&
        isHexisStringList(value.protectedSections, 128, 128) &&
        Array.isArray(value.conflicts) && value.conflicts.length <= 256 &&
        value.conflicts.every(isHexisHmxConflict) &&
        ['staged', 'accepted', 'rejected'].includes(String(value.status)) &&
        isHexisTime(value.createdAt) && isHexisDigest(value.digest) &&
        isHexisPolicyRecord(value.stagedSections);
}
function isHexisOutboxEntry(value: unknown): value is HexisOutboxEntry {
    if (!isHexisPolicyRecord(value)) return false;
    const hasLeaseToken = value.leaseToken !== undefined;
    const hasLeaseExpiry = value.leaseExpiresAt !== undefined;
    if (hasLeaseToken !== hasLeaseExpiry) return false;
    if (hasLeaseToken && (
        !isHexisSafeText(value.leaseToken, 128) ||
        !isHexisTime(value.leaseExpiresAt) ||
        value.status !== 'publishing'
    )) return false;
    return isHexisSafeText(value.id, 128) && isHexisSafeText(value.idempotencyKey, 160) &&
        isHexisSafeText(value.kind, 128) && isHexisSafeText(value.channel, 128) &&
        Object.prototype.hasOwnProperty.call(value, 'payload') &&
        ['pending', 'publishing', 'published', 'failed'].includes(String(value.status)) &&
        isHexisSafeInteger(value.attempts) && value.attempts <= 1_000_000 &&
        isHexisTime(value.createdAt) && isHexisTime(value.updatedAt) &&
        (value.publishedAt === undefined || isHexisTime(value.publishedAt)) &&
        (value.lastError === undefined || isHexisSafeText(value.lastError, 1_000, true));
}
function isHexisExecutionPlan(value: unknown): value is HexisExecutionPlan {
    if (!isHexisPolicyRecord(value)) return false;
    return isHexisSafeText(value.id, 128) && isHexisSafeText(value.actionKind, 128) &&
        ['local', 'sandbox', 'remote', 'companion'].includes(String(value.requestedPlacement)) &&
        ['local', 'sandbox', 'remote', 'companion'].includes(String(value.resolvedPlacement)) &&
        isHexisUnit(value.risk01) && typeof value.requiresApproval === 'boolean' &&
        isHexisSafeText(value.rationale, 2_000, true) && isHexisTime(value.at);
}
function normalizeHexisRows<T>(
    value: unknown,
    limit: number,
    validate: (candidate: unknown) => candidate is T,
    identityKeys: (row: T) => string[],
): T[] {
    if (!Array.isArray(value)) return [];
    const valid = value.slice(-limit).filter(validate);
    const counts = new Map<string, number>();
    for (const row of valid) {
        for (const key of identityKeys(row)) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return valid.filter(row => identityKeys(row).every(key => counts.get(key) === 1));
}

const protectedSections = new Set(['identity', 'worldview', 'drives', 'emotional_triggers', 'narrative', 'goals']);
export function defaultHexisAdaptationState(): HexisAdaptationState {
    return { version: 1, source: { name: 'Hexis-main', mode: 'canonical-adapter', integratedAt: '2026-10-08' }, beliefs: [], beliefAudit: [], temporal: [], learningReviews: [], retentionProposals: [], fidelityReceipts: [], hmxStages: [], outbox: [], connectorPolicies: [], executions: [], metrics: { beliefRevisions: 0, duplicateEvidence: 0, temporalQueries: 0, reviewsCreated: 0, reviewDecisions: 0, retentionProposals: 0, hmxStaged: 0, hmxAccepted: 0, outboxQueued: 0, outboxPublished: 0, outboxIdempotencyConflicts: 0, policyAllows: 0, policyDenials: 0, executionPlans: 0 } };
}
export class HexisAdaptationFabric {
    private state = defaultHexisAdaptationState();
    restore(raw?: Partial<HexisAdaptationState> | null): void {
        const defaults = defaultHexisAdaptationState();
        let value: Record<string, unknown>;
        try {
            // Persisted state is untrusted input. Copy only bounded inert own-data
            // properties before reading any field; never execute accessors or retain
            // proxies/class instances in the live organism state.
            const detached = snapshotPlainData(raw ?? {}, { allowNonFiniteNumbers: true });
            if (!isHexisPolicyRecord(detached)) throw new Error('hexis-snapshot-root-invalid');
            value = detached;
        } catch {
            this.state = defaults;
            return;
        }

        const normalizedPolicies = normalizeHexisConnectorPolicies(value.connectorPolicies);
        const metricInput = isHexisPolicyRecord(value.metrics)
            ? value.metrics
            : Object.create(null) as Record<string, unknown>;
        const metrics = Object.fromEntries(
            Object.entries(defaults.metrics).map(([key, fallback]) => {
                const candidate = metricInput[key];
                return [key, Number.isSafeInteger(candidate) && (candidate as number) >= 0
                    ? candidate as number
                    : fallback];
            }),
        ) as HexisAdaptationState['metrics'];

        this.state = {
            version: defaults.version,
            source: defaults.source,
            beliefs: normalizeHexisRows(value.beliefs, 1024, isHexisBelief, row => [row.memoryId]),
            beliefAudit: normalizeHexisRows(value.beliefAudit, 2048, isHexisBeliefAudit, row => [row.id]),
            temporal: normalizeHexisRows(value.temporal, 4096, isHexisTemporalAssertion, row => [row.id]),
            learningReviews: normalizeHexisRows(value.learningReviews, 96, isHexisLearningReview, row => [row.id]),
            retentionProposals: normalizeHexisRows(value.retentionProposals, 512, isHexisRetentionProposal, row => [row.id]),
            fidelityReceipts: normalizeHexisRows(value.fidelityReceipts, 512, isHexisFidelityReceipt, row => [row.id]),
            hmxStages: normalizeHexisRows(value.hmxStages, 32, isHexisHmxStage, row => [row.stagingId]),
            outbox: normalizeHexisRows(value.outbox, 512, isHexisOutboxEntry, row => [row.id, row.idempotencyKey]),
            connectorPolicies: normalizedPolicies,
            executions: normalizeHexisRows(value.executions, 512, isHexisExecutionPlan, row => [row.id]),
            metrics,
        };
    }
    snapshot(): HexisAdaptationState { return structuredClone(this.state); }
    diagnostics() {
        const pendingReviews = this.state.learningReviews.filter((r) => r.status === 'pending').length;
        const pendingOutbox = this.state.outbox.filter((x) => x.status === 'pending' || x.status === 'publishing').length;
        const activePolicies = this.state.connectorPolicies.filter((x) => x.status === 'active').length;
        return {
            source: this.state.source,
            counts: {
                beliefs: this.state.beliefs.length,
                audits: this.state.beliefAudit.length,
                temporal: this.state.temporal.length,
                reviews: this.state.learningReviews.length,
                pendingReviews,
                retentionProposals: this.state.retentionProposals.length,
                fidelityReceipts: this.state.fidelityReceipts.length,
                hmxStages: this.state.hmxStages.length,
                pendingOutbox,
                connectorPolicies: activePolicies,
                executions: this.state.executions.length,
            },
            metrics: this.state.metrics,
        };
    }
    registerOrUpdateBelief(input: {
        memoryId: string;
        confidence01: number;
        trust01?: number;
        at?: number;
    }): HexisBeliefState { const id = String(input.memoryId); const existing = this.state.beliefs.find((x) => x.memoryId === id); if (existing)
        return structuredClone(existing); const created: HexisBeliefState = { memoryId: id, confidence01: clamp(input.confidence01), trust01: clamp(input.trust01 ?? 0.5), sourceKeys: [], contradictingSourceKeys: [], updatedAt: Number.isFinite(input.at) ? Number(input.at) : nowMs() }; this.state.beliefs.push(created); this.state.beliefs = this.state.beliefs.slice(-1024); return structuredClone(created); }
    reviseBelief(input: {
        memoryId: string;
        confidence01: number;
        trust01?: number;
        evidence: HexisEvidenceSource;
        stance: HexisEvidenceStance;
        context?: string;
        at?: number;
        protectedBelief?: boolean;
    }): HexisBeliefRevisionAudit { const at = Number.isFinite(input.at) ? Number(input.at) : nowMs(); let stored = this.state.beliefs.find((x) => x.memoryId === String(input.memoryId)); if (!stored) {
        this.registerOrUpdateBelief({ memoryId: input.memoryId, confidence01: input.confidence01, trust01: input.trust01, at });
        stored = this.state.beliefs.find((x) => x.memoryId === String(input.memoryId));
    } if (!stored)
        throw new Error('belief_registration_failed'); const belief = stored; const key = sourceKey(input.evidence); const independent = !belief.sourceKeys.includes(key) && !belief.contradictingSourceKeys.includes(key); const evidenceTrust = clamp(input.evidence.trust01 ?? 0.5); const priorConfidence01 = clamp(belief.confidence01); const priorTrust01 = clamp(belief.trust01); let posteriorConfidence01 = priorConfidence01; let applied = false; let reason = 'applied'; if (!independent) {
        reason = 'duplicate_source';
        this.state.metrics.duplicateEvidence += 1;
    }
    else if (input.protectedBelief && input.stance === 'contradicts')
        reason = 'protected';
    else if (input.stance === 'supports') {
        posteriorConfidence01 = Math.min(0.99, priorConfidence01 + (1 - priorConfidence01) * 0.35 * evidenceTrust);
        applied = true;
    }
    else {
        posteriorConfidence01 = Math.max(0.05, priorConfidence01 * (1 - 0.35 * evidenceTrust));
        applied = true;
    } if (independent && applied) {
        if (input.stance === 'supports')
            belief.sourceKeys = [...new Set([...belief.sourceKeys, key])].slice(-256);
        else
            belief.contradictingSourceKeys = [...new Set([...belief.contradictingSourceKeys, key])].slice(-256);
    } if (applied) {
        belief.confidence01 = posteriorConfidence01;
        belief.trust01 = clamp(Math.max(priorTrust01, evidenceTrust * 0.5));
        belief.updatedAt = at;
    } const base = { id: randomUUID(), memoryId: input.memoryId, stance: input.stance, evidence: structuredClone(input.evidence), priorConfidence01, posteriorConfidence01, priorTrust01, posteriorTrust01: belief.trust01, independent, applied, reason, policy: 'residual_v1' as const, context: input.context, at }; const audit: HexisBeliefRevisionAudit = { ...base, digest: digest(base) }; this.state.beliefAudit.push(audit); this.state.beliefAudit = this.state.beliefAudit.slice(-2048); this.state.metrics.beliefRevisions += 1; return structuredClone(audit); }
    recordTemporalAssertion(input: {
        memoryId: string;
        summary: string;
        confidence01: number;
        validFrom: number;
        source?: string;
        value?: unknown;
    }): HexisTemporalAssertion { const existing = this.state.temporal.find((x) => x.memoryId === input.memoryId && x.validUntil === null); const at = nowMs(); if (existing)
        existing.validUntil = Math.max(existing.validFrom, Number(input.validFrom)); const created: HexisTemporalAssertion = { id: randomUUID(), memoryId: String(input.memoryId), valueHash: digest(input.value ?? input.summary), summary: String(input.summary).slice(0, 2000), confidence01: clamp(input.confidence01), validFrom: Number(input.validFrom), validUntil: null, supersedesId: existing?.id, source: String(input.source ?? 'canonical-memory'), at }; this.state.temporal.push(created); this.state.temporal = this.state.temporal.slice(-4096); return structuredClone(created); }
    temporalAt(memoryId: string, at: number): HexisTemporalAssertion | null { this.state.metrics.temporalQueries += 1; const rows = this.state.temporal.filter((x) => x.memoryId === memoryId && x.validFrom <= at && (x.validUntil === null || at < x.validUntil)).sort((a, b) => b.validFrom - a.validFrom); return rows[0] ? structuredClone(rows[0]) : null; }
    temporalDiff(memoryId: string, fromAt: number, toAt: number) { this.state.metrics.temporalQueries += 1; const from = this.temporalAt(memoryId, fromAt); const to = this.temporalAt(memoryId, toAt); return { memoryId, from, to, changed: (from?.valueHash ?? null) !== (to?.valueHash ?? null) }; }
    createLearningReview(input: {
        periodStart: number;
        periodEnd: number;
        summary: string;
        items: Array<Omit<HexisLearningReviewItem, 'id' | 'status' | 'createdAt'>>;
    }): HexisLearningReview { const createdAt = nowMs(); const review: HexisLearningReview = { id: randomUUID(), periodStart: input.periodStart, periodEnd: input.periodEnd, summary: String(input.summary).slice(0, 2000), status: 'pending', items: input.items.slice(0, 50).map((item) => ({ ...item, id: randomUUID(), status: 'pending', createdAt })), createdAt }; this.state.learningReviews.push(review); this.state.learningReviews = this.state.learningReviews.slice(-96); this.state.metrics.reviewsCreated += 1; return structuredClone(review); }
    decideLearningReview(reviewId: string, itemId: string, decision: HexisReviewDecision, correction?: string): HexisLearningReviewItem | null { const review = this.state.learningReviews.find((x) => x.id === reviewId); const item = review?.items.find((x) => x.id === itemId); if (!item || item.status !== 'pending' || !['approve', 'correct', 'forget'].includes(decision) || (decision === 'correct' && !String(correction ?? '').trim()))
        return null; item.status = decision === 'approve' ? 'approved' : decision === 'correct' ? 'corrected' : 'forgotten'; if (correction)
        item.correction = String(correction).slice(0, 2000); item.decidedAt = nowMs(); if (review && review.items.every((x) => x.status !== 'pending')) {
        review.status = 'completed';
        review.completedAt = item.decidedAt;
    } this.state.metrics.reviewDecisions += 1; return structuredClone(item); }
    setRetentionStatus(proposalId: string, status: 'accepted' | 'rejected'): HexisRetentionProposal | null { const proposal = this.state.retentionProposals.find((x) => x.id === proposalId); if (!proposal)
        return null; proposal.status = status; return structuredClone(proposal); }
    proposeRetention(input: {
        memoryId: string;
        action: 'compress' | 'archive' | 'forget';
        sourceBytes: number;
        projectedBytes: number;
        fidelity01: number;
        regret01: number;
        reason: string;
    }): HexisRetentionProposal { const proposal: HexisRetentionProposal = { id: randomUUID(), memoryId: String(input.memoryId), action: input.action, reason: String(input.reason).slice(0, 500), sourceBytes: Math.max(0, Math.floor(input.sourceBytes)), projectedBytes: Math.max(0, Math.floor(input.projectedBytes)), estimatedFidelity01: clamp(input.fidelity01), estimatedRegret01: clamp(input.regret01), status: 'proposed', createdAt: nowMs() }; this.state.retentionProposals.push(proposal); this.state.retentionProposals = this.state.retentionProposals.slice(-512); this.state.metrics.retentionProposals += 1; return structuredClone(proposal); }
    recordFidelityReceipt(input: {
        operation: HexisFidelityReceipt['operation'];
        sourceCount: number;
        retainedCount: number;
        sourceBytes: number;
        retainedBytes: number;
        fidelity01: number;
        regret01: number;
        at?: number;
    }): HexisFidelityReceipt { const base = { operation: input.operation, sourceCount: Math.max(0, Math.floor(input.sourceCount)), retainedCount: Math.max(0, Math.floor(input.retainedCount)), sourceBytes: Math.max(0, Math.floor(input.sourceBytes)), retainedBytes: Math.max(0, Math.floor(input.retainedBytes)), fidelity01: clamp(input.fidelity01), regret01: clamp(input.regret01), at: Number.isFinite(input.at) ? Number(input.at) : nowMs() }; const receipt: HexisFidelityReceipt = { ...base, id: randomUUID(), digest: digest(base) }; this.state.fidelityReceipts.push(receipt); this.state.fidelityReceipts = this.state.fidelityReceipts.slice(-512); return structuredClone(receipt); }
    stageHmx(input: {
        document: unknown;
        intent: HexisHmxIntent;
        strategy: HexisHmxStrategy;
    }): HexisHmxStage { const document = input.document && typeof input.document === 'object' ? input.document as Record<string, unknown> : {}; const sections = document.sections && typeof document.sections === 'object' && !Array.isArray(document.sections) ? document.sections as Record<string, unknown> : {}; const conflicts: HexisHmxStage['conflicts'] = []; if (document.hmx_version && !String(document.hmx_version).startsWith('1.'))
        conflicts.push({ path: 'hmx_version', kind: 'unsupported-major', detail: `Hexis adapter accepts HMX 1.x, got ${String(document.hmx_version)}` }); if (!Object.keys(sections).length)
        conflicts.push({ path: 'sections', kind: 'schema', detail: 'sections must be a non-empty object' }); const names = Object.keys(sections); const blocked = (input.intent === 'telepathy' || input.intent === 'analysis') ? names.filter((name) => protectedSections.has(name)) : []; if (blocked.length)
        conflicts.push({ path: 'sections', kind: 'protected-by-intent', detail: `protected sections require explicit replacement protocol: ${blocked.join(', ')}` }); const sectionCounts: Record<string, number> = {}; const stagedSections: Record<string, unknown> = {}; for (const [name, records] of Object.entries(sections)) {
        sectionCounts[name] = Array.isArray(records) ? records.length : 1;
        if (Array.isArray(records)) {
            // Keep the source count for review diagnostics, but never expose a partial
            // prefix of an oversized section to a later canonical apply.
            if (records.length > 64) {
                conflicts.push({
                    path: `sections.${name}`,
                    kind: 'size-limit',
                    detail: 'section exceeds the 64-record staging limit; the entire section was omitted',
                });
                continue;
            }
            // HMX collection sections are arrays of records. A malformed member poisons
            // the whole section so a valid-looking prefix cannot be accepted on its own.
            if (records.some((record) => !isHexisPolicyRecord(record))) {
                conflicts.push({
                    path: `sections.${name}`,
                    kind: 'schema',
                    detail: 'each section entry must be an object; the entire section was omitted',
                });
                continue;
            }
            stagedSections[name] = structuredClone(records);
            continue;
        }
        stagedSections[name] = structuredClone(records);
    } const base = { exportId: String(document.export_id ?? randomUUID()), intent: input.intent, strategy: input.strategy, sourceSubjectId: document.source_subject_id ? String(document.source_subject_id) : (isHexisPolicyRecord(document.source) && typeof document.source.instance_id === 'string' ? document.source.instance_id : undefined), sectionCounts, protectedSections: names.filter((name) => protectedSections.has(name)), conflicts, stagedSections }; const stage: HexisHmxStage = { ...base, stagingId: randomUUID(), status: 'staged', createdAt: nowMs(), digest: digest(base) }; this.state.hmxStages.push(stage); this.state.hmxStages = this.state.hmxStages.slice(-32); this.state.metrics.hmxStaged += 1; return structuredClone(stage); }
    decideHmx(stagingId: string, decision: 'accept' | 'reject'): HexisHmxStage | null { const stage = this.state.hmxStages.find((x) => x.stagingId === stagingId); if (!stage || stage.status !== 'staged' || (decision === 'accept' && stage.conflicts.length))
        return stage ? structuredClone(stage) : null; stage.status = decision === 'accept' ? 'accepted' : 'rejected'; if (decision === 'accept')
        this.state.metrics.hmxAccepted += 1; return structuredClone(stage); }
    getHmxStage(stagingId: string) { const stage = this.state.hmxStages.find((x) => x.stagingId === stagingId); return stage ? structuredClone(stage) : null; }
    enqueueOutbox(input: {
        idempotencyKey: string;
        kind: string;
        channel: string;
        payload: unknown;
    }): HexisOutboxEntry | { ok: false; error: 'idempotency-key-required' | 'idempotency-key-conflict'; idempotencyKey: string; existingId?: string } {
        const idempotencyKey = String(input.idempotencyKey ?? '').trim();
        if (!idempotencyKey) return { ok: false, error: 'idempotency-key-required', idempotencyKey };
        const kind = String(input.kind), channel = String(input.channel);
        const requestDigest = digest({ kind, channel, payload: input.payload });
        // Include failed rows too: a timeout/failure may have happened after the remote
        // side effect, so silently creating a new row with the same key can duplicate it.
        const existing = this.state.outbox.find((x) => x.idempotencyKey === idempotencyKey);
        if (existing) {
            const existingDigest = digest({ kind: existing.kind, channel: existing.channel, payload: existing.payload });
            if (existingDigest === requestDigest) return structuredClone(existing);
            this.state.metrics.outboxIdempotencyConflicts += 1;
            return { ok: false, error: 'idempotency-key-conflict', idempotencyKey, existingId: existing.id };
        }
        const at = nowMs(); const entry: HexisOutboxEntry = { id: randomUUID(), idempotencyKey, kind, channel, payload: structuredClone(input.payload), status: 'pending', attempts: 0, createdAt: at, updatedAt: at }; this.state.outbox.push(entry); this.state.outbox = this.state.outbox.slice(-512); this.state.metrics.outboxQueued += 1; return structuredClone(entry);
    }
    claimOutbox(id: string, leaseMs = HEXIS_OUTBOX_DEFAULT_LEASE_MS): HexisOutboxEntry | null {
        if (!Number.isSafeInteger(leaseMs) || leaseMs < HEXIS_OUTBOX_MIN_LEASE_MS || leaseMs > HEXIS_OUTBOX_MAX_LEASE_MS) {
            throw new RangeError(`outbox-lease-duration-invalid:${leaseMs}`);
        }
        const entry = this.state.outbox.find((row) => row.id === id);
        if (!entry || entry.status === 'published' || entry.status === 'failed') return null;
        const at = nowMs();
        if (entry.status === 'publishing') {
            const activeLease = entry.leaseExpiresAt !== undefined && entry.leaseExpiresAt > at;
            // Old snapshots predate lease tokens. Give a legacy claim its full
            // grace period before allowing another worker to take ownership.
            const activeLegacyClaim = entry.leaseExpiresAt === undefined &&
                entry.updatedAt > at - HEXIS_OUTBOX_LEGACY_LEASE_GRACE_MS;
            if (activeLease || activeLegacyClaim) return null;
        }
        if (entry.attempts >= 3) {
            entry.status = 'failed';
            delete entry.leaseToken;
            delete entry.leaseExpiresAt;
            entry.updatedAt = at;
            return null;
        }
        entry.status = 'publishing';
        entry.attempts += 1;
        entry.updatedAt = at;
        entry.leaseToken = randomUUID();
        entry.leaseExpiresAt = at + leaseMs;
        return structuredClone(entry);
    }
    ackOutbox(id: string, leaseToken: string, published: boolean, error?: string): HexisOutboxEntry | null {
        const entry = this.state.outbox.find((row) => row.id === id);
        const at = nowMs();
        if (!entry || entry.status !== 'publishing' || !entry.leaseToken ||
            !entry.leaseExpiresAt || entry.leaseExpiresAt <= at ||
            typeof leaseToken !== 'string' || entry.leaseToken !== leaseToken) return null;
        delete entry.leaseToken;
        delete entry.leaseExpiresAt;
        entry.status = published ? 'published' : (entry.attempts >= 3 ? 'failed' : 'pending');
        entry.updatedAt = at;
        if (published) {
            entry.publishedAt = at;
            delete entry.lastError;
            this.state.metrics.outboxPublished += 1;
        }
        else if (error) entry.lastError = String(error).slice(0, 500);
        return structuredClone(entry);
    }
    reclaimOutbox(maxAgeMs = 60000): number {
        const at = nowMs();
        const boundedAge = Number.isSafeInteger(maxAgeMs)
            ? Math.max(1_000, Math.min(86_400_000, maxAgeMs))
            : 60_000;
        const cutoff = at - boundedAge;
        let count = 0;
        for (const entry of this.state.outbox) {
            if (entry.status !== 'publishing') continue;
            const expiredLease = entry.leaseExpiresAt !== undefined
                ? entry.leaseExpiresAt <= at
                : entry.updatedAt < cutoff;
            if (!expiredLease) continue;
            entry.status = entry.attempts >= 3 ? 'failed' : 'pending';
            delete entry.leaseToken;
            delete entry.leaseExpiresAt;
            entry.updatedAt = at;
            count += 1;
        }
        return count;
    }
    grantConnectorPolicy(input: {
        connectorId: string;
        actionKind: string;
        contexts?: string[];
        allowAutonomous?: boolean;
        requiresApproval?: boolean;
        allowedTargets?: string[];
        deniedTargets?: string[];
        maxPerWindow?: number;
        windowMs?: number;
        expiresAt?: number;
    }): HexisConnectorPolicy {
        if (typeof input.connectorId !== 'string' || typeof input.actionKind !== 'string') {
            throw new TypeError('connector policy identity must be strings');
        }
        if (!isHexisPolicyText(input.connectorId, 128) || !isHexisPolicyText(input.actionKind, 128)) {
            throw new TypeError('connector policy identity must be non-empty and bounded');
        }
        if (input.allowAutonomous !== undefined && typeof input.allowAutonomous !== 'boolean') {
            throw new TypeError('allowAutonomous must be a boolean');
        }
        if (input.requiresApproval !== undefined && typeof input.requiresApproval !== 'boolean') {
            throw new TypeError('requiresApproval must be a boolean');
        }
        const contexts = normalizeHexisPolicyStringList(input.contexts ?? ['chat'], 32, 128);
        const allowedTargets = normalizeHexisPolicyStringList(input.allowedTargets ?? [], HEXIS_POLICY_MAX_TARGETS, 512);
        const deniedTargets = normalizeHexisPolicyStringList(input.deniedTargets ?? [], HEXIS_POLICY_MAX_TARGETS, 512);
        if (!contexts || contexts.length === 0) throw new TypeError('contexts must be a bounded non-empty string list');
        if (!allowedTargets || !deniedTargets) throw new TypeError('connector targets must be bounded string lists');
        if (input.maxPerWindow !== undefined &&
            (!Number.isSafeInteger(input.maxPerWindow) || input.maxPerWindow < 1 || input.maxPerWindow > HEXIS_POLICY_MAX_RATE)) {
            throw new TypeError('maxPerWindow must be a positive safe integer');
        }
        const windowMs = input.windowMs ?? 86400000;
        if (!Number.isSafeInteger(windowMs) || windowMs < 1000 || windowMs > HEXIS_POLICY_MAX_WINDOW_MS) {
            throw new TypeError('windowMs must be a safe integer between 1000 and one year');
        }
        if (input.expiresAt !== undefined &&
            (!Number.isSafeInteger(input.expiresAt) || input.expiresAt < 0)) {
            throw new TypeError('expiresAt must be a non-negative safe integer');
        }
        const at = nowMs();
        const policy: HexisConnectorPolicy = {
            id: randomUUID(),
            connectorId: input.connectorId.trim().normalize('NFKC').toLowerCase(),
            actionKind: input.actionKind.trim().normalize('NFKC').toLowerCase(),
            contexts,
            allowAutonomous: input.allowAutonomous ?? false,
            requiresApproval: input.requiresApproval ?? true,
            allowedTargets,
            deniedTargets,
            ...(input.maxPerWindow === undefined ? {} : { maxPerWindow: input.maxPerWindow }),
            windowMs,
            ...(input.expiresAt === undefined ? {} : { expiresAt: input.expiresAt }),
            windowStartedAt: at,
            windowCount: 0,
            status: 'active',
            grantedAt: at,
        };
        this.state.connectorPolicies.push(policy);
        this.state.connectorPolicies = this.state.connectorPolicies.slice(-256);
        return structuredClone(policy);
    }
    revokeConnectorPolicy(id: string): boolean { const policy = this.state.connectorPolicies.find((x) => x.id === id); if (!policy)
        return false; policy.status = 'revoked'; return true; }
    evaluateConnectorAction(input: {
        connectorId: string;
        actionKind: string;
        context: string;
        target?: string;
        confirmed?: boolean;
        autonomous?: boolean;
    }): {
        allowed: boolean;
        reason: string;
        policyId?: string;
    } { const now = nowMs(); const policy = this.state.connectorPolicies.find((p) => p.status === 'active' && p.connectorId === String(input.connectorId).toLowerCase() && p.actionKind === String(input.actionKind).toLowerCase() && p.contexts.includes(input.context) && (p.expiresAt === undefined || p.expiresAt > now)); if (!policy) {
        this.state.metrics.policyDenials += 1;
        return { allowed: false, reason: 'no-active-policy' };
    } const target = String(input.target ?? ''); if (policy.deniedTargets.includes(target)) {
        this.state.metrics.policyDenials += 1;
        return { allowed: false, reason: 'target-denied', policyId: policy.id };
    } if (policy.allowedTargets.length && !policy.allowedTargets.includes(target)) {
        this.state.metrics.policyDenials += 1;
        return { allowed: false, reason: 'target-not-allowlisted', policyId: policy.id };
    } if (input.autonomous && !policy.allowAutonomous) {
        this.state.metrics.policyDenials += 1;
        return { allowed: false, reason: 'autonomous-not-allowed', policyId: policy.id };
    } if (policy.requiresApproval && input.confirmed !== true) {
        this.state.metrics.policyDenials += 1;
        return { allowed: false, reason: 'per-action-approval-required', policyId: policy.id };
    } if (policy.maxPerWindow !== undefined) {
        if (now - policy.windowStartedAt >= policy.windowMs) {
            policy.windowStartedAt = now;
            policy.windowCount = 0;
        }
        if (policy.windowCount >= policy.maxPerWindow) {
            this.state.metrics.policyDenials += 1;
            return { allowed: false, reason: 'policy-rate-limit', policyId: policy.id };
        }
    } if (policy.maxPerWindow !== undefined)
        policy.windowCount += 1; this.state.metrics.policyAllows += 1; return { allowed: true, reason: 'allowed', policyId: policy.id }; }
    planExecution(input: {
        actionKind: string;
        requestedPlacement?: HexisExecutionPlacement;
        risk01?: number;
        rationale?: string;
        requiresApproval?: boolean;
    }): HexisExecutionPlan { const risk01 = clamp(input.risk01 ?? 0); const requested = input.requestedPlacement ?? 'local'; const resolved = risk01 >= 0.8 ? 'sandbox' : requested; const plan: HexisExecutionPlan = { id: randomUUID(), actionKind: String(input.actionKind), requestedPlacement: requested, resolvedPlacement: resolved, risk01, requiresApproval: input.requiresApproval ?? risk01 >= 0.6, rationale: String(input.rationale ?? 'explicit execution placement from Hexis adaptation'), at: nowMs() }; this.state.executions.push(plan); this.state.executions = this.state.executions.slice(-512); this.state.metrics.executionPlans += 1; return structuredClone(plan); }
}
