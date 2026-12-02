import type { OrganismEvent } from './EventSourcing.ts';
import { EventLog, makeEvent } from './EventSourcing.ts';
import { createHash } from 'node:crypto';
import { MemoryOS2, type MemoryEvidenceSource, type MemoryItem2, type MemoryOSState2, type MemoryTemporalQueryOptions, type SemanticIndexMaintenanceResult } from '../developmental/MemoryOS2.ts';
import { MultiTimescaleMemory, type MemoryRecord } from './MultiTimescaleMemory.ts';
import { MemorySubstrateCoordinator } from '../developmental/MemorySubstrateCoordinator.ts';
import { UnifiedMemorySystem, type MemoryDevelopmentState } from '../developmental/UnifiedMemorySystem.ts';
import { P62MemoryFabric, type P62Frame } from './P62MemoryFabric.ts';
import { SemanticMemoryGraph } from './SemanticMemoryGraph.ts';
import { MemoryPolicyOutcomeLedger, defaultMemoryPolicyOutcomeLedger, type MemoryPolicyDelayedOutcome } from '../system/MemoryPolicyOutcomeLedger.ts';
import { MemoryTaskConditionedUtilityLedger, type MemoryTaskConditionedUtilityProbeInput, type MemoryTaskConditionedUtilityResolutionInput, type MemoryTaskConditionedUtilityLookupInput } from '../system/MemoryTaskConditionedUtilityLedger.ts';

export type MemoryLifecycleEncodeInput = Omit<MemoryItem2,'id'|'createdAt'|'lastAccessAt'|'retrievalCount'|'revisionHistory'|'dormant'|'semanticVector'|'temperature01'> & { id?: string };
type EncodeInput = MemoryLifecycleEncodeInput;

export type MemoryLifecycleAction = 'encode'|'link'|'revise-status'|'revise-content'|'update-signals'|'update-context'|'attach-evidence'|'forget';
export type MemoryLifecycleCommand =
  | { action:'encode'; input:EncodeInput; commandId?:string; tick?:number; emitEvent?:boolean; syncCompatibility?:boolean; forceDistinct?:boolean }
  | { action:'link'; id:string; patch:Parameters<MemoryOS2['addLinks']>[1]; reason?:string; commandId?:string; tick?:number }
  | { action:'revise-status'; id:string; to:MemoryItem2['epistemicStatus']; reason:string; commandId?:string; tick?:number }
  | { action:'revise-content'; id:string; newContent:string; options?:Parameters<MemoryOS2['reviseContent']>[2]; commandId?:string; tick?:number }
  | { action:'update-signals'; id:string; patch:Parameters<MemoryOS2['updateSignals']>[1]; reason?:string; commandId?:string; tick?:number }
  | { action:'update-context'; id:string; patch:Record<string,string|undefined>; commandId?:string; tick?:number }
  | { action:'attach-evidence'; id:string; source:MemoryEvidenceSource; reason?:string; commandId?:string; tick?:number }
  | { action:'forget'; id:string; reason?:string; commandId?:string; tick?:number };

interface MemoryLifecycleReceipt {
  commandId:string;
  fingerprint:string;
  action:MemoryLifecycleAction;
  at:number;
  outcome:'applied'|'noop';
  resultKind:'memory'|'context'|'boolean'|'void'|'null';
  memoryId?:string;
  booleanValue?:boolean;
}

export class MemoryLifecycleCommandConflictError extends Error {
  constructor(commandId:string){super(`Memory lifecycle command ID was replayed with a different payload: ${commandId}`);this.name='MemoryLifecycleCommandConflictError';}
}

/** A receipt aged out of the hot journal. Refuse ambiguous retries instead of silently repeating a mutation. */
export class MemoryLifecycleCommandRecoveryRequiredError extends Error {
  constructor(commandId:string){super(`Memory lifecycle command ${commandId} may have been committed before its hot receipt expired; reconcile before retrying.`);this.name='MemoryLifecycleCommandRecoveryRequiredError';}
}

function stableCommandJson(value:any):string {
  if(Array.isArray(value))return `[${value.map(stableCommandJson).join(',')}]`;
  if(value&&typeof value==='object')return `{${Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>`${JSON.stringify(k)}:${stableCommandJson(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}

export interface MemoryFabricConfig {
  maxHotItems?: number;
  maxRecentEvents?: number;
  compatibilityRefreshEvery?: number;
}

export interface MemoryFabricSnapshot {
  version: 2;
  /** Bloom tombstones preserve fail-closed knowledge of command IDs evicted from the 512-entry hot ledger. */
  retiredMutationReceiptBloom?: string;
  retiredMutationReceiptCount?: number;
  retiredMutationReceiptBloomCorrupt?: boolean;
  stats: {
    encodes: number;
    newItems: number;
    reconsolidations: number;
    retrievals: number;
    retrievalHits: number;
    maintenanceRuns: number;
    compatibilityProjections: number;
  };
  hotIds: string[];
  residency?: { counts:{hot:number;warm:number;cold:number}; targetItems:number; materializedVectors:number };
  policyOutcomeLedger?: ReturnType<MemoryPolicyOutcomeLedger['snapshot']>;
  /** Paired task-conditioned utility evidence; audit-only and never a retrieval/retention command. */
  taskConditionedUtility?: ReturnType<MemoryTaskConditionedUtilityLedger['snapshot']>;
  /** Persisted command receipts prevent the same external mutation from replaying after restore. */
  mutationReceipts?: MemoryLifecycleReceipt[];
}

export interface MemoryFabricRestore {
  retiredMutationReceiptBloom?: string;
  retiredMutationReceiptCount?: number;
  retiredMutationReceiptBloomCorrupt?: boolean;
  stats?: Partial<MemoryFabricSnapshot['stats']>;
  hotIds?: string[];
  policyOutcomeLedger?: ReturnType<MemoryPolicyOutcomeLedger['snapshot']>;
  /** Paired task-conditioned utility evidence; audit-only and never a retrieval/retention command. */
  taskConditionedUtility?: ReturnType<MemoryTaskConditionedUtilityLedger['snapshot']>;
  /** Persisted command receipts prevent the same external mutation from replaying after restore. */
  mutationReceipts?: MemoryLifecycleReceipt[];
}

const clampInt=(x:number,min:number,max:number)=>Math.max(min,Math.min(max,Math.floor(Number.isFinite(x)?x:min)));
const RETIRED_RECEIPT_BLOOM_BYTES=128*1024;
const RETIRED_RECEIPT_BLOOM_BITS=RETIRED_RECEIPT_BLOOM_BYTES*8;
const RETIRED_RECEIPT_BLOOM_HASHES=7;
const BASE64_ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function encodeBase64Bytes(bytes:Uint8Array):string {
  let out='';
  for(let i=0;i<bytes.length;i+=3){
    const a=bytes[i]??0,b=bytes[i+1]??0,c=bytes[i+2]??0;
    out+=BASE64_ALPHABET[a>>2]+BASE64_ALPHABET[((a&3)<<4)|(b>>4)]+(i+1<bytes.length?BASE64_ALPHABET[((b&15)<<2)|(c>>6)]:'=')+(i+2<bytes.length?BASE64_ALPHABET[c&63]:'=');
  }
  return out;
}
function decodeBase64Bytes(value:string):Uint8Array {
  if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{2}==)?$/.test(value))throw new Error('invalid-base64');
  const padding=value.endsWith('==')?2:value.endsWith('=')?1:0;
  const out=new Uint8Array(Math.max(0,(value.length/4)*3-padding));
  let offset=0;
  for(let i=0;i<value.length;i+=4){
    const a=BASE64_ALPHABET.indexOf(value[i]??'A'),b=BASE64_ALPHABET.indexOf(value[i+1]??'A'),c=value[i+2]==='='?0:BASE64_ALPHABET.indexOf(value[i+2]??'A'),d=value[i+3]==='='?0:BASE64_ALPHABET.indexOf(value[i+3]??'A');
    const n=(a<<18)|(b<<12)|(c<<6)|d;
    if(offset<out.length)out[offset++]=(n>>16)&255;
    if(offset<out.length)out[offset++]=(n>>8)&255;
    if(offset<out.length)out[offset++]=n&255;
  }
  if(encodeBase64Bytes(out)!==value)throw new Error('non-canonical-base64');
  return out;
}

/**
 * Unified memory coordinator. MemoryOS2 remains the single durable authority.
 * Other memory stores are compatibility/read models and are never promoted to
 * a second source of truth by this class.
 */
export class MemoryFabric {
  private readonly config:Required<MemoryFabricConfig>;
  private readonly hotIds:string[]=[];
  private readonly statsData={encodes:0,newItems:0,reconsolidations:0,retrievals:0,retrievalHits:0,maintenanceRuns:0,compatibilityProjections:0};
  private readonly memoryOS:MemoryOS2;
  private readonly events:EventLog;
  private readonly multiTimescale:MultiTimescaleMemory;
  private readonly substrate:MemorySubstrateCoordinator;
  private readonly unifiedMemory:UnifiedMemorySystem;
  private readonly p62:P62MemoryFabric;
  private readonly semanticMemory:SemanticMemoryGraph;
  private lastMaintenanceTick=-1;
  private readonly policyOutcomeLedger=defaultMemoryPolicyOutcomeLedger();
  private readonly taskConditionedUtilityLedger=new MemoryTaskConditionedUtilityLedger();
  private readonly mutationReceipts=new Map<string,MemoryLifecycleReceipt>();
  private retiredMutationReceiptBloom=new Uint8Array(RETIRED_RECEIPT_BLOOM_BYTES);
  private retiredMutationReceiptCount=0;
  private retiredMutationReceiptBloomCorrupt=false;
  private cognitionSemanticInFlight:Promise<Awaited<ReturnType<MemoryOS2['previewRetrieveWithEmbeddings']>>>|null=null;
  private semanticMaintenanceInFlight:Promise<SemanticIndexMaintenanceResult>|null=null;
  private lastSemanticMaintenanceStartedAt=0;
  private lastCognitiveMemoryQueryAt=0;
  private lastPolicyDecisionId:string|undefined;
  private lastRetrievalOutcome:{
    evidenceMode:'none'|'retrieval-audit'|'semantic-cognitive-retrieval';
    costSource:'uninitialized'|'isolated-lexical-preview'|'semantic-runtime-estimate'|'live-lexical-runtime';
    computeCost01:number;
    selectedCount:number;
    at:number;
  }={evidenceMode:'none',costSource:'uninitialized',computeCost01:0,selectedCount:0,at:0};
  private readonly maxMutationReceipts=512;

  constructor(
    memoryOS:MemoryOS2,
    events:EventLog,
    multiTimescale:MultiTimescaleMemory,
    substrate:MemorySubstrateCoordinator,
    unifiedMemory:UnifiedMemorySystem,
    p62:P62MemoryFabric,
    semanticMemory:SemanticMemoryGraph,
    config:MemoryFabricConfig={}
  ) {
    this.memoryOS=memoryOS;
    this.events=events;
    this.multiTimescale=multiTimescale;
    this.substrate=substrate;
    this.unifiedMemory=unifiedMemory;
    this.p62=p62;
    this.semanticMemory=semanticMemory;
    this.config={
      maxHotItems:clampInt(config.maxHotItems??32,8,96),
      maxRecentEvents:clampInt(config.maxRecentEvents??96,32,320),
      compatibilityRefreshEvery:clampInt(config.compatibilityRefreshEvery??8,1,64),
    };
  }

  /**
   * The single mutation boundary for canonical memory. Callers that may replay
   * after retries/restart supply commandId; the bounded receipt ledger then
   * makes the side effect and lifecycle event idempotent across snapshot/restore.
   * MemoryOS2 remains the only writable store; projections are updated explicitly.
   */
  applyLifecycleCommand(command:MemoryLifecycleCommand):MemoryItem2|Record<string,string>|boolean|void|null {
    const action=command.action;
    const commandId=String(command.commandId??'').trim().slice(0,128);
    const semanticPayload:any={...command};
    delete semanticPayload.commandId; delete semanticPayload.tick;
    delete semanticPayload.emitEvent; delete semanticPayload.syncCompatibility;
    const fingerprint=createHash('sha256').update(stableCommandJson(semanticPayload)).digest('hex');
    if(commandId){
      const prior=this.mutationReceipts.get(commandId);
      if(prior){
        if(prior.fingerprint!==fingerprint||prior.action!==action)throw new MemoryLifecycleCommandConflictError(commandId);
        return this.replayMutationReceipt(prior);
      }
      // A Bloom tombstone cannot recover the result, but it can prove (or conservatively
      // suspect) that this key was used after its exact receipt left the hot journal.
      // Fail closed; never silently execute a possibly committed mutation again.
      if(this.retiredMutationReceiptBloomCorrupt||this.mightHaveRetiredMutationReceipt(commandId))
        throw new MemoryLifecycleCommandRecoveryRequiredError(commandId);
    }

    let result:MemoryItem2|Record<string,string>|boolean|void|null=null;
    let outcome:'applied'|'noop'='noop';
    let memoryId:string|undefined;
    let booleanValue:boolean|undefined;
    let eventPayload:Record<string,unknown>|undefined;
    const tick=Number.isFinite(command.tick)?Math.floor(Number(command.tick)):0;

    switch(action){
      case 'encode': {
        this.statsData.encodes++;
        const before=this.memoryOS.size();
        const item=this.memoryOS.encode(command.input,{clone:false,forceDistinct:command.forceDistinct});
        const evicted=this.reconcileMemoryRemovalReceipts();
        const created=this.memoryOS.size()>before||evicted.length>0;
        if(created)this.statsData.newItems++; else this.statsData.reconsolidations++;
        this.touchHot(item.id);
        result=item; memoryId=item.id; outcome='applied';
        eventPayload={memoryId:item.id,kind:item.kind,source:item.source,created,action:created?'encode':'reconsolidate',commandId:commandId||undefined};
        if(command.syncCompatibility)this.projectCompatibility(32);
        if(command.emitEvent===false)eventPayload=undefined;
        break;
      }
      case 'link': {
        const before=this.findCanonical(command.id);
        if(!before){result=null;break;}
        const item=this.memoryOS.addLinks(command.id,command.patch,command.reason??'relationship-import');
        if(!item){result=null;break;}
        const fields=(['semanticLinks','temporalLinks','causalLinks','contradictionLinks'] as const)
          .filter(key=>JSON.stringify(before[key]??[])!==JSON.stringify(item[key]??[]));
        result=item;memoryId=item.id;outcome=fields.length?'applied':'noop';
        if(fields.length){
          this.touchHot(item.id);
          eventPayload={action,memoryId:item.id,fields,reason:String(command.reason??'relationship-import').slice(0,240),commandId:commandId||undefined};
        }
        break;
      }
      case 'revise-status': {
        const before=this.findCanonical(command.id);
        if(before&&before.epistemicStatus!==command.to){
          this.memoryOS.revise(command.id,command.to,command.reason);
          result=undefined; memoryId=before.id; outcome='applied';
          eventPayload={action, memoryId, from:before.epistemicStatus,to:command.to,reason:String(command.reason).slice(0,240),commandId:commandId||undefined};
        }else{result=undefined;memoryId=before?.id;}
        break;
      }
      case 'revise-content': {
        const before=this.findCanonical(command.id);
        const item=this.memoryOS.reviseContent(command.id,command.newContent,command.options??{});
        result=item; memoryId=item?.id;
        outcome=item&&before&&(item.id!==before.id||item.content!==before.content)?'applied':'noop';
        if(item){this.touchHot(item.id);if(outcome==='applied')eventPayload={action,sourceMemoryId:command.id,memoryId:item.id,revisionGroupId:item.revisionGroupId,revisionSequence:item.revisionSequence,reason:String(command.options?.reason??'content-revision').slice(0,240),commandId:commandId||undefined};}
        break;
      }
      case 'update-signals': {
        const before=this.findCanonical(command.id);
        const changed=Boolean(before&&Object.entries(command.patch).some(([key,value])=>(before as any)[key]!==value));
        if(!before){result=null;break;}
        if(!changed){result=before;memoryId=before.id;break;}
        const item=this.memoryOS.updateSignals(command.id,command.patch,command.reason??'reconsolidation');
        result=item; memoryId=item?.id;
        outcome=item?'applied':'noop';
        if(item)eventPayload={action,memoryId:item.id,fields:Object.keys(command.patch),reason:String(command.reason??'reconsolidation').slice(0,240),commandId:commandId||undefined};
        break;
      }
      case 'update-context': {
        const before=this.findCanonical(command.id);
        if(!before){result=null;break;}
        const changedEntries=Object.entries(command.patch).filter(([key,value])=>value!==undefined&&value!==''&&before.context?.[key]!==String(value));
        if(!changedEntries.length){result=structuredClone(before.context??{});memoryId=before.id;break;}
        const context=this.memoryOS.updateContext(command.id,Object.fromEntries(changedEntries));
        result=context; memoryId=before.id;
        outcome=context?'applied':'noop';
        if(context)eventPayload={action,memoryId:before.id,fields:changedEntries.map(([key])=>key),commandId:commandId||undefined};
        break;
      }
      case 'attach-evidence': {
        const before=this.findCanonical(command.id);
        if(!before){result=null;break;}
        const item=this.memoryOS.attachEvidenceSource(command.id,command.source,command.reason??'evidence-lineage');
        result=item;memoryId=item?.id;
        const changed=Boolean(before&&item&&(JSON.stringify(before.evidenceSources??[])!==JSON.stringify(item.evidenceSources??[])||JSON.stringify(before.evidenceLineageKeys??[])!==JSON.stringify(item.evidenceLineageKeys??[])));
        outcome=changed?'applied':'noop';
        if(changed&&item){this.touchHot(item.id);eventPayload={action,memoryId:item.id,fields:['evidenceSources','evidenceLineageKeys'],reason:String(command.reason??'evidence-lineage').slice(0,240),commandId:commandId||undefined};}
        break;
      }
      case 'forget': {
        const forgotten=this.memoryOS.forgetById(command.id,command.reason??'memory-knockout');
        // A protected canonical row must remain visible in its derived recall surfaces.
        // Purge derived state only after canonical deletion or when it was already absent.
        const canonicalRemains=this.findCanonical(command.id)!==null;
        let projectionRemoved=false;
        let recallFramesRemoved=0;
        if(forgotten||!canonicalRemains){
          // P62 stores canonical graph rows under `semantic:<nodeId>` aliases.
          // Capture those aliases before removing the graph projection so explicit
          // forget also purges every derived recall frame, not only the source ID.
          const cleanup=this.purgeDerivedProjectionsForCanonicalId(command.id);
          projectionRemoved=cleanup.projectionRemoved;
          recallFramesRemoved=cleanup.recallFramesRemoved;
        }
        const applied=Boolean(forgotten||(!canonicalRemains&&(projectionRemoved||recallFramesRemoved>0)));
        result=applied;booleanValue=applied;memoryId=command.id;outcome=applied?'applied':'noop';
        if(applied)this.hotIds.splice(0,this.hotIds.length,...this.hotIds.filter(id=>id!==command.id));
        if(applied)eventPayload={action,memoryId:command.id,reason:String(command.reason??'memory-knockout').slice(0,240),commandId:commandId||undefined};
        break;
      }
    }

    if(outcome==='applied'&&action==='encode'&&memoryId){
      this.syncSemanticGraphProjection(memoryId);
    }
    if(outcome==='applied'&&action!=='encode'&&action!=='forget'){
      if(action==='revise-content'){
        const sourceId=(command as Extract<MemoryLifecycleCommand,{action:'revise-content'}>).id;
        this.syncCompatibilityProjection(sourceId);
        this.syncSemanticGraphProjection(sourceId);
      }
      if(memoryId){
        this.syncCompatibilityProjection(memoryId);
        this.syncSemanticGraphProjection(memoryId);
      }
    }

    if(eventPayload){
      if(action==='encode')this.events.append(makeEvent('memory-created',tick,eventPayload));
      else this.events.append(makeEvent('memory-lifecycle',tick,eventPayload));
    }
    if(commandId){
      const receipt:MemoryLifecycleReceipt={commandId,fingerprint,action,at:Date.now(),outcome,
        resultKind:action==='update-context'&&result&&typeof result==='object'?'context':result&&typeof result==='object'?'memory':typeof result==='boolean'?'boolean':result===null?'null':'void',
        ...(memoryId?{memoryId}:{}),...(booleanValue!==undefined?{booleanValue}:{})};
      this.mutationReceipts.set(commandId,receipt);
      while(this.mutationReceipts.size>this.maxMutationReceipts){
        const oldest=this.mutationReceipts.keys().next().value as string|undefined;
        if(oldest===undefined)break;
        this.retireMutationReceipt(oldest);
        this.mutationReceipts.delete(oldest);
      }
    }
    return result;
  }

  /** Keep the bounded secondary read model aligned with the current canonical revision. */
  private syncCompatibilityProjection(id:string):boolean {
    const requestedKey=String(id??'').trim().slice(0,160);
    if(!requestedKey)return false;
    const item=this.memoryOS.snapshotCurrentRevisionItem(requestedKey);
    if(!item){
      this.multiTimescale.removeCanonicalProjection(requestedKey);
      return false;
    }
    const key=item.id;
    // A retained historical ID may still have an old compatibility row. Remove
    // that stale copy before publishing the active revision under its own ID.
    if(key!==requestedKey)this.multiTimescale.removeCanonicalProjection(requestedKey);
    const projected=this.substrate.projectCompatibilityRecords(this.memoryOS.compatibilityProjectionSnapshotForId(key),1)[0];
    if(!projected){this.multiTimescale.removeCanonicalProjection(key);return false;}
    this.multiTimescale.add(projected,false);
    return true;
  }

  /** Reconcile bounded receipts emitted by the sole canonical MemoryOS2 owner. */
  private reconcileMemoryRemovalReceipts():string[] {
    const receipts=this.memoryOS.drainRemovalReceipts();
    const removed:string[]=[];
    for(const receipt of receipts){
      this.purgeDerivedProjectionsForCanonicalId(receipt.id);
      removed.push(receipt.id);
    }
    return removed;
  }

  /**
   * Purge every derived read-side copy after a canonical MemoryOS2 deletion.
   * Capture semantic aliases before removing graph nodes because P62 frames use
   * those aliases rather than the original canonical item ID.
   */
  private purgeDerivedProjectionsForCanonicalId(id:string):{projectionRemoved:boolean;recallFramesRemoved:number} {
    const key=String(id??'').trim().slice(0,160);
    if(!key)return {projectionRemoved:false,recallFramesRemoved:0};
    const graphAliasIds=this.semanticMemory.snapshot().nodes
      .filter(node=>node.canonicalProjection?.owner==='memoryOS2'&&node.canonicalProjection.itemId===key)
      .map(node=>`semantic:${node.id}`);
    const compatibilityRemoved=this.multiTimescale.removeCanonicalProjection(key);
    const graphRemoved=this.semanticMemory.removeCanonicalProjection(key);
    let recallFramesRemoved=this.p62.forgetMemory(key);
    for(const aliasId of graphAliasIds)recallFramesRemoved+=this.p62.forgetMemory(aliasId);
    this.hotIds.splice(0,this.hotIds.length,...this.hotIds.filter(candidate=>candidate!==key));
    return {projectionRemoved:compatibilityRemoved||graphRemoved,recallFramesRemoved};
  }

  private activeSemanticProjectionItems() {
    const now=Date.now();
    return this.memoryOS.activeSemanticSnapshot(1_000,now);
  }

  /** Rebuild the graph read-model exclusively from active canonical rows. */
  reconcileSemanticGraph():number {
    const rows=this.activeSemanticProjectionItems();
    this.semanticMemory.reconcileCanonicalProjection(rows);
    return this.semanticMemory.snapshot().nodes.filter(node=>node.canonicalProjection?.owner==='memoryOS2').length;
  }

  /** Incrementally sync one canonical row and any rows that link to it. */
  private syncSemanticGraphProjection(id:string):boolean {
    const requestedKey=String(id??'').trim().slice(0,160);
    if(!requestedKey)return false;
    const resolved=this.memoryOS.snapshotCurrentRevisionItem(requestedKey);
    if(!resolved){this.semanticMemory.removeCanonicalProjection(requestedKey);return false;}
    const key=resolved.id;
    const rows=this.activeSemanticProjectionItems();
    const availableIds=new Set(rows.map(row=>row.id));
    this.semanticMemory.retainCanonicalProjection(availableIds);
    const item=rows.find(row=>row.id===key);
    if(!item){this.semanticMemory.removeCanonicalProjection(key);return false;}
    this.semanticMemory.syncCanonicalProjection(item,availableIds);
    for(const candidate of rows){
      if(candidate.id===key)continue;
      const linked=[...(candidate.semanticLinks??[]),...(candidate.temporalLinks??[]),...(candidate.causalLinks??[]),...(candidate.contradictionLinks??[])];
      if(linked.includes(key))this.semanticMemory.syncCanonicalProjection(candidate,availableIds);
    }
    return true;
  }

  /** Read-only canonical lookup for idempotent adapters; never mutates retrieval or policy state. */
  getCanonicalMemory(id:string):MemoryItem2|null {
    return this.findCanonical(id);
  }

  addLinks(id:string,patch:Parameters<MemoryOS2['addLinks']>[1],context:{tick?:number;commandId?:string;reason?:string}={}):MemoryItem2|null {
    return this.applyLifecycleCommand({action:'link',id,patch,...context}) as MemoryItem2|null;
  }

  /** Bitemporal lookup through the canonical MemoryOS2 owner. */
  temporalBitemporalAt(id:string,validAt:number,knowledgeAtAt:number):MemoryItem2|null {
    return this.memoryOS.temporalBitemporalAt(id,validAt,knowledgeAtAt);
  }

  /** Complete bounded valid-time / transaction-time history for one revision chain. */
  temporalBitemporalHistory(id:string):MemoryItem2[] {
    return this.memoryOS.temporalBitemporalHistory(id);
  }

  temporalBitemporalDiff(id:string,validAt:number,fromKnowledgeAt:number,toKnowledgeAt:number) {
    return this.memoryOS.temporalBitemporalDiff(id,validAt,fromKnowledgeAt,toKnowledgeAt);
  }

  private findCanonical(id:string):MemoryItem2|null {
    return this.memoryOS.snapshotCurrentRevisionItem(String(id));
  }

  private replayMutationReceipt(receipt:MemoryLifecycleReceipt):MemoryItem2|Record<string,string>|boolean|void|null {
    if(receipt.resultKind==='boolean')return Boolean(receipt.booleanValue);
    // A replay must return the exact result revision originally produced by the command.
    // Resolving through the current revision tip changes identity after a later correction.
    if(receipt.resultKind==='memory')return receipt.memoryId?this.memoryOS.snapshotItem(receipt.memoryId):null;
    if(receipt.resultKind==='context'){const current=receipt.memoryId?this.findCanonical(receipt.memoryId):null;return structuredClone(current?.context??{});}
    if(receipt.resultKind==='null')return null;
    return undefined;
  }

  encode(input:EncodeInput, context:{tick?:number;emitEvent?:boolean;syncCompatibility?:boolean;commandId?:string;forceDistinct?:boolean}={}) {
    return this.applyLifecycleCommand({action:'encode',input,...context}) as MemoryItem2;
  }

  /** Non-mutating search for inspectors and diagnostics; it must not train policy or heat live memories. */
  previewRetrieve(query:string,limit=8,goalRelevance=0,identityRelevance=0,context:{temporalMode?:MemoryTemporalQueryOptions['temporalMode'];asOfAt?:number;knowledgeAtAt?:number}={}) {
    return this.memoryOS.previewRetrieve(query,Math.max(1,Math.min(32,Math.floor(Number.isFinite(limit)?limit:8))),goalRelevance,identityRelevance,{temporalMode:context.temporalMode,asOfAt:context.asOfAt,knowledgeAtAt:context.knowledgeAtAt});
  }

  /** Read-only semantic inspector path; serialize it with cognitive retrieval and background indexing. */
  async previewRetrieveWithEmbeddings(query:string,limit=8,goalRelevance=0,identityRelevance=0,context:{temporalMode?:MemoryTemporalQueryOptions['temporalMode'];asOfAt?:number;knowledgeAtAt?:number}={}) {
    // Inspector requests are explicit and may do more work than live cognition, but they
    // must still use the same local embedding provider serially. Wait for already-running
    // work, then claim the shared foreground slot before yielding to another operation.
    while(this.cognitionSemanticInFlight||this.semanticMaintenanceInFlight){
      const pending=this.cognitionSemanticInFlight??this.semanticMaintenanceInFlight;
      if(!pending)break;
      await pending.catch(()=>undefined);
    }
    const work=this.memoryOS.previewRetrieveWithEmbeddings(
      query,
      Math.max(1,Math.min(32,Math.floor(Number.isFinite(limit)?limit:8))),
      goalRelevance,
      identityRelevance,
      {temporalMode:context.temporalMode,asOfAt:context.asOfAt,knowledgeAtAt:context.knowledgeAtAt},
    );
    const tracked=work.finally(()=>{if(this.cognitionSemanticInFlight===tracked)this.cognitionSemanticInFlight=null;});
    this.cognitionSemanticInFlight=tracked;
    return tracked;
  }

  /**
   * Bounded semantic recall for the live cognitive cycle. The canonical lexical
   * retrieval is always obtained first. Semantic indexing runs with a small bounded
   * batch and a strict foreground budget; if the provider is cold or busy, the cycle
   * immediately keeps the lexical result while the single in-flight job may warm the
   * derived vector index for subsequent turns.
   */
  async retrieveForCognition(query:string,limit=8,goalRelevance=0,identityRelevance=0,context:{tick?:number;temporalMode?:MemoryTemporalQueryOptions['temporalMode'];asOfAt?:number;knowledgeAtAt?:number}={}):Promise<MemoryItem2[]> {
    this.lastCognitiveMemoryQueryAt=Date.now();
    const safeLimit=Math.max(1,Math.min(16,Math.floor(Number.isFinite(limit)?limit:8)));
    const temporalContext={temporalMode:context.temporalMode,asOfAt:context.asOfAt,knowledgeAtAt:context.knowledgeAtAt};
    // Preview read-only until the runtime chooses the actual result. Otherwise the
    // lexical fallback is counted even when semantic retrieval replaces it.
    const fallbackPreview=this.memoryOS.previewRetrieveWithDiagnostics(query,safeLimit,goalRelevance,identityRelevance,temporalContext);
    const fallback=fallbackPreview.items;
    const fallbackCost01=Math.max(0,Math.min(1,fallbackPreview.diagnostics.candidateCount/192));
    const finish=(selected:MemoryItem2[],semantic=false,computeCost01=fallbackCost01,costSource:'isolated-lexical-preview'|'semantic-runtime-estimate'='isolated-lexical-preview')=>{
      const rows=this.memoryOS.commitSelectedRetrieval(query,selected.map(row=>({id:row.id,content:row.content})),goalRelevance,identityRelevance,temporalContext);
      return this.recordRetrievalResult(query,rows,{
        tick:context.tick,
        emitEvent:semantic&&context.tick!==undefined,
        evidenceMode:semantic?'semantic-cognitive-retrieval':'retrieval-audit',
        computeCost01,
        costSource,
      });
    };
    const runtimeEnabled=/^(1|true|yes|on)$/i.test(String(process.env.NK_EMBEDDINGS_RUNTIME_ENABLED??''));
    if(!runtimeEnabled||!String(query??'').trim()||!this.memoryOS.embeddingConfigured()) return finish(fallback);

    // Foreground cognition must not compete with low-priority background indexing;
    // lexical recall stays available while a bounded maintenance batch warms the index.
    if(this.cognitionSemanticInFlight||this.semanticMaintenanceInFlight) return finish(fallback);
    const providerTimeout=Math.max(500,Math.min(20000,Number(process.env.NK_EMBEDDINGS_TIMEOUT_MS??5000)||5000));
    const configuredSimilarity=Number(process.env.NK_EMBEDDINGS_MIN_SIMILARITY01??0.72);
    const minSimilarity01=Number.isFinite(configuredSimilarity)?Math.max(0.60,Math.min(0.95,configuredSimilarity)):0.72;
    const work=this.memoryOS.previewRetrieveWithEmbeddings(query,safeLimit,goalRelevance,identityRelevance,
      temporalContext,{maxIndexItems:12,maxLexicalPool:24,providerTimeoutMs:providerTimeout,minSimilarity01});
    const tracked=work.finally(()=>{if(this.cognitionSemanticInFlight===tracked)this.cognitionSemanticInFlight=null;});
    this.cognitionSemanticInFlight=tracked;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const budgetMs=Math.max(50,Math.min(1000,Number(process.env.NK_EMBEDDINGS_RUNTIME_BUDGET_MS??220)||220));
    const outcome=await Promise.race([
      tracked.then(result=>({kind:'complete' as const,result})),
      new Promise<{kind:'timeout'}>(resolve=>{timer=setTimeout(()=>resolve({kind:'timeout'}),budgetMs);}),
    ]);
    if(timer)clearTimeout(timer);
    if(outcome.kind!=='complete'||!outcome.result.semantic.enabled||outcome.result.semantic.fallbackReason) return finish(fallback);
    // Bounded workload estimate: corpus scan fraction, index-backfill batch fraction,
    // or provider latency relative to timeout, whichever best reflects this attempt.
    const semanticCost01=Math.max(
      outcome.result.semantic.corpusItems/this.memoryOS.capacityLimit(),
      outcome.result.semantic.newlyIndexed/12,
      outcome.result.semantic.lastLatencyMs/Math.max(1,providerTimeout),
    );
    return finish(outcome.result.items.slice(0,safeLimit),true,semanticCost01,'semantic-runtime-estimate');
  }

  private recordRetrievalResult(
    query:string,
    rows:MemoryItem2[],
    context:{tick?:number;emitEvent?:boolean;evidenceMode?:'retrieval-audit'|'semantic-cognitive-retrieval';computeCost01?:number;costSource?:'isolated-lexical-preview'|'semantic-runtime-estimate'|'live-lexical-runtime'}={}
  ):MemoryItem2[]{
    this.statsData.retrievals++;
    this.statsData.retrievalHits+=rows.length;
    const rawCost=Number(context.computeCost01??(this.memoryOS.retrievalDiagnostics().candidateCount/192));
    const computeCost01=Math.max(0,Math.min(1,Number.isFinite(rawCost)?rawCost:1));
    const costSource=context.costSource??'live-lexical-runtime';
    const evidenceMode=context.evidenceMode??'retrieval-audit';
    const at=Date.now();
    this.lastRetrievalOutcome={evidenceMode,costSource,computeCost01,selectedCount:rows.length,at};
    const policy=this.memoryOS.adaptivePolicyDiagnostics();
    const decision=this.policyOutcomeLedger.register({policy:policy.lastPolicy,contextKey:policy.lastContextKey,query,memoryIds:rows.map(row=>row.id),at,hit01:rows.length?1:0,computeCost01});
    this.lastPolicyDecisionId=decision.id;
    for(const row of rows)this.touchHot(row.id);
    if(context.emitEvent){
      const semantic=context.evidenceMode==='semantic-cognitive-retrieval';
      this.events.append(makeEvent('attention',context.tick??0,{
        source:'memory-fabric',query:query.slice(0,semantic?120:160),hits:rows.length,
        touchedMemoryIds:rows.slice(0,semantic?8:12).map(row=>row.id),
        evidenceMode:context.evidenceMode??'retrieval-audit',
      }));
    }
    this.unifiedMemory.recordRetrieval(query,rows.length);
    return rows;
  }

  retrieve(query:string,limit=8,goalRelevance=0,identityRelevance=0,context:{tick?:number;emitEvent?:boolean;temporalMode?:MemoryTemporalQueryOptions['temporalMode'];asOfAt?:number;knowledgeAtAt?:number}={}) {
    const rows=this.memoryOS.retrieve(query,Math.max(1,Math.min(32,Math.floor(limit))),goalRelevance,identityRelevance,{temporalMode:context.temporalMode,asOfAt:context.asOfAt,knowledgeAtAt:context.knowledgeAtAt},false);
    return this.recordRetrievalResult(query,rows,{tick:context.tick,emitEvent:context.emitEvent,evidenceMode:'retrieval-audit'});
  }

  recall(query:string,limit=8):P62Frame {
    const canonical=this.memoryOS.snapshotPrefix(128);
    const continuum=this.multiTimescale.retrieve(query,Math.min(16,Math.max(1,limit)),false);
    const frame=this.p62.recall({
      query,
      memoryOS:canonical.map(m=>({id:m.id,content:m.content,kind:m.kind,confidence01:m.confidence,salience01:m.salience,source:m.source,status:m.epistemicStatus})),
      multiTimescale:continuum.map(m=>({id:m.id,content:m.summary,kind:m.kind,confidence01:m.confidence,salience01:m.salience,source:'multi-timescale'})),
      semanticNodes:this.semanticMemory.retrieve(query,Math.min(8,Math.max(1,limit)),false).map(x=>({id:x.id,label:x.label,type:x.type,salience:x.salience})),
      beliefs:this.unifiedMemory.snapshot().beliefs,
      maxItems:Math.max(1,Math.min(12,limit)),
    });
    return frame;
  }

  maintain(options:{pressure01?:number;maxItems?:number;tick?:number;force?:boolean;hotBudget?:number;warmBudget?:number;coldBudget?:number;identityTension01?:number;byteBudget?:number;protectedIds?:string[];valueAdjustment?:(m:{id:string})=>number}={}) {
    const tick=Number.isFinite(options.tick)?Number(options.tick):-1;
    if(!options.force && tick>=0 && tick===this.lastMaintenanceTick)return {skipped:true,changed:0};
    const beforeSemanticIds=new Set(this.activeSemanticProjectionItems().map(item=>item.id));
    const beforeCanonicalIds=new Set(this.memoryOS.canonicalIdsSnapshot());
    const before=this.memoryOS.size();
    this.memoryOS.maintain({pressure01:options.pressure01,maxItems:options.maxItems});
    const configuredBudget=Number(this.memoryOS.budgetDiagnostics().byteBudget);
    const requestedBudget=Number(options.byteBudget??configuredBudget??524288);
    const byteBudget=Math.max(16384,Math.min(256*1024*1024,Math.floor(Number.isFinite(requestedBudget)?requestedBudget:524288)));
    const byteBudgetResult=this.memoryOS.enforceByteBudget({maxBytes:byteBudget,tick,protectedIds:options.protectedIds,reason:'memory-fabric-byte-budget',...(options.valueAdjustment?{valueAdjustment:options.valueAdjustment}:{})});
    const afterCanonicalIds=new Set(this.memoryOS.canonicalIdsSnapshot());
    const reconciledIds=new Set(this.reconcileMemoryRemovalReceipts());
    const evictedIds=[...beforeCanonicalIds].filter(id=>!afterCanonicalIds.has(id));
    // The receipt path is authoritative; retain before/after reconciliation as a
    // defensive fallback for legacy mutation paths that predate removal receipts.
    for(const id of evictedIds)if(!reconciledIds.has(id))this.purgeDerivedProjectionsForCanonicalId(id);
    if(options.hotBudget!==undefined||options.warmBudget!==undefined||options.coldBudget!==undefined||options.identityTension01!==undefined) this.memoryOS.applyResidencyPlan({hotBudget:options.hotBudget,warmBudget:options.warmBudget,coldBudget:options.coldBudget,pressure01:options.pressure01,identityTension01:options.identityTension01});
    this.lastMaintenanceTick=tick;
    this.statsData.maintenanceRuns++;
    this.scheduleSemanticIndexMaintenance();
    const changed=Math.max(0,before-this.memoryOS.size());
    const totalChanged=changed;
    const activeSemanticItems=this.activeSemanticProjectionItems();
    const activeSemanticIds=new Set(activeSemanticItems.map(item=>item.id));
    const membershipChanged=beforeSemanticIds.size!==activeSemanticIds.size||activeSemanticItems.some(item=>!beforeSemanticIds.has(item.id));
    if(membershipChanged){
      this.semanticMemory.retainCanonicalProjection(activeSemanticIds);
      for(const item of activeSemanticItems)if(!beforeSemanticIds.has(item.id))this.syncSemanticGraphProjection(item.id);
    }
    if(totalChanged||options.force)this.events.append(makeEvent('memory-lifecycle',tick,{source:'memory-fabric',before,after:this.memoryOS.size(),changed:totalChanged,capacityChanged:changed,byteBudget,byteBudgetEvictions:byteBudgetResult.evicted.length,estimatedBytes:byteBudgetResult.usedBytes,pressure01:options.pressure01??0} as Record<string,unknown>));
    return {skipped:false,changed:totalChanged,byteBudget:byteBudgetResult};
  }

  private scheduleSemanticIndexMaintenance(){
    const enabled=/^(1|true|yes|on)$/i.test(String(process.env.NK_EMBEDDINGS_RUNTIME_ENABLED??''));
    const now=Date.now();
    if(!enabled||!this.memoryOS.embeddingConfigured()||this.cognitionSemanticInFlight||this.semanticMaintenanceInFlight)return;
    // Do not launch background work during active recall; cap one batch per 1.5 seconds.
    if(now-this.lastCognitiveMemoryQueryAt<1000||now-this.lastSemanticMaintenanceStartedAt<1500)return;
    this.lastSemanticMaintenanceStartedAt=now;
    const work=this.memoryOS.maintainSemanticIndexBatch({maxItems:8,providerTimeoutMs:1800,now});
    const tracked=work.finally(()=>{if(this.semanticMaintenanceInFlight===tracked)this.semanticMaintenanceInFlight=null;});
    this.semanticMaintenanceInFlight=tracked;
  }

  semanticEmbeddingMaintenanceDiagnostics(){
    return {...this.memoryOS.semanticEmbeddingMaintenanceDiagnostics(),runtimeEnabled:/^(1|true|yes|on)$/i.test(String(process.env.NK_EMBEDDINGS_RUNTIME_ENABLED??'')),maintenanceInFlight:Boolean(this.semanticMaintenanceInFlight)};
  }

  memoryConflictDiagnostics(){ return this.memoryOS.implicitConflictDiagnostics(); }
  reconcileImplicitMemoryConflicts(options:{limit?:number;pairBudget?:number;at?:number}={}){ return this.memoryOS.adjudicateImplicitConflicts(options); }

  projectCompatibility(limit=48) {
    const rows=this.substrate.projectCompatibilityRecords(this.memoryOS.compatibilityProjectionSnapshot(limit),limit);
    this.statsData.compatibilityProjections++;
    for(const row of rows)this.multiTimescale.add(row,false);
    return rows.length;
  }

  ingestCompatibility(row:MemoryRecord, tick=0, commandId?:string) {
    const input=this.substrate.compatibilityInput(row);
    const replayKey=commandId??`compatibility-ingest:${String(row.id).slice(0,72)}:${createHash('sha256').update(stableCommandJson(input)).digest('hex').slice(0,20)}`;
    return this.encode(input,{tick,commandId:replayKey});
  }

  /** Import legacy/multi-timescale rows through the canonical mutation boundary. */
  consolidateCompatibility(rows:MemoryRecord[],limit=32,tick=0) {
    const inputs=this.substrate.compatibilityInputs(rows,limit);
    let ingested=0;
    for(let index=0;index<inputs.length;index++){
      const input=inputs[index]!;
      const originalId=String(input.context?.originalId??index).slice(0,96);
      const inputHash=createHash('sha256').update(stableCommandJson(input)).digest('hex').slice(0,20);
      const item=this.encode(input,{tick,commandId:`compatibility-restore:${originalId}:${inputHash}`});
      if(item?.id)ingested++;
    }
    return ingested;
  }

  compactRecentEvents(max=this.config.maxRecentEvents) {
    const bounded=Math.max(32,Math.min(320,Math.floor(max)));
    const recent=this.events.recent(bounded,false);
    const counts=new Map<string,number>();
    for(const event of recent)counts.set(event.type,(counts.get(event.type)??0)+1);
    return {
      retained:recent.length,
      oldestTick:recent[0]?.tick??0,
      newestTick:recent.at(-1)?.tick??0,
      types:Object.fromEntries(counts),
    };
  }

  hotIdsSnapshot(){return [...this.hotIds];}

  private retiredMutationReceiptIndexes(commandId:string):number[]{
    const hash=createHash('sha256').update('neuro-kurisu-memory-lifecycle-retired-command-v1\0').update(commandId).digest();
    const indexes:number[]=[];
    for(let i=0;i<RETIRED_RECEIPT_BLOOM_HASHES;i++)indexes.push(hash.readUInt32BE(i*4)&(RETIRED_RECEIPT_BLOOM_BITS-1));
    return indexes;
  }

  private retireMutationReceipt(commandId:string):void {
    for(const bit of this.retiredMutationReceiptIndexes(commandId))this.retiredMutationReceiptBloom[bit>>>3]|=1<<(bit&7);
    this.retiredMutationReceiptCount++;
  }

  private mightHaveRetiredMutationReceipt(commandId:string):boolean {
    return this.retiredMutationReceiptIndexes(commandId).every(bit=>(this.retiredMutationReceiptBloom[bit>>>3]&(1<<(bit&7)))!==0);
  }

  snapshot():MemoryFabricSnapshot {
    return {
      version:2,stats:{...this.statsData},hotIds:[...this.hotIds],residency:this.memoryOS.residencyDiagnostics(),
      policyOutcomeLedger:this.policyOutcomeLedger.snapshot(),taskConditionedUtility:this.taskConditionedUtilityLedger.snapshot(),mutationReceipts:[...this.mutationReceipts.values()].slice(-this.maxMutationReceipts).map(row=>({...row})),
      ...(this.retiredMutationReceiptCount?{retiredMutationReceiptBloom:encodeBase64Bytes(this.retiredMutationReceiptBloom),retiredMutationReceiptCount:this.retiredMutationReceiptCount}:{}),
      ...(this.retiredMutationReceiptBloomCorrupt?{retiredMutationReceiptBloomCorrupt:true}:{}),
    };
  }

  restore(raw:MemoryFabricRestore|undefined){
    if(!raw)return;
    Object.assign(this.statsData,{...this.statsData,...raw.stats});
    this.hotIds.length=0;this.hotIds.push(...(raw.hotIds??[]).slice(0,this.config.maxHotItems));
    this.policyOutcomeLedger.restore(raw.policyOutcomeLedger);
    this.taskConditionedUtilityLedger.restore(raw.taskConditionedUtility);
    this.mutationReceipts.clear();
    this.retiredMutationReceiptBloom=new Uint8Array(RETIRED_RECEIPT_BLOOM_BYTES);
    this.retiredMutationReceiptCount=Math.max(0,Math.floor(Number(raw.retiredMutationReceiptCount??0)));
    this.retiredMutationReceiptBloomCorrupt=raw.retiredMutationReceiptBloomCorrupt===true;
    if(typeof raw.retiredMutationReceiptBloom==='string'){
      try{
        const decoded=decodeBase64Bytes(raw.retiredMutationReceiptBloom);
        if(decoded.byteLength!==RETIRED_RECEIPT_BLOOM_BYTES)throw new Error('invalid-bloom');
        this.retiredMutationReceiptBloom.set(decoded);
      }catch{this.retiredMutationReceiptBloomCorrupt=true;}
    }else if(this.retiredMutationReceiptCount>0){
      // Missing tombstones with a non-zero count is corrupt state. Fail closed on keyed writes.
      this.retiredMutationReceiptBloomCorrupt=true;
    }
    for(const row of (raw.mutationReceipts??[]).slice(-this.maxMutationReceipts)){
      if(!row||typeof row.commandId!=='string'||!row.commandId.trim()||typeof row.fingerprint!=='string'||!/^[a-f0-9]{64}$/i.test(row.fingerprint)||!['encode','link','revise-status','revise-content','update-signals','update-context','attach-evidence','forget'].includes(row.action)||!['memory','context','boolean','void','null'].includes(row.resultKind)||!['applied','noop'].includes(row.outcome)||!Number.isFinite(Number(row.at))||Number(row.at)<0)continue;
      this.mutationReceipts.set(row.commandId.slice(0,128),{...row,commandId:row.commandId.trim().slice(0,128),fingerprint:row.fingerprint.slice(0,64).toLowerCase(),at:Math.floor(Number(row.at))});
    }
  }


  resolveAdaptivePolicyOutcome(input:{memoryId:string;validationAt:number;retentionScore01:number;transferPotential01:number;interferenceRisk01:number;causalCredit01:number;independentVerified:boolean;decisionId?:string}){
    const outcome=this.policyOutcomeLedger.resolve(input);
    if(!outcome)return null;
    // Candidate scores from an unverified replay are audit data, not a learning
    // target. Only independently verified outcomes update adaptive policy state.
    if(outcome.independentVerified)this.memoryOS.observeRetrievalOutcomeV2(outcome,outcome.policy);
    return outcome;
  }
  adaptivePolicyOutcomeDiagnostics(){return {...this.policyOutcomeLedger.diagnostics(),lastPolicyDecisionId:this.lastPolicyDecisionId};}
  lastAdaptivePolicyDecisionId(){return this.lastPolicyDecisionId??null;}
  registerTaskConditionedUtilityProbe(input:MemoryTaskConditionedUtilityProbeInput){return this.taskConditionedUtilityLedger.register(input);}
  resolveTaskConditionedUtilityProbe(input:MemoryTaskConditionedUtilityResolutionInput){return this.taskConditionedUtilityLedger.resolve(input);}
  taskConditionedUtilityEvidence(input:MemoryTaskConditionedUtilityLookupInput){return this.taskConditionedUtilityLedger.lookup(input);}
  taskConditionedActionEvidence(input:MemoryTaskConditionedUtilityLookupInput){return this.taskConditionedUtilityLedger.lookupActionEvidence(input);}
  taskConditionedUtilityDiagnostics(){return this.taskConditionedUtilityLedger.diagnostics();}
  retrieveWithPolicyDecision(query:string,limit=8,goalRelevance=0,identityRelevance=0,context:{tick?:number;emitEvent?:boolean}={}){
    const rows=this.retrieve(query,limit,goalRelevance,identityRelevance,context);
    return {decisionId:this.lastPolicyDecisionId??null,rows};
  }

  revise(id:string,to:MemoryItem2['epistemicStatus'],reason:string,options:{tick?:number;commandId?:string}={}){
    return this.applyLifecycleCommand({action:'revise-status',id,to,reason,...options}) as void;
  }

  reviseContent(id:string,newContent:string,options:Parameters<MemoryOS2['reviseContent']>[2]={},context:{tick?:number;commandId?:string}={}){
    return this.applyLifecycleCommand({action:'revise-content',id,newContent,options,...context}) as MemoryItem2|null;
  }

  updateSignals(id:string, patch:Parameters<MemoryOS2['updateSignals']>[1], reason='reconsolidation', context:{tick?:number;commandId?:string}={}){
    return this.applyLifecycleCommand({action:'update-signals',id,patch,reason,...context}) as MemoryItem2|null;
  }

  updateContext(id:string, patch:Record<string,string|undefined>, context:{tick?:number;commandId?:string}={}){
    return this.applyLifecycleCommand({action:'update-context',id,patch,...context}) as Record<string,string> | null;
  }

  attachEvidenceSource(id:string, source:MemoryEvidenceSource, reason='evidence-lineage', context:{tick?:number;commandId?:string}={}){
    return this.applyLifecycleCommand({action:'attach-evidence',id,source,reason,...context}) as MemoryItem2|null;
  }

  markDormant(id:string,dormant=true,reason='memory-economy',context:{tick?:number;commandId?:string}={}){
    return this.updateSignals(id,{dormant},reason,context);
  }

  forgetById(id:string,reason='memory-knockout',context:{tick?:number;commandId?:string}={}){
    return this.applyLifecycleCommand({action:'forget',id,reason,...context}) as boolean;
  }

  canonicalSize(){return this.memoryOS.size();}
  canonicalSnapshot(clone=true){return this.memoryOS.snapshot({clone});}

  inspect(){
    const compatibility=this.multiTimescale.snapshot({clone:false});
    return {
      canonicalAuthority:'memoryOS2' as const,
      canonicalItems:this.memoryOS.size(),
      compatibilityItems:compatibility.length,
      hotItems:this.hotIds.length,
      stats:{...this.statsData},
      retrievalAccounting:{...this.lastRetrievalOutcome},
      taskConditionedUtility:this.taskConditionedUtilityLedger.diagnostics(),
      eventWindow:this.compactRecentEvents(),
      mutationReceiptJournal:{count:this.mutationReceipts.size,capacity:this.maxMutationReceipts,retiredCount:this.retiredMutationReceiptCount,tombstoneBytes:this.retiredMutationReceiptCount?RETIRED_RECEIPT_BLOOM_BYTES:0,corrupt:this.retiredMutationReceiptBloomCorrupt},
    };
  }

  private touchHot(id:string){
    const i=this.hotIds.indexOf(id);if(i>=0)this.hotIds.splice(i,1);
    this.hotIds.unshift(id);
    if(this.hotIds.length>this.config.maxHotItems)this.hotIds.length=this.config.maxHotItems;
  }
}

export function isMemoryFabricSnapshot(value:unknown):value is MemoryFabricSnapshot {
  const x=value as MemoryFabricSnapshot|undefined;
  return Boolean(x&&x.version===2&&x.stats&&Array.isArray(x.hotIds));
}
