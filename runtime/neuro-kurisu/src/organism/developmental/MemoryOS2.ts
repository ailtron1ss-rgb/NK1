import { MemoryResidencyGovernor, type MemoryResidencyTier } from './MemoryResidencyGovernor.ts';
import { MemorySpatialIndex, normalizeMemorySpatialQuery, type MemorySpatialQuery } from './MemorySpatialIndex.ts';
import { MemorySignalFusion, type MemoryFusionProfile } from './MemorySignalFusion.ts';
import { AdaptiveMemoryPolicy, type MemoryPolicyName } from './AdaptiveMemoryPolicy.ts';
import { canonicalizeMemoryContent, deriveMemoryIdentity, mergeMemoContext, mergeMemoTags, memoContentHash, stableMemoryId } from './MemoInspiredMemoryPrimitives.ts';
import { LocalEmbeddingProvider, type TextEmbeddingProvider } from './LocalEmbeddingProvider.ts';
import { rerankSemanticCandidates } from './MemorySemanticReranker.ts';
import { cosineSimilarity, fnv1a32 } from '../core/NumericPrimitives.ts';
function normalizeValidatedEmbeddingVector(value:unknown,expectedDimensions?:number):number[]|null{
 if(!Array.isArray(value)||value.length===0||value.length>4096||
    (expectedDimensions!==undefined&&value.length!==expectedDimensions))return null;
 const vector:number[]=[];let normSquared=0;
 for(const component of value){
  if(typeof component!=='number'||!Number.isFinite(component))return null;
  vector.push(component);normSquared+=component*component;
 }
 const norm=Math.sqrt(normSquared);
 if(!Number.isFinite(norm)||norm<=1e-12)return null;
 return vector.map(component=>component/norm);
}
export type EpistemicStatus='fact'|'belief'|'hypothesis'|'unknown'|'quarantined';
export type MemoryProvenanceClass='device'|'external'|'user'|'agent'|'derived'|'simulation'|'unknown';
export interface MemoryEvidenceSource {
 source:string;
 provenanceClass:MemoryProvenanceClass;
 sourceAuthority01:number;
 independenceKey?:string;
 observedAt:number;
 evidenceFreshnessAt:number;
}
export type MemoryTemporalKind='fact'|'assessment'|'prediction';
/** All timestamps below are Unix epoch milliseconds (UTC); intervals are half-open. */
export interface MemoryBitemporalInterval {
 validFromAt:number; validUntilAt:number|null;
 recordedFromAt:number; recordedUntilAt:number|null;
 confidence:number; epistemicStatus:EpistemicStatus; source:string;
 provenanceClass?:MemoryProvenanceClass; sourceAuthority01?:number;
 evidenceFreshnessAt?:number; freshnessHalfLifeMs?:number|null; freshnessUntilAt?:number|null;
 evidenceLineageKeys?:string[];
 evidenceSources?:MemoryEvidenceSource[];
 independenceKey?:string|null;
 tags?:string[]; context?:Record<string,string>|null; entities?:string[];
 semanticLinks?:string[]; temporalLinks?:string[]; causalLinks?:string[]; contradictionLinks?:string[];
 supersedesId?:string|null; supersededById?:string|null;
 salience?:number; emotionalWeight?:number; identityRelevance?:number;
 goalRelevance?:number; socialRelevance?:number; predictionError?:number; dormant?:boolean;
 temporalKind:MemoryTemporalKind;
}
export interface MemoryItem2 { id:string;
content:string;
/** Restore-time integrity findings retained for the read-only memory doctor. */
revisionIntegrityIssues?:string[];
/** Content-addressed identity adapted from Memo; stable across process restarts. */
contentHash?:string;
tags?:string[];
context?:Record<string,string>;
kind:'sensory'|'working'|'episodic'|'semantic'|'autobiographical'|'procedural'|'social'|'identity'|'dream';
createdAt:number;
lastAccessAt:number;
salience:number;
emotionalWeight:number;
identityRelevance:number;
goalRelevance:number;
socialRelevance:number;
predictionError:number;
temperature01:number;
confidence:number;
epistemicStatus:EpistemicStatus;
source:string;
entities:string[];
semanticLinks:string[];
temporalLinks:string[];
causalLinks:string[];
contradictionLinks?:string[];
revisionHistory:Array<{at:number;from:EpistemicStatus;to:EpistemicStatus;reason:string}>;
validFromAt?: number;
validUntilAt?: number|null;
observedAt?: number;
supersedesId?: string|null;
supersededById?: string|null;
revisionGroupId?: string;
revisionSequence?: number;
provenanceClass?: MemoryProvenanceClass;
sourceAuthority01?: number;
independenceKey?: string;
evidenceFreshnessAt?: number;
/** Optional evidence half-life; missing/null keeps evidence durable. */
freshnessHalfLifeMs?:number|null;
/** Transaction-time interval: when NK1 held this state as its current knowledge. */
recordedFromAt?:number;
recordedUntilAt?:number|null;
/** Freshness deadline; expiry alone is not proof that a fact became false. */
freshnessUntilAt?:number|null;
temporalKind?:MemoryTemporalKind;
/** Bounded previous bitemporal states retained for retroactive corrections. */
bitemporalHistory?:MemoryBitemporalInterval[];
/** Bounded independent provenance trail; canonical MemoryOS2 remains the sole writable owner. */
evidenceSources?:MemoryEvidenceSource[];
/** Compact replay guard for lineages trimmed from the visible eight-source trail. */
evidenceLineageKeys?:string[];
dormant:boolean;
retrievalCount:number;
semanticVector:number[];
residencyTier?: MemoryResidencyTier;
}
export type MemoryQueryIntent='episodic'|'procedural'|'identity'|'goal'|'causal'|'factual'|'general';
/** Lightweight bilingual intent detection; type preference supplements, never replaces, evidence ranking. */
export function detectMemoryQueryIntent(query:string):MemoryQueryIntent{
 const q=String(query??'').normalize('NFKC').toLowerCase();
 if(/\b(why|cause|causal|because|reason|effect|consequence)\b|почему|из-за чего|причин|последств|к чему привел|что повлиял/iu.test(q))return 'causal';
 // Explicit profile questions outrank broad recollection markers such as "remember".
 if(/\b(what do you remember about me|what do you remember about my (?:interests|preferences|personality|profile|goals)|what have you learned about me)\b|что ты помнишь (?:обо мне|про меня|о моих (?:интерес|предпочт|чертах|целях))|что ты запомнил[аи]? (?:обо мне|про меня)|что тебе известно обо мне/iu.test(q))return 'identity';
 if(/\b(what happened|when did|remember when|what did i do|what did we do|how did it go|what did we discuss|what did we talk about|what did you tell me|what did i tell you|can you remind me what we (?:discussed|talked about)|remind me what we (?:discussed|talked about)|recall (?:our|the) (?:last|previous|earlier) (?:conversation|discussion|chat|session)|remember (?:our|the) (?:last|previous|earlier) (?:conversation|discussion|chat|session)|what do you remember about|what do you remember from|what are my memories of|memories? (?:of|about)|our last conversation|previous conversation|earlier discussion|last time)\b|что произошло|что случилось|что мы делали|что мы обсуждали|о ч[её]м мы говорили|напомни(?:те)?(?: мне)?[,\s]{0,12}(?:о ч[её]м|что мы (?:обсуждали|говорили|делали)|наш(?:ем|у) (?:прошл(?:ом|ый)|последн(?:ем|ий)) (?:разговор|диалог|чат))|восстанови(?:ть)? контекст (?:нашего|последнего|прошлого) (?:чата|разговора|диалога|обсуждения)|(?:^|[^\p{L}\p{N}])(?:воспомин|вспомин|припомн)\p{L}*|вспомни|когда я|когда мы|как прошло|какое событие|какой эпизод|что было (?:в )?(?:прошлый раз|тогда)|прошл(?:ый|ая|ое|ые|ую|ых|ом|ей) (?:раз|разговор|обсужден\p{L}*|сесси\p{L}*|встреч\p{L}*)/iu.test(q))return 'episodic';
 if(/\b(how to|steps|instructions|how do i|procedure|configure|install|implement)\b|как сделать|как настроить|инструкц|шаги|пошагово|как реализовать|как установить/iu.test(q))return 'procedural';
 if(/\b(what do i like|what do i love|what am i interested in|what topics am i curious about|what do i find interesting|what are my hobbies|what do i enjoy|what do i enjoy exploring|my interests|my preferences|who am i|my personality|what do you know about me|what are my personality traits)\b|что мне нравит|что мне интересно|чем я интересуюсь|что меня интересует|что я люблю|что мне любопытно|чем я увлекаюсь|какие у меня интересы|какой я|мои интересы|мои предпочт|что ты знаешь обо мне|какие у меня черты характера|какие мои устойчивые черты|что за человек я|мой характер|моя личность/iu.test(q))return 'identity';
 if(/\b(what is next|what remains|unfinished|current goals|next step|what did i want|what did i intend|what was i planning|next goal|my intention)\b|что (?:мне )?осталось|что я хотел|что я намеревал|что я собирался|что я планировал|мои цели|незаверш|следующий шаг|какие планы|что дальше|текущие цели/iu.test(q))return 'goal';
 if(/\b(what is|define|definition|explain the concept)\b|что такое|определение|дай определение|объясни понятие/iu.test(q))return 'factual';
 return 'general';
}
export function isConversationMemory(item:Pick<MemoryItem2,'context'|'source'>):boolean{
 const context=item.context??{};
 const normalizeKey=(key:string)=>key.normalize('NFKC').replace(/[-_\s]/gu,'').toLowerCase();
 const hasValue=(value:unknown)=>typeof value==='string'&&value.trim().length>0&&!/^(?:0|false|no|off|none|unknown)$/iu.test(value.trim());
 // Stable lineage is strongest evidence. A relationship, speaker role, message index,
 // turn sequence or arbitrary context value must never impersonate a conversation ID.
 const hasConversationIdentity=Object.entries(context).some(([key,value])=>
  /^(?:conversation|dialogue|chat|thread|transcript|session)(?:id|key)$/u.test(normalizeKey(key))&&hasValue(value));
 if(hasConversationIdentity)return true;

 // Accept explicit, typed conversation-history markers. Do not scan every context value:
 // imported metadata such as relationshipId="conversation-17" is not a conversation ID.
 const historyField=/^(?:(?:conversation|dialogue|chat|thread|transcript|session|message|discussion)(?:history|summary|record|transcript|log|archive))$/u;
 const classificationFields=new Set(['type','kind','memorytype','contenttype','sourcetype','recordtype','category','modality','entrytype']);
 const explicitHistoryLabel=(value:unknown)=>{
  if(typeof value!=='string')return false;
  const normalized=value.normalize('NFKC').toLowerCase().trim().replace(/[_\s]+/gu,'-');
  return /^(?:(?:conversation|dialogue|chat|session|transcript|message|discussion)(?:-(?:history|summary|record|transcript|log|import|archive))?|история-(?:бесед|диалога|чата|сессии)|транскрипт(?:-(?:диалога|чата|сессии))?|сводка-разговора|запись-(?:диалога|беседы|чата))$/iu.test(normalized);
 };
 for(const [key,value] of Object.entries(context)){
  if(!hasValue(value))continue;
  const normalizedKey=normalizeKey(key);
  if(historyField.test(normalizedKey))return true;
  if(classificationFields.has(normalizedKey)&&explicitHistoryLabel(value))return true;
 }
 // Source labels can identify a conversation-history import, but generic values from
 // unrelated context fields are not evidence of dialogue lineage.
 const source=String(item.source??'').normalize('NFKC').toLowerCase().replace(/[_\s]+/gu,'-');
 return /(?:^|-)(?:conversation|dialogue|chat|session|transcript|message|discussion)-(?:history|summary|record|transcript|log|import|archive)(?:-|$)/u.test(source)||
  /(?:^|-)(?:история-бесед|история-диалога|история-чата|история-сессии|транскрипт-диалога|сводка-разговора)(?:-|$)/u.test(source);
}
/** True only for still-unverified HMX records created by the canonical HMX importer. */
function isUnverifiedHmxImportedMemory(item:Pick<MemoryItem2,'source'|'provenanceClass'|'epistemicStatus'>):boolean{
 return item.provenanceClass==='external'&&item.epistemicStatus==='hypothesis'&&item.source.trim().toLowerCase().startsWith('hmx:');
}
function memoryIntentFit(intent:MemoryQueryIntent,item:MemoryItem2):number{
 const hasGoal=Boolean(String(item.context?.goalId??'').trim())||item.goalRelevance>=.65;
 switch(intent){
  case 'episodic': return item.kind==='episodic'?(item.context?.observationId&&item.context?.decisionId?.trim()?1:.94):item.kind==='autobiographical'?.92:item.kind==='social'?(isConversationMemory(item) ? 0.90 : 0.32):item.kind==='working'?.18:0;
  case 'procedural': return item.kind==='procedural'?1:item.kind==='episodic'?.18:item.kind==='semantic'?.08:0;
  case 'identity': return item.kind==='identity'?1:item.kind==='autobiographical'?.82:item.kind==='social'?.56:item.kind==='semantic'?.18:0;
  case 'goal': return hasGoal?.96:item.kind==='working'?.82:item.kind==='autobiographical'?.48:item.kind==='identity'?.34:item.kind==='procedural'?.28:item.kind==='episodic'?.24:0;
  case 'causal': return item.context?.decisionId&&item.context?.observationId&&item.context?.outcomeDirection?(item.kind==='episodic'?.98:.82):item.causalLinks.length>0?(item.kind==='episodic'?.96:item.kind==='autobiographical'?.90:.72):item.kind==='episodic'?.68:item.kind==='autobiographical'?.58:item.kind==='semantic'?.16:0;
  case 'factual': return item.kind==='semantic'?1:item.kind==='procedural'?.34:item.kind==='episodic'?.18:0;
  default:return 0;
 }
}
export interface MemoryOSState2 { items:MemoryItem2[];
forgetCount:number;
reconsolidations:number;
quarantined:number;
lastMaintenanceAt:number;
semanticQueries:number;
semanticHits:number;
linkUpdates:number;
adaptiveMemoryPolicy?: ReturnType<AdaptiveMemoryPolicy['snapshot']>;
version:number;
implicitConflictCandidates:number;
implicitConflictsResolved:number;
staleRetrievalsAvoided:number;
lastConflictScanAt:number;
implicitConflictsDeferred:number;
provenanceProtected:number;
estimatedBytes:number;
byteBudget:number;
budgetEvictions:number;
budgetMisses:number;
meanEvictionRegret01:number;
evictionWitnesses:MemoryEvictionWitness[];
restoreIntegrityFindings:MemoryRestoreIntegrityFinding[];
}
export interface MemoryEvictionWitness {
 id:string; kind:MemoryItem2['kind']; at:number; tick:number; bytes:number; value01:number; netValuePerByte01:number; reason:string; tokens:string[]; matchedQueries:number; realizedRegret01:number; counterfactualRegret01:number;
}
const clamp=(x:number)=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
const normalizeMemorySignal=(value:unknown,fallback:number):number=>clamp(typeof value==='number'&&Number.isFinite(value)?value:fallback);
// Keep single-digit numeric tokens: status codes, ratings, short versions and measured values are meaningful retrieval terms. Single-letter words remain excluded.
const tokenize=(text:string)=>text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]{2,}|\p{N}/gu)??[];
const characterGramCache=new Map<string,Set<string>>();
function charTrigrams(token:string):Set<string>{
 const key=String(token).toLowerCase().normalize('NFKC');
 const cached=characterGramCache.get(key);if(cached)return cached;
 const chars=[...key];const grams=new Set<string>();
 if(chars.length>=3){const padded=['^',...chars,'$'];for(let i=0;i+2<padded.length;i++)grams.add(padded.slice(i,i+3).join(''));}
 // Shared n-gram cache is deliberately small: even the 10k canonical profile can
 // still produce a large vocabulary on long technical notes or source code.
 if(characterGramCache.size>=4096){const oldest=characterGramCache.keys().next().value as string|undefined;if(oldest)characterGramCache.delete(oldest);}
 characterGramCache.set(key,grams);return grams;
}
function charDiceSimilarity(a:string,b:string):number{
 if(a===b)return 1;
 if([...a].length<4||[...b].length<4)return 0;
 const ga=charTrigrams(a),gb=charTrigrams(b);if(!ga.size||!gb.size)return 0;
 let common=0;for(const gram of ga)if(gb.has(gram))common++;
 return clamp(2*common/(ga.size+gb.size));
}

/**
 * Compact bilingual concept bridge for retrieval. This is a low-weight candidate/ranking
 * signal layered onto MemoryOS2's existing inverted index; it does not create another
 * memory store and never overrides temporal or epistemic eligibility. The groups are
 * deliberately domain-specific and small rather than an unbounded synonym expansion.
 */
const MEMORY_RETRIEVAL_CONCEPT_GROUPS:ReadonlyArray<ReadonlyArray<string>>=[
 ['memory','memories','recollection','remember','recall','recalled','past','воспоминание','воспоминания','вспомнить','вспомни','память','прошлое'],
 ['goal','objective','plan','intention','unfinished','next-step','цель','план','намерение','незавершенное','следующий-шаг'],
 ['interest','interested','interesting','curiosity','curious','preference','like','likes','liked','enjoy','enjoys','interests','hobby','hobbies','passion','passionate','explore','exploring','interested-in','интерес','интересно','интересуюсь','интересуется','заинтересован','любопытство','любопытный','увлекаться','увлекаюсь','увлечение','хобби','предпочтение','нравиться','нравится'],
 ['emotion','feeling','feelings','mood','affect','anger','angry','frustration','irritated','sadness','joy','эмоция','чувство','чувства','настроение','злость','злой','раздражение','раздражённый','грусть','радость'],
 ['action','actions','execution','execute','operation','performed','tool','tool-call','действие','действия','выполнение','выполнить','операция','выполнено','инструмент'],
 ['outcome','result','results','consequence','effect','response','receipt','результат','результаты','исход','последствие','эффект','ответ','квитанция','подтверждение'],
 ['error','failure','failed','fail','mistake','incident','unsuccessful','ошибка','сбой','неудача','неудачей','провал','инцидент'],
 ['cause','reason','because','why','causal','causes','почему','причина','причины','причин','из-за','поскольку','причинный'],
 ['code','source','script','repository','implementation','program','код','исходник','исходники','скрипт','репозиторий','реализация','программа'],
 ['avatar','body','gesture','pose','motion','embodiment','аватар','тело','жест','поза','движение','воплощение'],
 ['permission','approval','consent','authorize','allow','разрешение','согласие','одобрение','допуск','разрешить'],
 ['conversation','dialogue','discuss','talk','topic','разговор','диалог','обсудить','общение','тема'],
 ['self','identity','personality','character','trait','traits','temperament','worldview','autobiography','self-model','я-образ','личность','характер','черта','черты','темперамент','мировоззрение','автобиография','самомодель','самовосприятие'],
 ['relationship','relationships','social','friend','trust','reciprocity','response','person','bond','отношение','отношения','социальный','друг','доверие','взаимность','реакция','собеседник','связь'],
 ['learning','learn','improve','improvement','skill','skills','correction','lesson','practice','training','обучение','учиться','учусь','улучшение','навык','навыки','исправление','урок','практика','тренировка'],
 ['hypothesis','belief','uncertain','uncertainty','confidence','evidence','assumption','source','fact','гипотеза','убеждение','неуверенность','неопределенность','уверенность','доказательство','предположение','источник','факт','свидетельство'],
 ['image','visual','vision','see','saw','hear','heard','observe','observation','camera','sound','perception','изображение','визуальный','зрение','видеть','видел','слышать','услышал','наблюдение','камера','звук','восприятие'],
 ['yesterday','earlier','later','before','after','last-time','sequence','timeline','when','вчера','раньше','позже','до','после','в-прошлый-раз','последовательность','хронология','когда','время','дата'],
];
// Pre-tokenize the compact concept dictionary once. The old path re-tokenized every
// alias for every candidate memory; with 192 candidates this repeated allocation was
// pure overhead on mobile and after broad retrievals.
const MEMORY_RETRIEVAL_CONCEPT_TERM_GROUPS:ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>>=MEMORY_RETRIEVAL_CONCEPT_GROUPS.map(group=>group.map(alias=>tokenize(alias.replace(/-/g,' '))));
function conceptStemPrefixMatches(documentToken:string,aliasToken:string):boolean{
 if(documentToken===aliasToken)return true;
 if(documentToken.length<5||aliasToken.length<5)return false;
 const limit=Math.min(documentToken.length,aliasToken.length);
 const required=Math.max(5,Math.ceil(0.7*limit));
 let shared=0;while(shared<limit&&documentToken[shared]===aliasToken[shared])shared++;
 return shared>=required;
}
function conceptAliasMatchScore(token:string,alias:string):number{
 if(conceptStemPrefixMatches(token,alias))return token===alias?1:.86;
 const similarity=charDiceSimilarity(token,alias);
 return similarity>=.72?similarity:0;
}
function expandMemoryQueryConcepts(tokens:Iterable<string>):{weights:Map<string,number>;groups:ReadonlyArray<number>}{
 const originals=[...new Set(tokens)].filter(Boolean);const weights=new Map<string,number>(originals.map(token=>[token,1]));
 const active:Array<{index:number;matchScore:number;terms:string[]}>=[];
 for(let groupIndex=0;groupIndex<MEMORY_RETRIEVAL_CONCEPT_GROUPS.length;groupIndex++){
  const aliases=MEMORY_RETRIEVAL_CONCEPT_GROUPS[groupIndex];let matchScore=0;
  for(const token of originals)for(const alias of aliases)matchScore=Math.max(matchScore,conceptAliasMatchScore(token,alias));
  if(matchScore===0)continue;
  const terms=[...new Set(MEMORY_RETRIEVAL_CONCEPT_TERM_GROUPS[groupIndex].flat())].filter(term=>!weights.has(term)).sort((a,b)=>a.localeCompare(b));
  active.push({index:groupIndex,matchScore,terms});
 }
 // Prioritize groups that directly match a query token, then round-robin expansion
 // across active groups. Alphabetical truncation used to starve later concept groups
 // on mixed queries (e.g. an interest question that also mentions an unfinished goal).
 active.sort((a,b)=>b.matchScore-a.matchScore||a.index-b.index);
 const selectedGroups=active.slice(0,6);
 const cursor=new Array(selectedGroups.length).fill(0);let added=0;
 while(added<36){let madeProgress=false;
  for(let groupIndex=0;groupIndex<selectedGroups.length&&added<36;groupIndex++){
   const entry=selectedGroups[groupIndex];
   while(cursor[groupIndex]<entry.terms.length&&weights.has(entry.terms[cursor[groupIndex]]))cursor[groupIndex]++;
   const term=entry.terms[cursor[groupIndex]++];if(!term)continue;
   weights.set(term,.34);added++;madeProgress=true;
  }
  if(!madeProgress)break;
 }
 return {weights,groups:selectedGroups.map(entry=>entry.index)};
}
function conceptGroupCoverage(groups:ReadonlyArray<number>,documentTokens:Set<string>):number{
 if(!groups.length)return 0;
 const documentGroups=memoryConceptGroupsForTokens(documentTokens);
 let hits=0;
 for(const groupIndex of groups)if(documentGroups.has(groupIndex))hits++;
 return clamp(hits/groups.length);
}
/**
 * Reverse alias index: every concept alias token and its five-character stem maps
 * to the concept groups that own it. This lets document-side concept detection run
 * in time proportional to the document length instead of re-scanning the whole
 * alias dictionary for every candidate memory.
 */
const MEMORY_CONCEPT_GROUP_INDEX:ReadonlyMap<string,ReadonlyArray<readonly[number,string]>>=(()=>{
 const index=new Map<string,Array<readonly[number,string]>>();
 for(let groupIndex=0;groupIndex<MEMORY_RETRIEVAL_CONCEPT_GROUPS.length;groupIndex++){
  for(const alias of MEMORY_RETRIEVAL_CONCEPT_GROUPS[groupIndex]){
   for(const token of tokenize(alias.replace(/-/g,' '))){
    const keys=token.length>=5?[token,token.slice(0,5)]:[token];
    for(const key of keys){let owners=index.get(key);if(!owners){owners=[];index.set(key,owners);}owners.push([groupIndex,token] as const);}
   }
  }
 }
 return index;
})();
/**
 * Detect which concept groups a *document* expresses. The previous document-side
 * check required the exact alias token to appear verbatim, so an inflected Russian
 * memory ("интересуется") never matched its alias ("интерес") and the bilingual
 * bridge could not ground a cross-lingual query at all. Matching on the alias stem
 * makes the bridge symmetric with query-side expansion.
 */
function memoryConceptGroupsForTokens(tokens:Iterable<string>):Set<number>{
 const groups=new Set<number>();
 for(const token of tokens){
  const exact=MEMORY_CONCEPT_GROUP_INDEX.get(token);
  if(exact)for(const [groupIndex,aliasToken] of exact)if(conceptStemPrefixMatches(token,aliasToken))groups.add(groupIndex);
  if(token.length>=5){
   const stemmed=MEMORY_CONCEPT_GROUP_INDEX.get(token.slice(0,5));
   if(stemmed)for(const [groupIndex,aliasToken] of stemmed)if(conceptStemPrefixMatches(token,aliasToken))groups.add(groupIndex);
  }
 }
 return groups;
}
function fuzzyTokenCoverage(queryTokens:string[],documentTokens:Set<string>):number{
 if(!queryTokens.length||!documentTokens.size)return 0;
 let total=0;
 for(const queryToken of queryTokens){
  if(documentTokens.has(queryToken)){total++;continue;}
  if([...queryToken].length<4)continue;
  let best=0;
  for(const token of documentTokens){
   if([...token].length<4||Math.abs([...token].length-[...queryToken].length)>Math.max(2,Math.floor([...queryToken].length*.4)))continue;
   const similarity=charDiceSimilarity(queryToken,token);if(similarity>best)best=similarity;
  }
  total+=best>=.38?best:0;
 }
 return clamp(total/queryTokens.length);
}
const hashToken = fnv1a32;
function vectorize(text:string,dim=48){const v=Array(dim).fill(0);for(const tok of tokenize(text)){const h=hashToken(tok);const i=h%dim;const j=(h>>>8)%dim;v[i]+=1;v[j]-=.35;}const norm=Math.sqrt(v.reduce((a:number,x:number)=>a+x*x,0))||1;return v.map(x=>x/norm);}
const cosine = (a:number[],b:number[]) => clamp(cosineSimilarity(a,b)); // Retrieval scores are non-negative; zero similarity is not evidence.
function overlap(a:string[],b:string[]){if(!a.length||!b.length)return 0;const set=new Set(a);let hits=0;for(const x of b)if(set.has(x))hits++;return hits/Math.max(1,new Set([...a,...b]).size);}
function memoryTemperature(item:Pick<MemoryItem2,'salience'|'emotionalWeight'|'identityRelevance'|'goalRelevance'|'socialRelevance'|'predictionError'|'lastAccessAt'>,now=Date.now()){
  const age=Math.max(0,now-item.lastAccessAt);
  const recency=Math.exp(-Math.min(age,14*86400000)/(18*3600000));
  return clamp(.24*item.salience+.16*item.emotionalWeight+.18*item.identityRelevance+.16*item.goalRelevance+.10*item.socialRelevance+.10*item.predictionError+.16*recency);
}
const MEMORY_FRESHNESS_MIN_HALF_LIFE_MS=60_000;
const MEMORY_FRESHNESS_MAX_HALF_LIFE_MS=10*365*86_400_000;
function normalizeFreshnessHalfLife(value:unknown):number|null|undefined{
 if(value===undefined)return undefined;
 if(value===null)return null;
 if(typeof value!=='number'||!Number.isFinite(value)||value<=0)return undefined;
 return Math.max(MEMORY_FRESHNESS_MIN_HALF_LIFE_MS,Math.min(MEMORY_FRESHNESS_MAX_HALF_LIFE_MS,value));
}
/** Evidence freshness is independent of lastAccessAt. No horizon means durable/legacy. */
export function memoryEvidenceFreshness01(
 item:Pick<MemoryItem2,'evidenceFreshnessAt'|'observedAt'|'createdAt'|'freshnessHalfLifeMs'>,
 now=Date.now()
):number{
 const halfLife=normalizeFreshnessHalfLife(item.freshnessHalfLifeMs);
 if(halfLife==null||halfLife===undefined)return 1;
 const evidenceAt=Number(item.evidenceFreshnessAt??item.observedAt??item.createdAt);
 if(!Number.isFinite(evidenceAt))return 1;
 const at=Number.isFinite(now)?now:Date.now();
 return clamp(Math.pow(.5,Math.max(0,at-evidenceAt)/halfLife));
}
function extractEntities(text:string){return [...new Set(tokenize(text).filter(t=>t.length>=4).slice(0,12))];}
const NEGATION_TOKENS=new Set(['not','no','never','without','cannot','cant','cannot','isnt','doesnt','dont','не','нет','никогда','без','нельзя','невозможно']);
function negationSignature(text:string){const tokens=tokenize(text);let hits=0;for(const t of tokens)if(NEGATION_TOKENS.has(t))hits++;return hits%2?1:0;}
function sharedEntityCount(a:string[],b:string[]){const set=new Set(a);let n=0;for(const x of b)if(set.has(x))n++;return n;}
function hasNegationPolarityDifference(a:string,b:string){return negationSignature(a)!==negationSignature(b);}
function identifierLike(text:string){return /(?:\b[A-Z]{2,}[-_/]?[0-9]{2,}\b|\b[0-9]{3,}\b|[A-F0-9]{8,})/.test(String(text));}
function normalizeBm25(score:number,max?:number){if(score<=0)return 0;if(max!==undefined)return max>0?clamp(score/max):0;return clamp(score/(score+1));}
function bm25Score(queryTokens:string[],content:string,docCount:number,documentFrequency:Map<string,number>,itemTokenLength:Map<string,number>,totalTokenLength:number,itemId?:string){
  const tokens=tokenize(content); if(!tokens.length||!queryTokens.length||!docCount)return 0;
  const tf=new Map<string,number>(); for(const t of tokens)tf.set(t,(tf.get(t)||0)+1);
  const uniqueQ=[...new Set(queryTokens)]; const avgLen=Math.max(1,totalTokenLength/docCount); const dl=Math.max(1,itemId?itemTokenLength.get(itemId)??tokens.length:tokens.length); const k1=1.2,b=.75; let score=0;
  for(const q of uniqueQ){const f=tf.get(q)||0;if(!f)continue;const df=documentFrequency.get(q)||0;const idf=Math.log(1+(docCount-df+0.5)/(df+0.5));const denom=f+k1*(1-b+b*dl/avgLen);score+=idf*((f*(k1+1))/denom);}
  return Math.max(0,score);
}
type MemoryEncodeInput=Omit<MemoryItem2,'id'|'createdAt'|'lastAccessAt'|'retrievalCount'|'revisionHistory'|'dormant'|'semanticVector'|'temperature01'|'residencyTier'> & {id?:string};
export const defaultMemoryOS2=():MemoryOSState2=>({items:[],forgetCount:0,reconsolidations:0,quarantined:0,lastMaintenanceAt:0,semanticQueries:0,semanticHits:0,linkUpdates:0,version:7,implicitConflictCandidates:0,implicitConflictsResolved:0,staleRetrievalsAvoided:0,lastConflictScanAt:0,implicitConflictsDeferred:0,provenanceProtected:0,estimatedBytes:0,byteBudget:524288,budgetEvictions:0,budgetMisses:0,meanEvictionRegret01:0,evictionWitnesses:[],restoreIntegrityFindings:[]});
const MAX_MEMORY_REVISION_HISTORY=64;
const EPISTEMIC_STATUSES=new Set<EpistemicStatus>(['fact','belief','hypothesis','unknown','quarantined']);
function normalizeRevisionHistory(value:unknown):MemoryItem2['revisionHistory']{
 if(!Array.isArray(value))return [];
 return value.slice(0,MAX_MEMORY_REVISION_HISTORY).flatMap((row:any)=>{
  if(!row||typeof row!=='object')return [];
  const at=typeof row.at==='number'?row.at:Number.NaN;if(!Number.isFinite(at)||!EPISTEMIC_STATUSES.has(row.from)||!EPISTEMIC_STATUSES.has(row.to))return [];
  return [{at,from:row.from as EpistemicStatus,to:row.to as EpistemicStatus,reason:String(row.reason??'').slice(0,240)}];
 });
}
const MAX_BITEMPORAL_HISTORY=32;
const MEMORY_TEMPORAL_KINDS=new Set<MemoryTemporalKind>(['fact','assessment','prediction']);
function normalizeBitemporalHistory(value:unknown):MemoryBitemporalInterval[]{
 if(!Array.isArray(value))return [];
 const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:Number.NaN;
 const provenanceKinds=new Set<MemoryProvenanceClass>(['device','external','user','agent','derived','simulation','unknown']);
 return value.slice(-MAX_BITEMPORAL_HISTORY).flatMap((candidate:any)=>{
  if(!candidate||typeof candidate!=='object'||Array.isArray(candidate))return [];
  const validFromAt=finite(candidate.validFromAt),recordedFromAt=finite(candidate.recordedFromAt);
  const validUntilAt=candidate.validUntilAt==null?null:finite(candidate.validUntilAt);
  const recordedUntilAt=candidate.recordedUntilAt==null?null:finite(candidate.recordedUntilAt);
  if(!Number.isFinite(validFromAt)||!Number.isFinite(recordedFromAt)||
    (validUntilAt!==null&&(!Number.isFinite(validUntilAt)||validUntilAt<=validFromAt))||
    (recordedUntilAt!==null&&(!Number.isFinite(recordedUntilAt)||recordedUntilAt<=recordedFromAt)))return [];
  const status=EPISTEMIC_STATUSES.has(candidate.epistemicStatus)?candidate.epistemicStatus as EpistemicStatus:'unknown';
  const source=typeof candidate.source==='string'&&candidate.source.trim()?candidate.source.trim().slice(0,240):'unknown';
  const temporalKind=MEMORY_TEMPORAL_KINDS.has(candidate.temporalKind)?candidate.temporalKind as MemoryTemporalKind:(status==='fact'?'fact':'assessment');
  const freshnessValue=candidate.freshnessUntilAt==null?null:finite(candidate.freshnessUntilAt);
  const boundedStrings=(raw:unknown,maxItems:number,maxChars:number):string[]=>{
   if(!Array.isArray(raw))return [];
   return [...new Set(raw.filter((value):value is string=>typeof value==='string').map((value:string)=>value.trim().slice(0,maxChars)).filter(Boolean))].slice(0,maxItems);
  };
  const context:Record<string,string>={};
  if(candidate.context&&typeof candidate.context==='object'&&!Array.isArray(candidate.context)){
   for(const [key,value] of Object.entries(candidate.context).slice(0,24)){
    if(typeof key==='string'&&typeof value==='string'&&key.trim())context[key.trim().slice(0,96)]=value.slice(0,1000);
   }
  }
  const evidenceLineageKeys:string[]|undefined=Array.isArray(candidate.evidenceLineageKeys)
   ?(candidate.evidenceLineageKeys as unknown[]).reduce<string[]>((keys,key)=>{
     if(typeof key!=='string'||key.trim().length===0)return keys;
     const normalized=key.slice(0,256);
     if(!keys.includes(normalized))keys.push(normalized);
     return keys;
    },[]).slice(-32)
   :undefined;
  const evidenceSources:MemoryEvidenceSource[]|undefined=Array.isArray(candidate.evidenceSources)
   ?candidate.evidenceSources.slice(0,8).flatMap((row:any)=>{
     if(!row||typeof row!=='object'||Array.isArray(row))return [];
     const rowSource=typeof row.source==='string'&&row.source.trim()?row.source.trim().slice(0,240):'unknown';
     const rowClass=provenanceKinds.has(row.provenanceClass)?row.provenanceClass as MemoryProvenanceClass:'unknown';
     const observedAt=typeof row.observedAt==='number'&&Number.isFinite(row.observedAt)?row.observedAt:recordedFromAt;
     return [{
      source:rowSource,provenanceClass:rowClass,
      sourceAuthority01:typeof row.sourceAuthority01==='number'&&Number.isFinite(row.sourceAuthority01)?Math.max(0,Math.min(1,row.sourceAuthority01)):.5,
      independenceKey:typeof row.independenceKey==='string'?row.independenceKey.trim().slice(0,96)||undefined:undefined,
      observedAt,evidenceFreshnessAt:typeof row.evidenceFreshnessAt==='number'&&Number.isFinite(row.evidenceFreshnessAt)?row.evidenceFreshnessAt:observedAt,
     }];
    })
   :undefined;
  const optionalSignal=(name:string)=>typeof candidate[name]==='number'&&Number.isFinite(candidate[name])?Math.max(0,Math.min(1,candidate[name])):undefined;
  return [{
   validFromAt,validUntilAt,recordedFromAt,recordedUntilAt,
   confidence:typeof candidate.confidence==='number'&&Number.isFinite(candidate.confidence)?Math.max(0,Math.min(1,candidate.confidence)):.5,
   epistemicStatus:status,source,
   provenanceClass:provenanceKinds.has(candidate.provenanceClass)?candidate.provenanceClass as MemoryProvenanceClass:undefined,
   sourceAuthority01:typeof candidate.sourceAuthority01==='number'&&Number.isFinite(candidate.sourceAuthority01)?Math.max(0,Math.min(1,candidate.sourceAuthority01)):.5,
   evidenceFreshnessAt:finite(candidate.evidenceFreshnessAt),
   freshnessHalfLifeMs:normalizeFreshnessHalfLife(candidate.freshnessHalfLifeMs),
   freshnessUntilAt:freshnessValue===null||Number.isFinite(freshnessValue)?freshnessValue:recordedFromAt,
   evidenceLineageKeys:evidenceLineageKeys??[],evidenceSources:evidenceSources??[],
   independenceKey:typeof candidate.independenceKey==='string'?candidate.independenceKey.trim().slice(0,96)||undefined:(candidate.independenceKey===null?null:null),
   tags:boundedStrings(candidate.tags,24,120),context:Object.keys(context).length?context:null,
   entities:boundedStrings(candidate.entities,24,160),semanticLinks:boundedStrings(candidate.semanticLinks,24,160),
   temporalLinks:boundedStrings(candidate.temporalLinks,24,160),causalLinks:boundedStrings(candidate.causalLinks,24,160),
   contradictionLinks:boundedStrings(candidate.contradictionLinks,24,160),
   supersedesId:typeof candidate.supersedesId==='string'?candidate.supersedesId.slice(0,160):null,
   supersededById:typeof candidate.supersededById==='string'?candidate.supersededById.slice(0,160):null,
   salience:optionalSignal('salience'),emotionalWeight:optionalSignal('emotionalWeight'),
   identityRelevance:optionalSignal('identityRelevance'),goalRelevance:optionalSignal('goalRelevance'),
   socialRelevance:optionalSignal('socialRelevance'),predictionError:optionalSignal('predictionError'),
   dormant:candidate.dormant===true,temporalKind,
  }];
 });
}

/**
 * Restore-time revision graph reconciliation.
 * Supersession edges are authority-bearing temporal links: accept only reciprocal,
 * same-lineage, strictly forward edges. Repair a missing predecessor end from its
 * verified successor; drop ambiguous duplicate IDs and malformed edges fail-closed.
 */
type MemoryRestoreIntegrityFinding=
 | {code:'duplicate-memory-id-dropped';memoryId:string;duplicateCount:number}
 | {code:'blank-memory-id-dropped';count:number};
export interface MemoryRestoreDiagnostics {
 sourceRows:number;
 acceptedRows:number;
 duplicateIdsResolved:number;
 invalidRowsDropped:number;
 truncatedRows:number;
 capacityOverrunRows:number;
 danglingLinksPruned:number;
 identityConflictsQuarantined:number;
 contentHashMismatchesRepaired:number;
 missingContentHashesRebuilt:number;
 invalidVectorsDiscarded:number;
 invalidExpiriesClosed:number;
 factsDowngraded:number;
}
function stableMemoryJson(value:unknown):string {
 if(Array.isArray(value))return `[${value.map(stableMemoryJson).join(',')}]`;
 if(value&&typeof value==='object'){
  const row=value as Record<string,unknown>;
  return `{${Object.keys(row).filter(key=>row[key]!==undefined).sort().map(key=>`${JSON.stringify(key)}:${stableMemoryJson(row[key])}`).join(',')}}`;
 }
 const encoded=JSON.stringify(value);
 return encoded===undefined?'null':encoded;
}

function normalizeMemoryRestoreIntegrityFindings(value:unknown):MemoryRestoreIntegrityFinding[]{
 if(!Array.isArray(value))return [];
 return value.slice(-64).flatMap<MemoryRestoreIntegrityFinding>((row:any):MemoryRestoreIntegrityFinding[]=>{
  if(row?.code==='duplicate-memory-id-dropped'&&typeof row.memoryId==='string'&&row.memoryId.trim()&&Number.isSafeInteger(row.duplicateCount)&&row.duplicateCount>=2)
   return [{code:'duplicate-memory-id-dropped' as const,memoryId:row.memoryId.slice(0,180),duplicateCount:row.duplicateCount}];
  if(row?.code==='blank-memory-id-dropped'&&Number.isSafeInteger(row.count)&&row.count>=1)
   return [{code:'blank-memory-id-dropped' as const,count:Math.min(MEMORY_OS2_MAX_ITEM_CAP,row.count)}];
  return [];
 });
}
function normalizeMemoryRevisionGraph(items:MemoryItem2[],onDuplicate?:(id:string,count:number)=>void,onBlankId?:(count:number)=>void):MemoryItem2[]{
 const blankIdCount=items.filter(item=>typeof item.id!=='string'||!item.id.trim()).length;
 if(blankIdCount)onBlankId?.(blankIdCount);
 const idCounts=new Map<string,number>();
 for(const item of items){
  if(typeof item.id==='string'&&item.id.trim())idCounts.set(item.id,(idCounts.get(item.id)??0)+1);
 }
 for(const [id,count] of idCounts)if(count>1)onDuplicate?.(id,count);
 const unique=items.filter(item=>typeof item.id==='string'&&item.id.trim().length>0&&idCounts.get(item.id)===1);
 const byId=new Map(unique.map(item=>[item.id,item]));
 const mark=(item:MemoryItem2,code:string)=>{item.revisionIntegrityIssues=[...new Set([...(item.revisionIntegrityIssues??[]),code])].slice(-8);};
 const sameLineage=(a:MemoryItem2,b:MemoryItem2)=>String(a.revisionGroupId??a.id)===String(b.revisionGroupId??b.id);
 const forward=(parent:MemoryItem2,child:MemoryItem2)=>{
  const parentSequence=parent.revisionSequence;
  const childSequence=child.revisionSequence;
  const parentCreatedAt=Number(parent.createdAt);
  const childCreatedAt=Number(child.createdAt);
  const parentValidFrom=Number(parent.validFromAt??parent.createdAt);
  const childValidFrom=Number(child.validFromAt??child.createdAt);
  // Revision edges describe immutable record-creation order. recordedFromAt is
  // the start of the current bitemporal state and can advance when metadata on a
  // historical predecessor is corrected after its successor was recorded.
  // Using it here would invalidate a sound revision edge on restore.
  return parent.id!==child.id&&sameLineage(parent,child)&&
   typeof parentSequence==='number'&&Number.isSafeInteger(parentSequence)&&
   typeof childSequence==='number'&&Number.isSafeInteger(childSequence)&&
   parentSequence>=1&&childSequence>parentSequence&&
   Number.isFinite(parentCreatedAt)&&Number.isFinite(childCreatedAt)&&childCreatedAt>=parentCreatedAt&&
   Number.isFinite(parentValidFrom)&&Number.isFinite(childValidFrom);
 };
 for(const child of unique){
  const parentId=child.supersedesId;
  if(parentId){
   const parent=byId.get(parentId);
   if(!parent){
    mark(child,'dangling-supersedes-id');
    child.supersedesId=null;
   }else if(parent.supersededById!==child.id||!forward(parent,child)){
    mark(child,'invalid-supersedes-edge');
    mark(parent,'invalid-supersedes-edge');
    child.supersedesId=null;
    if(parent.supersededById===child.id)parent.supersededById=null;
   }else{
    const childValidFrom=Number(child.validFromAt??child.createdAt);
    const parentValidFrom=Number(parent.validFromAt??parent.createdAt);
    const parentValidUntil=parent.validUntilAt;
    const closedAt=Math.max(parentValidFrom,childValidFrom);
    if(Number.isFinite(closedAt)&&(parentValidUntil==null||parentValidUntil>closedAt)){
     // A backdated successor can close the valid-time interval at its start.
     parent.validUntilAt=closedAt;
    }
   }
  }
  const childId=child.supersededById;
  if(childId){
   const successor=byId.get(childId);
   if(!successor){
    mark(child,'dangling-superseded-by-id');
    child.supersededById=null;
   }else if(successor.supersedesId!==child.id||!forward(child,successor)){
    mark(child,'invalid-superseded-by-edge');
    mark(successor,'invalid-superseded-by-edge');
    child.supersededById=null;
    if(successor.supersedesId===child.id)successor.supersedesId=null;
   }else{
    const successorValidFrom=Number(successor.validFromAt??successor.createdAt);
    const childValidFrom=Number(child.validFromAt??child.createdAt);
    const childValidUntil=child.validUntilAt;
    const closedAt=Math.max(childValidFrom,successorValidFrom);
    if(Number.isFinite(closedAt)&&(childValidUntil==null||childValidUntil>closedAt)){
     child.validUntilAt=closedAt;
    }
   }
  }
 }
 return unique;
}
type MemoryEstimateShape=Pick<MemoryItem2,'content'|'tags'|'context'|'semanticLinks'|'temporalLinks'|'causalLinks'|'contradictionLinks'|'evidenceSources'|'evidenceLineageKeys'|'revisionIntegrityIssues'> & Partial<Pick<MemoryItem2,'revisionHistory'|'bitemporalHistory'|'recordedFromAt'|'recordedUntilAt'|'freshnessUntilAt'|'temporalKind'|'freshnessHalfLifeMs'>>;
const estimateMemoryBytes=(m:MemoryEstimateShape)=>Math.max(96,new TextEncoder().encode(JSON.stringify({content:m.content,tags:(m.tags?.length?m.tags:undefined),context:m.context,s:m.semanticLinks,t:m.temporalLinks,c:m.causalLinks,k:m.contradictionLinks,e:m.evidenceSources,ek:m.evidenceLineageKeys,ri:(m.revisionIntegrityIssues?.length?m.revisionIntegrityIssues:undefined),r:normalizeRevisionHistory(m.revisionHistory),bh:m.bitemporalHistory,rf:m.recordedFromAt,ru:m.recordedUntilAt,fu:m.freshnessUntilAt,fh:m.freshnessHalfLifeMs,tk:m.temporalKind})).byteLength);
const MEMORY_OS2_DEFAULT_ITEM_CAP=1600;
const MEMORY_OS2_MAX_ITEM_CAP=10_000;
const MEMORY_OS2_EMBEDDING_CACHE_CAP=1600;
const MEMORY_OS2_DEFAULT_BYTE_BUDGET=524_288;
const MEMORY_OS2_MIN_BYTE_BUDGET=16_384;
const MEMORY_OS2_MAX_BYTE_BUDGET=256*1024*1024;
const MEMORY_OS2_RESTORE_SCAN_LIMIT=100_000;
export class MemoryCapacityExhaustedError extends Error {
 constructor(required:number,available:number){super('Memory capacity exhausted: '+required+' eligible eviction(s) required, only '+available+' available.');this.name='MemoryCapacityExhaustedError';}
}
export interface MemoryRemovalReceipt { id:string; reason:string; at:number; bytes:number; }
export type MemoryTemporalMode='current'|'at'|'all';
export interface MemoryTemporalQueryOptions {
 temporalMode?:MemoryTemporalMode;
 /** World-time coordinate used by temporalMode='at'. */
 asOfAt?:number;
 /** What NK1 had recorded/known at this transaction-time coordinate. */
 knowledgeAtAt?:number;
 spatial?:MemorySpatialQuery;
}
export interface SemanticMemoryPreview { items:MemoryItem2[]; semantic:{enabled:boolean;provider:string;model:string;indexedItems:number;corpusItems:number;coverage01:number;newlyIndexed:number;fallbackReason:string|null;cacheEntries:number;requests:number;failures:number;lastLatencyMs:number;minSimilarity01?:number;topSimilarity01?:number;abstained?:boolean}; }
export interface SemanticRetrievalPerformanceOptions { maxIndexItems?:number; maxLexicalPool?:number; providerTimeoutMs?:number; minSimilarity01?:number; }
export interface SemanticIndexMaintenanceResult {
 enabled:boolean; provider:string; model:string; considered:number; indexed:number; failed:number; staleSkipped:number;
 indexedItems:number; corpusItems:number; remaining:number; waitingForRetry:number; nextRetryAt:number|null;
 lastRunAt:number; lastDurationMs:number; lastErrorCode:string|null; redactedInputs:number;
}
export class MemoryOS2{
 private state=defaultMemoryOS2();
 private readonly maxItems:number;
 /** Explicit Runtime byte-budget override; null preserves the budget saved in the canonical snapshot. */
 private readonly byteBudgetOverride:number|null;
 private lastRestoreDiagnosticsData:MemoryRestoreDiagnostics={sourceRows:0,acceptedRows:0,duplicateIdsResolved:0,invalidRowsDropped:0,truncatedRows:0,capacityOverrunRows:0,danglingLinksPruned:0,identityConflictsQuarantined:0,contentHashMismatchesRepaired:0,missingContentHashesRebuilt:0,invalidVectorsDiscarded:0,invalidExpiriesClosed:0,factsDowngraded:0};
 private readonly exactIndex=new Map<string,string>();
 private readonly itemIndex=new Map<string,MemoryItem2>();
 private readonly spatialIndex=new MemorySpatialIndex();
 private readonly contentIndex=new Map<string,string>();
 private readonly tokenCache=new Map<string,Set<string>>();
 private readonly lowerContentCache=new Map<string,string>();
 private readonly tokenIndex=new Map<string,Set<string>>();
 /** Separate bounded postings for curated tags/entities/topic metadata. */
 private readonly metadataTokenIndex=new Map<string,Set<string>>();
 /** Historical metadata postings are consulted only by transaction-time recall. */
 private readonly bitemporalMetadataTokenIndex=new Map<string,Set<string>>();
 /** Token-level character n-gram inverted index for typo/inflection-tolerant candidate discovery. */
 private readonly characterGramIndex=new Map<string,Set<string>>();
 private readonly conceptGroupIndex=new Map<number,Set<string>>();
 private readonly documentFrequency=new Map<string,number>();
 private readonly itemTokenLength=new Map<string,number>();
 private readonly revisionGroupIndex=new Map<string,Set<string>>();
 private totalTokenLength=0;
 private lastCandidateCount=0;
 /** Enabled only on isolated preview instances; never persists ranked IDs in canonical state. */
 private captureRankedChannelIds=false;
 private rankedChannelCaptureLimit=64;
 private lastRankedChannelIds:Record<string,string[]>={};
 private lastHybridDiagnostics:{bm25Enabled:boolean;bm25CandidateCount:number;bm25Max:number;rrfEnabled:boolean;identifierBias:boolean;temporalMode:MemoryTemporalMode;asOfAt:number;queryIntentMode:MemoryQueryIntent;maxQueryIntentBoost01:number;candidateSelection:'idf-coverage-fuzzy-concept-rrf-stable-id'|'idf-coverage-fuzzy-concept-metadata-rrf-stable-id';candidateSelectionLimit:number;fuzzyEnabled:boolean;fuzzyCandidateCount:number;semanticVectorUsedForRanking:boolean;semanticEmbeddingProvider:string;rrfSignals:string[];answerabilityGate:'direct-evidence-or-typed-recall-v1';rankedBeforeGate:number;groundedAfterGate:number;abstained:boolean;abstentionReason:'no-grounded-evidence'|null;partialActivations:Array<{conceptGroupIndex:number;queryTermMatches:string[];bestLexicalSupport01:number}>;spatialRequested:boolean;spatialInvalidQuery:boolean;spatialFrameId:string|null;spatialCandidateCount:number}={bm25Enabled:true,bm25CandidateCount:0,bm25Max:0,rrfEnabled:true,identifierBias:false,temporalMode:'current',asOfAt:0,queryIntentMode:'general',maxQueryIntentBoost01:0,candidateSelection:'idf-coverage-fuzzy-concept-rrf-stable-id',candidateSelectionLimit:192,fuzzyEnabled:true,fuzzyCandidateCount:0,semanticVectorUsedForRanking:false,semanticEmbeddingProvider:'none',rrfSignals:['bm25','token-coverage','character-fuzzy','entity','graph-temporal'],answerabilityGate:'direct-evidence-or-typed-recall-v1',rankedBeforeGate:0,groundedAfterGate:0,abstained:false,abstentionReason:null,partialActivations:[],spatialRequested:false,spatialInvalidQuery:false,spatialFrameId:null,spatialCandidateCount:0};
 private linkSupportCache:Map<string,number>|null=null;
 private linkSupportCacheVersion=-1;
 private readonly removalReceipts:MemoryRemovalReceipt[]=[];
 private readonly residencyGovernor=new MemoryResidencyGovernor();
 /** Derived bounded embedding index; canonical facts remain exclusively in MemoryOS2 state. */
 private readonly semanticEmbeddingIndex=new Map<string,{contentHash:string;providerId:string;vector:number[];lastUsedAt:number}>();
 /** Content-bound retry state only; no memory text is copied into a queue or retry ledger. */
 private readonly semanticEmbeddingRetry=new Map<string,{contentHash:string;attempts:number;retryAt:number}>();
 private lastSemanticIndexMaintenance={lastRunAt:0,lastDurationMs:0,lastIndexed:0,lastFailed:0,lastStaleSkipped:0,lastErrorCode:null as string|null};
 private readonly embeddingProvider:TextEmbeddingProvider|undefined;
 private readonly signalFusion:MemorySignalFusion;
 private readonly signalFusionProfile:MemoryFusionProfile;
 /** Candidate metadata recall stays opt-in until independent holdout uplift is demonstrated. */
 private readonly metadataRecallEnabled:boolean;
 private readonly adaptivePolicy=new AdaptiveMemoryPolicy();
 private activePolicy:MemoryPolicyName='balanced';
 constructor(options:{signalFusionProfile?:MemoryFusionProfile;embeddingProvider?:TextEmbeddingProvider|null;metadataRecallEnabled?:boolean;maxItems?:number;byteBudget?:number}={}){
  const environmentCapacity=Number(process.env.NK_MEMORY_MAX_ITEMS);
  const requestedCapacity=options.maxItems??(Number.isFinite(environmentCapacity)&&environmentCapacity>0?environmentCapacity:MEMORY_OS2_DEFAULT_ITEM_CAP);
  this.maxItems=Math.max(128,Math.min(MEMORY_OS2_MAX_ITEM_CAP,Math.floor(Number.isFinite(Number(requestedCapacity))?Number(requestedCapacity):MEMORY_OS2_DEFAULT_ITEM_CAP)));
  const environmentByteBudget=Number(process.env.NK_MEMORY_BYTE_BUDGET_BYTES);
  const configuredByteBudget=options.byteBudget??(Number.isFinite(environmentByteBudget)&&environmentByteBudget>0?environmentByteBudget:null);
  this.byteBudgetOverride=configuredByteBudget===null?null:Math.max(MEMORY_OS2_MIN_BYTE_BUDGET,Math.min(MEMORY_OS2_MAX_BYTE_BUDGET,Math.floor(Number.isFinite(Number(configuredByteBudget))?Number(configuredByteBudget):MEMORY_OS2_DEFAULT_BYTE_BUDGET)));
  if(this.byteBudgetOverride!==null)this.state.byteBudget=this.byteBudgetOverride;
  this.signalFusionProfile=options.signalFusionProfile??'balanced';
  this.signalFusion=new MemorySignalFusion(this.signalFusionProfile);
  this.embeddingProvider=options.embeddingProvider===null?undefined:(options.embeddingProvider??LocalEmbeddingProvider.fromEnvironment());
  this.metadataRecallEnabled=options.metadataRecallEnabled===true;
}
 embeddingConfigured(){return Boolean(this.embeddingProvider); }
  restoreDiagnostics():MemoryRestoreDiagnostics{return {...this.lastRestoreDiagnosticsData};}
  private incrementRestoreDiagnostic(counter:'contentHashMismatchesRepaired'|'missingContentHashesRebuilt'|'invalidVectorsDiscarded'|'invalidExpiriesClosed'|'factsDowngraded'){
   this.lastRestoreDiagnosticsData={...this.lastRestoreDiagnosticsData,[counter]:this.lastRestoreDiagnosticsData[counter]+1};
  }
  private normalizeRestoredMemoryRow(candidate:unknown,now:number):MemoryItem2|null{
   if(!candidate||typeof candidate!=='object'||Array.isArray(candidate))return null;
   const row=candidate as Record<string,any>;
   const id=typeof row.id==='string'?row.id.trim():'';
   const content=typeof row.content==='string'?row.content.trim():'';
   const kinds=new Set(['sensory','working','episodic','semantic','autobiographical','procedural','social','identity','dream']);
   if(!id||id.length>160||!content||content.length>32768||!kinds.has(String(row.kind)))return null;
   const finite=(value:unknown,fallback:number)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;
   const boundedStrings=(value:unknown,maxItems:number,maxChars:number)=>{
    if(!Array.isArray(value))return [];
    return [...new Set(value.filter((item):item is string=>typeof item==='string').map(item=>item.trim().slice(0,maxChars)).filter(Boolean))].slice(0,maxItems);
   };
   const createdAt=finite(row.createdAt,finite(row.observedAt,now));
   const observedAt=finite(row.observedAt,createdAt);
   const validFromAt=finite(row.validFromAt,createdAt);
   const validUntilProvided=row.validUntilAt!=null;
   const validUntilCandidate=validUntilProvided?finite(row.validUntilAt,Number.NaN):null;
   // A malformed or inverted expiry must never create an impossible valid-time window.
   const invalidValidUntil=validUntilProvided&&(
    !Number.isFinite(validUntilCandidate)||Number(validUntilCandidate)<validFromAt
   );
   const validUntilAt=invalidValidUntil?validFromAt:validUntilCandidate;
   if(invalidValidUntil)this.incrementRestoreDiagnostic('invalidExpiriesClosed');
   const recordedFromAt=finite(row.recordedFromAt,createdAt);
   const recordedUntilProvided=row.recordedUntilAt!=null;
   const recordedUntilCandidate=recordedUntilProvided?finite(row.recordedUntilAt,Number.NaN):null;
   const recordedUntilAt=recordedUntilProvided&&(!Number.isFinite(recordedUntilCandidate)||Number(recordedUntilCandidate)<=recordedFromAt)?recordedFromAt:recordedUntilCandidate;
   if(recordedUntilProvided&&recordedUntilAt===recordedFromAt)this.incrementRestoreDiagnostic('invalidExpiriesClosed');
   const freshnessCandidate=row.freshnessUntilAt==null?null:finite(row.freshnessUntilAt,Number.NaN);
   const freshnessUntilAt=freshnessCandidate===null||Number.isFinite(freshnessCandidate)?freshnessCandidate:recordedFromAt;
   if(row.freshnessUntilAt!=null&&!Number.isFinite(freshnessCandidate))this.incrementRestoreDiagnostic('invalidExpiriesClosed');
   const temporalKind=MEMORY_TEMPORAL_KINDS.has(row.temporalKind)?row.temporalKind as MemoryTemporalKind:(row.epistemicStatus==='fact'?'fact':'assessment');
   const bitemporalHistory=normalizeBitemporalHistory(row.bitemporalHistory);
   const provenanceClasses=new Set(['device','external','user','agent','derived','simulation','unknown']);
   const explicitProvenance=provenanceClasses.has(String(row.provenanceClass))?row.provenanceClass as MemoryProvenanceClass:undefined;
   const sourceIsValid=typeof row.source==='string'&&Boolean(row.source.trim());
   const source=sourceIsValid?row.source.trim().slice(0,240):'unknown';
   const provenanceClass=this.provenanceClassFor(source,explicitProvenance);
   const statusValues=new Set(['fact','belief','hypothesis','unknown','quarantined']);
   const statusIsValid=statusValues.has(String(row.epistemicStatus));
   const rawConfidence=typeof row.confidence==='number'?row.confidence:Number.NaN;
   const confidenceIsValid=Number.isFinite(rawConfidence)&&rawConfidence>=0&&rawConfidence<=1;
   const epistemicStatus=statusIsValid&&sourceIsValid&&(row.epistemicStatus!=='fact'||confidenceIsValid)
    ?row.epistemicStatus as EpistemicStatus:'unknown';
   if(row.epistemicStatus==='fact'&&(!sourceIsValid||!confidenceIsValid))this.incrementRestoreDiagnostic('factsDowngraded');
   const context:Record<string,string>={};
   if(row.context&&typeof row.context==='object'&&!Array.isArray(row.context)){
    for(const [key,value] of Object.entries(row.context).slice(0,24)){
     if(typeof key==='string'&&typeof value==='string'&&key.trim())context[key.trim().slice(0,96)]=value.slice(0,1000);
    }
   }
   const semanticVector=normalizeValidatedEmbeddingVector(row.semanticVector)??[];
   if(Array.isArray(row.semanticVector)&&row.semanticVector.length>0&&semanticVector.length===0)this.incrementRestoreDiagnostic('invalidVectorsDiscarded');
   const canonicalContentHash=memoContentHash(content);
   const storedContentHash=typeof row.contentHash==='string'?row.contentHash.trim():'';
   if(storedContentHash&&storedContentHash!==canonicalContentHash)this.incrementRestoreDiagnostic('contentHashMismatchesRepaired');
   else if(!storedContentHash)this.incrementRestoreDiagnostic('missingContentHashesRebuilt');
   const evidenceSeed={
    ...row,id,content,source,createdAt,observedAt,
    provenanceClass,
    sourceAuthority01:clamp(finite(row.sourceAuthority01,this.sourceAuthorityDefault(provenanceClass))),
    evidenceFreshnessAt:finite(row.evidenceFreshnessAt,observedAt),
    freshnessHalfLifeMs:normalizeFreshnessHalfLife(row.freshnessHalfLifeMs),
    independenceKey:typeof row.independenceKey==='string'?row.independenceKey.trim().slice(0,96):undefined,
   };
   const evidenceSources=this.normalizeEvidenceSources(evidenceSeed);
   const evidenceLineageKeys=[...new Set([
    ...boundedStrings(row.evidenceLineageKeys,32,160),
    ...evidenceSources.map(item=>this.evidenceKey(item)),
   ])].slice(-32);
   const residencyTier=(row.residencyTier==='hot'||row.residencyTier==='warm'||row.residencyTier==='cold')
    ?row.residencyTier:(semanticVector.length?'warm':'cold');
   return {
    id,content,contentHash:canonicalContentHash,
    tags:boundedStrings(row.tags,24,120),
    context:Object.keys(context).length?context:undefined,
    kind:row.kind as MemoryItem2['kind'],
    createdAt,
    lastAccessAt:finite(row.lastAccessAt,createdAt),
    salience:clamp(finite(row.salience,.5)),
    emotionalWeight:clamp(finite(row.emotionalWeight,0)),
    identityRelevance:clamp(finite(row.identityRelevance,0)),
    goalRelevance:clamp(finite(row.goalRelevance,0)),
    socialRelevance:clamp(finite(row.socialRelevance,0)),
    predictionError:clamp(finite(row.predictionError,0)),
    temperature01:clamp(finite(row.temperature01,0)),
    confidence:confidenceIsValid?clamp(rawConfidence):.5,
    epistemicStatus,
    source,
    entities:boundedStrings(row.entities,24,160).length?boundedStrings(row.entities,24,160):extractEntities(content),
    semanticLinks:boundedStrings(row.semanticLinks,24,160),
    temporalLinks:boundedStrings(row.temporalLinks,24,160),
    causalLinks:boundedStrings(row.causalLinks,24,160),
    contradictionLinks:boundedStrings(row.contradictionLinks,24,160),
    revisionHistory:normalizeRevisionHistory(row.revisionHistory),
    revisionIntegrityIssues:Array.isArray(row.revisionIntegrityIssues)?[...new Set(row.revisionIntegrityIssues.filter((item:unknown):item is string=>typeof item==='string').map((item:string)=>item.slice(0,96)))].slice(-8):[],
    validFromAt,
    validUntilAt:Number.isFinite(validUntilAt)?validUntilAt:null,
    observedAt,
    recordedFromAt,
    recordedUntilAt,
    freshnessUntilAt,
    temporalKind,
    bitemporalHistory,
    supersedesId:typeof row.supersedesId==='string'?row.supersedesId.slice(0,160):null,
    supersededById:typeof row.supersededById==='string'?row.supersededById.slice(0,160):null,
    revisionGroupId:typeof row.revisionGroupId==='string'&&row.revisionGroupId.trim()?row.revisionGroupId.trim().slice(0,160):id,
    revisionSequence:Math.max(1,Math.min(1_000_000,Math.floor(finite(row.revisionSequence,1)))),
    provenanceClass,
    sourceAuthority01:clamp(finite(row.sourceAuthority01,this.sourceAuthorityDefault(provenanceClass))),
    independenceKey:evidenceSeed.independenceKey,
    evidenceFreshnessAt:finite(row.evidenceFreshnessAt,observedAt),
    freshnessHalfLifeMs:normalizeFreshnessHalfLife(row.freshnessHalfLifeMs),
    evidenceSources,
    evidenceLineageKeys,
    dormant:row.dormant===true,
    retrievalCount:Math.max(0,Math.min(2_147_483_647,Math.floor(finite(row.retrievalCount,0)))),
    semanticVector,
    residencyTier,
   };
  }

 private validAt(item:MemoryItem2,at:number){const from=Number(item.validFromAt??item.createdAt),until=item.validUntilAt==null?Number.POSITIVE_INFINITY:Number(item.validUntilAt);return Number.isFinite(from)&&from<=at&&at<until;}
 private bitemporalVersionAt(item:MemoryItem2,validAt:number,knowledgeAtAt:number):MemoryBitemporalInterval|null{
  if(!Number.isFinite(validAt)||!Number.isFinite(knowledgeAtAt))return null;
  const versions=[...(item.bitemporalHistory??[]),this.bitemporalIntervalFor(item)];
  const matches=versions.filter(version=>
   version.validFromAt<=validAt&&validAt<(version.validUntilAt??Number.POSITIVE_INFINITY)&&
   version.recordedFromAt<=knowledgeAtAt&&knowledgeAtAt<(version.recordedUntilAt??Number.POSITIVE_INFINITY));
  matches.sort((a,b)=>b.recordedFromAt-a.recordedFromAt);
  return matches[0]??null;
 }
 private bitemporalIntervalFor(item:MemoryItem2):MemoryBitemporalInterval{
  return {
   validFromAt:Number(item.validFromAt??item.createdAt),validUntilAt:item.validUntilAt??null,
   recordedFromAt:Number(item.recordedFromAt??item.createdAt),recordedUntilAt:item.recordedUntilAt??null,
   confidence:item.confidence,epistemicStatus:item.epistemicStatus,source:item.source,
   provenanceClass:item.provenanceClass,sourceAuthority01:item.sourceAuthority01,
   evidenceFreshnessAt:item.evidenceFreshnessAt,freshnessHalfLifeMs:item.freshnessHalfLifeMs,freshnessUntilAt:item.freshnessUntilAt??null,
   evidenceLineageKeys:[...(item.evidenceLineageKeys??[])],
   evidenceSources:(item.evidenceSources??[]).map(row=>({...row})),independenceKey:item.independenceKey??null,
   tags:[...(item.tags??[])],context:item.context?{...item.context}:null,
   entities:[...(item.entities??[])],semanticLinks:[...(item.semanticLinks??[])],
   temporalLinks:[...(item.temporalLinks??[])],causalLinks:[...(item.causalLinks??[])],
   contradictionLinks:[...(item.contradictionLinks??[])],
   supersedesId:item.supersedesId??null,supersededById:item.supersededById??null,
   salience:item.salience,emotionalWeight:item.emotionalWeight,identityRelevance:item.identityRelevance,
   goalRelevance:item.goalRelevance,socialRelevance:item.socialRelevance,predictionError:item.predictionError,
   dormant:item.dormant,
   temporalKind:item.temporalKind??(item.epistemicStatus==='fact'?'fact':'assessment'),
  };
 }
 private sameBitemporalState(left:MemoryBitemporalInterval,right:MemoryBitemporalInterval):boolean{
  const payload=(row:MemoryBitemporalInterval)=>({
   confidence:row.confidence,epistemicStatus:row.epistemicStatus,source:row.source,
   provenanceClass:row.provenanceClass,sourceAuthority01:row.sourceAuthority01,
   evidenceFreshnessAt:row.evidenceFreshnessAt,freshnessHalfLifeMs:row.freshnessHalfLifeMs,freshnessUntilAt:row.freshnessUntilAt,
   evidenceLineageKeys:row.evidenceLineageKeys,evidenceSources:row.evidenceSources,
   independenceKey:row.independenceKey,tags:row.tags,context:row.context,entities:row.entities,
   semanticLinks:row.semanticLinks,temporalLinks:row.temporalLinks,causalLinks:row.causalLinks,
   contradictionLinks:row.contradictionLinks,supersedesId:row.supersedesId,supersededById:row.supersededById,
   salience:row.salience,emotionalWeight:row.emotionalWeight,identityRelevance:row.identityRelevance,
   goalRelevance:row.goalRelevance,socialRelevance:row.socialRelevance,predictionError:row.predictionError,
   dormant:row.dormant,temporalKind:row.temporalKind,
  });
  return stableMemoryJson(payload(left))===stableMemoryJson(payload(right));
 }
 private materializeBitemporalView(item:MemoryItem2,version:MemoryBitemporalInterval):MemoryItem2{
  return structuredClone({
   ...item,
   validFromAt:version.validFromAt,validUntilAt:version.validUntilAt,
   recordedFromAt:version.recordedFromAt,recordedUntilAt:version.recordedUntilAt,
   confidence:version.confidence,epistemicStatus:version.epistemicStatus,source:version.source,
   provenanceClass:version.provenanceClass??item.provenanceClass,
   sourceAuthority01:version.sourceAuthority01??item.sourceAuthority01,
   evidenceFreshnessAt:version.evidenceFreshnessAt??item.evidenceFreshnessAt,
   freshnessHalfLifeMs:version.freshnessHalfLifeMs===undefined?item.freshnessHalfLifeMs:(version.freshnessHalfLifeMs??null),
   freshnessUntilAt:version.freshnessUntilAt,evidenceLineageKeys:version.evidenceLineageKeys??item.evidenceLineageKeys,
   evidenceSources:version.evidenceSources??item.evidenceSources,independenceKey:version.independenceKey===undefined?item.independenceKey:(version.independenceKey??undefined),
   tags:version.tags??item.tags,context:version.context===undefined?item.context:(version.context??undefined),entities:version.entities??item.entities,
   semanticLinks:version.semanticLinks??item.semanticLinks,temporalLinks:version.temporalLinks??item.temporalLinks,
   causalLinks:version.causalLinks??item.causalLinks,contradictionLinks:version.contradictionLinks??item.contradictionLinks,
   supersedesId:version.supersedesId??item.supersedesId,supersededById:version.supersededById??item.supersededById,
   salience:version.salience??item.salience,emotionalWeight:version.emotionalWeight??item.emotionalWeight,
   identityRelevance:version.identityRelevance??item.identityRelevance,goalRelevance:version.goalRelevance??item.goalRelevance,
   socialRelevance:version.socialRelevance??item.socialRelevance,predictionError:version.predictionError??item.predictionError,
   dormant:version.dormant??item.dormant,temporalKind:version.temporalKind,
  });
 }
 private beginBitemporalRevision(item:MemoryItem2,recordedAt:number,previousState?:MemoryBitemporalInterval,adjustBytes=true):void{
  const beforeBytes=adjustBytes?estimateMemoryBytes(item):0;
  const previous=previousState??this.bitemporalIntervalFor(item);
  const closedPrevious={...previous,recordedUntilAt:recordedAt};
  item.bitemporalHistory=normalizeBitemporalHistory([...(item.bitemporalHistory??[]),closedPrevious]);
  item.recordedFromAt=recordedAt;
  item.recordedUntilAt=null;
  if(adjustBytes)this.state.estimatedBytes=Math.max(0,this.state.estimatedBytes-beforeBytes+estimateMemoryBytes(item));
 }
 /** Resolve ordinary writes against the active tip, even when callers retain a historical ID. */
 private currentRevisionTip(requested:MemoryItem2):MemoryItem2{
  const group=requested.revisionGroupId??requested.id;
  const chain=[...(this.revisionGroupIndex.get(group)??new Set([requested.id]))]
   .map(itemId=>this.itemIndex.get(itemId)).filter((item):item is MemoryItem2=>Boolean(item));
  return chain.filter(item=>item.validUntilAt==null).sort((a,b)=>
   Number(b.revisionSequence??1)-Number(a.revisionSequence??1)||
   Number(b.observedAt??b.createdAt)-Number(a.observedAt??a.createdAt)||
   a.id.localeCompare(b.id)
  )[0]??requested;
 }
 private resolveRevisionTip(id:string):MemoryItem2|null{
  const requested=this.itemIndex.get(String(id))??this.state.items.find(item=>item.id===String(id));
  return requested?this.currentRevisionTip(requested):null;
 }
 private preferIndexRecord(candidate:MemoryItem2,incumbent:MemoryItem2,at:number){
  const currentDelta=Number(this.validAt(candidate,at))-Number(this.validAt(incumbent,at));if(currentDelta)return currentDelta>0;
  const trustDelta=Number(candidate.epistemicStatus!=='quarantined'&&!candidate.dormant)-Number(incumbent.epistemicStatus!=='quarantined'&&!incumbent.dormant);if(trustDelta)return trustDelta>0;
  const startedDelta=Number(Number(candidate.validFromAt??candidate.createdAt)<=at)-Number(Number(incumbent.validFromAt??incumbent.createdAt)<=at);if(startedDelta)return startedDelta>0;
  const sequenceDelta=Number(candidate.revisionSequence??1)-Number(incumbent.revisionSequence??1);if(sequenceDelta)return sequenceDelta>0;
  const observedDelta=Number(candidate.observedAt??candidate.createdAt)-Number(incumbent.observedAt??incumbent.createdAt);if(observedDelta)return observedDelta>0;
  const createdDelta=Number(candidate.createdAt)-Number(incumbent.createdAt);if(createdDelta)return createdDelta>0;
  return candidate.id.localeCompare(incumbent.id)<0;
 }
 private rebuildDedupIndexesFor(item:Pick<MemoryItem2,'kind'|'source'|'content'>,at=Date.now()){
  const canonical=canonicalizeMemoryContent(item.content);
  const exactKey=`${item.kind}|${item.source}|${canonical}`;
  const contentKey=`${item.kind}|${canonical}`;
  let bestExact:MemoryItem2|undefined,bestContent:MemoryItem2|undefined;
  for(const candidate of this.state.items){
   if(candidate.kind!==item.kind||canonicalizeMemoryContent(candidate.content)!==canonical)continue;
   if(candidate.source===item.source&&(!bestExact||this.preferIndexRecord(candidate,bestExact,at)))bestExact=candidate;
   if(!bestContent||this.preferIndexRecord(candidate,bestContent,at))bestContent=candidate;
  }
  if(bestExact)this.exactIndex.set(exactKey,bestExact.id);else this.exactIndex.delete(exactKey);
  if(bestContent)this.contentIndex.set(contentKey,bestContent.id);else this.contentIndex.delete(contentKey);
 }
 /**
  * Query an isolated snapshot for diagnostics/inspection. Unlike retrieve(), this
  * method never changes live access timestamps, retrieval counts, adaptive policy,
  * memory temperature, stale counters, or retrieval diagnostics on this instance.
  */
 previewRetrieveWithDiagnostics(query:string,limit=8,goalRelevance=0,identityRelevance=0,temporalOptions:MemoryTemporalQueryOptions={}){
   const isolated=new MemoryOS2({signalFusionProfile:this.signalFusionProfile,metadataRecallEnabled:this.metadataRecallEnabled,maxItems:this.maxItems,byteBudget:this.state.byteBudget,embeddingProvider:this.embeddingProvider===undefined?null:undefined});
   isolated.restore(this.snapshot());
   const items=isolated.retrieve(query,limit,goalRelevance,identityRelevance,temporalOptions,true) as MemoryItem2[];
   return {items,diagnostics:isolated.retrievalDiagnostics(),policy:isolated.adaptivePolicyDiagnostics()};
 }
 previewRetrieve(query:string,limit=8,goalRelevance=0,identityRelevance=0,temporalOptions:MemoryTemporalQueryOptions={}){
   return this.previewRetrieveWithDiagnostics(query,limit,goalRelevance,identityRelevance,temporalOptions).items;
 }
 /**
  * Read-only ranked-channel export for independent retrieval evaluation.
  * The query runs on an isolated snapshot; only bounded memory IDs and current
  * fusion weights leave the preview. No memory text or live state is returned.
  */
 previewRetrieveWithRankedChannels(query:string,limit=8,goalRelevance=0,identityRelevance=0,temporalOptions:MemoryTemporalQueryOptions={},maxPerChannel=64){
   if(!Number.isSafeInteger(maxPerChannel)||maxPerChannel<1||maxPerChannel>192)throw new RangeError('memory-ranked-channel-preview-limit-invalid');
   if(!Number.isSafeInteger(limit)||limit<1||limit>64)throw new RangeError('memory-ranked-channel-preview-result-limit-invalid');
   const boundedChannelLimit=maxPerChannel;
   const boundedResultLimit=limit;
   const isolated=new MemoryOS2({signalFusionProfile:this.signalFusionProfile,metadataRecallEnabled:this.metadataRecallEnabled,maxItems:this.maxItems,byteBudget:this.state.byteBudget,embeddingProvider:null});
   isolated.restore(this.snapshot());
   isolated.captureRankedChannelIds=true;
   isolated.rankedChannelCaptureLimit=boundedChannelLimit;
   const items=isolated.retrieve(query,boundedResultLimit,goalRelevance,identityRelevance,temporalOptions,true) as MemoryItem2[];
   return {
    itemIds:items.map(item=>item.id),
    maxPerChannel:boundedChannelLimit,
    rankedChannels:Object.fromEntries(Object.entries(isolated.lastRankedChannelIds).map(([name,ids])=>[name,ids.slice()])),
    currentRrfK:60,
    currentRrfWeights:{bm25:1,coverage:.90,fuzzy:.60,metadata:(isolated.metadataRecallEnabled ? 0.28 : 0),entity:.42,relationship:.32},
    diagnostics:isolated.retrievalDiagnostics(),
   };
 }
 /**
  * Low-priority, bounded semantic-index maintenance. Adapts the deferred embedding-worker
  * pattern in retained Hexis MIT source `services/memory_embeddings.py` to the canonical
  * MemoryOS2 store: memory writes never wait, derived vectors are cached, failures back off,
  * and lexical recall remains available throughout.
  */
 async maintainSemanticIndexBatch(options:{maxItems?:number;providerTimeoutMs?:number;now?:number}={}):Promise<SemanticIndexMaintenanceResult>{
  const now=Number.isFinite(Number(options.now))?Number(options.now):Date.now();
  const provider=this.embeddingProvider;
  const providerDiag=provider?.diagnostics();
  const baseDiag=(enabled:boolean,code:string|null=null):SemanticIndexMaintenanceResult=>({
   enabled,provider:providerDiag?.provider??'none',model:providerDiag?.model??'',considered:0,indexed:0,failed:0,staleSkipped:0,
   indexedItems:this.semanticEmbeddingIndex.size,corpusItems:this.state.items.length,remaining:this.state.items.length,waitingForRetry:0,nextRetryAt:null,
   lastRunAt:this.lastSemanticIndexMaintenance.lastRunAt,lastDurationMs:this.lastSemanticIndexMaintenance.lastDurationMs,
   lastErrorCode:code??this.lastSemanticIndexMaintenance.lastErrorCode,redactedInputs:Number(providerDiag?.redactedInputs??0),
  });
  if(!provider)return baseDiag(false,'embedding-provider-disabled');
  const maxItems=Math.max(1,Math.min(16,Math.floor(Number.isFinite(options.maxItems)?Number(options.maxItems):8)));
  const timeoutMs=Math.max(500,Math.min(5000,Math.floor(Number.isFinite(options.providerTimeoutMs)?Number(options.providerTimeoutMs):2200)));
  const corpus=this.state.items.filter(item=>!item.dormant&&item.epistemicStatus!=='quarantined'&&Number(item.validFromAt??item.createdAt)<=now&&(item.validUntilAt==null||now<Number(item.validUntilAt)));
  const corpusById=new Map(corpus.map(item=>[item.id,item]));
  const currentVector=(item:MemoryItem2)=>{const row=this.semanticEmbeddingIndex.get(item.id);return Boolean(row&&row.providerId===provider.providerId&&row.contentHash===memoContentHash(item.content)&&row.vector.length>0);};
  for(const [id,row] of this.semanticEmbeddingIndex){const item=corpusById.get(id);if(!item||row.providerId!==provider.providerId||row.contentHash!==memoContentHash(item.content))this.semanticEmbeddingIndex.delete(id);}
  for(const [id,retry] of this.semanticEmbeddingRetry){const item=corpusById.get(id);if(!item||retry.contentHash!==memoContentHash(item.content))this.semanticEmbeddingRetry.delete(id);}
  const missing=corpus.filter(item=>!currentVector(item)).filter(item=>(this.semanticEmbeddingRetry.get(item.id)?.retryAt??0)<=now);
  const priority=(item:MemoryItem2)=>{
   const age=Math.max(0,now-Number(item.createdAt??now));
   const freshness=Math.max(0,1-Math.min(1,age/(45*86400000)));
   const retrieval=Math.min(1,Math.max(0,Number(item.retrievalCount??0))/12);
   return .38*clamp(Number(item.salience))+.22*clamp(Number(item.identityRelevance))+.16*clamp(Number(item.goalRelevance))+.14*retrieval+.10*freshness;
  };
  missing.sort((a,b)=>priority(b)-priority(a)||Number(b.createdAt)-Number(a.createdAt)||a.id.localeCompare(b.id));
  const candidates=missing.slice(0,maxItems);
  const waiting=corpus.map(item=>this.semanticEmbeddingRetry.get(item.id)).filter((row):row is {contentHash:string;attempts:number;retryAt:number}=>Boolean(row&&row.retryAt>now));
  if(!candidates.length){
   this.lastSemanticIndexMaintenance={...this.lastSemanticIndexMaintenance,lastRunAt:now,lastDurationMs:0,lastIndexed:0,lastFailed:0,lastStaleSkipped:0,lastErrorCode:null};
   const indexedItems=corpus.filter(currentVector).length;
   return {...baseDiag(true,null),indexedItems,corpusItems:corpus.length,remaining:Math.max(0,corpus.length-indexedItems),waitingForRetry:waiting.length,nextRetryAt:waiting.length?Math.min(...waiting.map(row=>row.retryAt)):null,lastRunAt:now,lastDurationMs:0,lastErrorCode:null};
  }
  const started=Date.now();let indexed=0,failed=0,staleSkipped=0;let errorCode:string|null=null;
  const failRow=(item:MemoryItem2)=>{
   const contentHash=memoContentHash(item.content);const old=this.semanticEmbeddingRetry.get(item.id);
   const attempts=Math.min(8,(old?.contentHash===contentHash?old.attempts:0)+1);
   const backoffMs=Math.min(5*60_000,3000*(2**Math.min(7,attempts-1)));
   this.semanticEmbeddingRetry.set(item.id,{contentHash,attempts,retryAt:now+backoffMs});failed++;
  };
  try{
   // The local provider enforces bounded payloads, timeout, host policy and an LRU vector cache.
   const vectors=await provider.embedBatch(candidates.map(item=>item.content),{timeoutMs});
   if(!Array.isArray(vectors)||vectors.length!==candidates.length)throw new Error('embedding-vector-count-mismatch');
   const dimensions=Number(vectors[0]?.length??0);
   for(let index=0;index<candidates.length;index++){
    const item=candidates[index],raw=vectors[index];
    if(!Array.isArray(raw)||!dimensions||dimensions>4096||raw.length!==dimensions||raw.some(value=>!Number.isFinite(Number(value)))){failRow(item);continue;}
    const clean=raw.map(Number);const norm=Math.sqrt(clean.reduce((sum,value)=>sum+value*value,0));
    if(!(norm>1e-12)){failRow(item);continue;}
    const current=this.state.items.find(row=>row.id===item.id);
    if(!current||current.dormant||current.epistemicStatus==='quarantined'||memoContentHash(current.content)!==memoContentHash(item.content)){staleSkipped++;continue;}
    this.semanticEmbeddingIndex.set(item.id,{contentHash:memoContentHash(current.content),providerId:provider.providerId,vector:clean.map(value=>value/norm),lastUsedAt:now});
    this.semanticEmbeddingRetry.delete(item.id);indexed++;
   }
   while(this.semanticEmbeddingIndex.size>Math.min(this.maxItems,MEMORY_OS2_EMBEDDING_CACHE_CAP)){
    let oldestId:string|undefined,oldestAt=Number.POSITIVE_INFINITY;
    for(const [id,row] of this.semanticEmbeddingIndex)if(row.lastUsedAt<oldestAt){oldestAt=row.lastUsedAt;oldestId=id;}
    if(!oldestId)break;this.semanticEmbeddingIndex.delete(oldestId);
   }
  }catch(error){
   for(const item of candidates)failRow(item);
   const message=String(error instanceof Error?error.message:'embedding-provider-error').toLowerCase();
   errorCode=/timeout|deadline/.test(message)?'provider-timeout':/http \d+/.test(message)?'provider-http-error':/vector|dimension|response/.test(message)?'invalid-provider-response':'provider-error';
  }
  const duration=Math.max(0,Date.now()-started);this.lastSemanticIndexMaintenance={lastRunAt:now,lastDurationMs:duration,lastIndexed:indexed,lastFailed:failed,lastStaleSkipped:staleSkipped,lastErrorCode:errorCode};
  const indexedItems=corpus.filter(currentVector).length;
  const retryRows=corpus.map(item=>this.semanticEmbeddingRetry.get(item.id)).filter((row):row is {contentHash:string;attempts:number;retryAt:number}=>Boolean(row&&row.retryAt>now));
  return {enabled:true,provider:providerDiag?.provider??'unknown',model:providerDiag?.model??'',considered:candidates.length,indexed,failed,staleSkipped,indexedItems,corpusItems:corpus.length,remaining:Math.max(0,corpus.length-indexedItems),waitingForRetry:retryRows.length,nextRetryAt:retryRows.length?Math.min(...retryRows.map(row=>row.retryAt)):null,lastRunAt:now,lastDurationMs:duration,lastErrorCode:errorCode,redactedInputs:Number(providerDiag?.redactedInputs??0)};
 }

 semanticEmbeddingMaintenanceDiagnostics():SemanticIndexMaintenanceResult{
  const providerDiag=this.embeddingProvider?.diagnostics();const now=Date.now();
  const corpus=this.state.items.filter(item=>!item.dormant&&item.epistemicStatus!=='quarantined'&&Number(item.validFromAt??item.createdAt)<=now&&(item.validUntilAt==null||now<Number(item.validUntilAt)));
  const indexed=corpus.filter(item=>{const row=this.semanticEmbeddingIndex.get(item.id);return Boolean(row&&row.providerId===this.embeddingProvider?.providerId&&row.contentHash===memoContentHash(item.content)&&row.vector.length>0);}).length;
  const pending=corpus.filter(item=>{const row=this.semanticEmbeddingIndex.get(item.id);return !row||row.providerId!==this.embeddingProvider?.providerId||row.contentHash!==memoContentHash(item.content)||!row.vector.length;});
  const retries=pending.map(item=>this.semanticEmbeddingRetry.get(item.id)).filter((row):row is {contentHash:string;attempts:number;retryAt:number}=>Boolean(row&&row.retryAt>now));
  return {enabled:Boolean(this.embeddingProvider),provider:providerDiag?.provider??'none',model:providerDiag?.model??'',considered:0,indexed:0,failed:this.lastSemanticIndexMaintenance.lastFailed,staleSkipped:this.lastSemanticIndexMaintenance.lastStaleSkipped,indexedItems:indexed,corpusItems:corpus.length,remaining:Math.max(0,corpus.length-indexed),waitingForRetry:retries.length,nextRetryAt:retries.length?Math.min(...retries.map(row=>row.retryAt)):null,lastRunAt:this.lastSemanticIndexMaintenance.lastRunAt,lastDurationMs:this.lastSemanticIndexMaintenance.lastDurationMs,lastErrorCode:this.lastSemanticIndexMaintenance.lastErrorCode,redactedInputs:Number(providerDiag?.redactedInputs??0)};
 }

 /**
  * Read-only semantic retrieval preview. It layers real local embeddings over the existing
  * canonical corpus; embeddings are a bounded derived cache, never another memory store.
  * Only a bounded number of missing rows are backfilled per call so a cold start remains
  * responsive; repeated calls progressively cover the corpus. Provider failure falls back
  * to the deterministic BM25/fuzzy/graph retrieval path.
  */
 async previewRetrieveWithEmbeddings(query:string,limit=8,goalRelevance=0,identityRelevance=0,temporalOptions:MemoryTemporalQueryOptions={},performanceOptions:SemanticRetrievalPerformanceOptions={}):Promise<SemanticMemoryPreview>{
   const safeLimit=Math.max(1,Math.min(32,Math.floor(Number.isFinite(limit)?limit:8)));
   const fallbackItems=this.previewRetrieve(query,safeLimit,goalRelevance,identityRelevance,temporalOptions);
   // A valid vector may still be unrelated. Preserve the grounded lexical path unless
   // at least one semantic candidate clears a conservative, bounded similarity floor.
   const requestedMinimum=Number(performanceOptions.minSimilarity01??0.72);
   const minSimilarity01=Number.isFinite(requestedMinimum)?Math.max(0.60,Math.min(0.95,requestedMinimum)):0.72;
   const provider=this.embeddingProvider;
   const providerDiag=provider?.diagnostics();
   if(!provider||!String(query??'').trim()){
     return {items:fallbackItems,semantic:{enabled:false,provider:providerDiag?.provider??'none',model:providerDiag?.model??'',indexedItems:0,corpusItems:this.state.items.length,coverage01:0,newlyIndexed:0,fallbackReason:!provider?'embedding-provider-disabled':'empty-query',cacheEntries:providerDiag?.cacheEntries??0,requests:providerDiag?.requests??0,failures:providerDiag?.failures??0,lastLatencyMs:providerDiag?.lastLatencyMs??0}};
   }
   const requestedAsOf=typeof temporalOptions.asOfAt==='number'&&Number.isFinite(temporalOptions.asOfAt)?temporalOptions.asOfAt:undefined;
   const requestedKnowledgeAt=typeof temporalOptions.knowledgeAtAt==='number'&&Number.isFinite(temporalOptions.knowledgeAtAt)?temporalOptions.knowledgeAtAt:undefined;
   const temporalMode=temporalOptions.temporalMode??'current';
   const now=temporalMode==='at'&&requestedAsOf!==undefined?requestedAsOf:Date.now();
   const eligibleView=(item:MemoryItem2):MemoryItem2|null=>{
    let view=item;
    if(temporalMode!=='all'&&requestedKnowledgeAt!==undefined){
     const version=this.bitemporalVersionAt(item,now,requestedKnowledgeAt);
     if(!version)return null;
     view=this.materializeBitemporalView(item,version);
    }else if(temporalMode!=='all'&&!this.validAt(item,now))return null;
    // Trust/availability is evaluated against the requested historical state,
    // not today's flags. A later quarantine or dormancy must not rewrite what NK1
    // was allowed to retrieve before that transaction-time change.
    if(view.dormant||view.epistemicStatus==='quarantined')return null;
    return view;
   };
   const eligible=(item:MemoryItem2)=>eligibleView(item)!==null;
   const corpus=this.state.items.flatMap(item=>{
    const view=eligibleView(item);
    return view?[view]:[];
   });
   const corpusById=new Map(corpus.map(item=>[item.id,item]));
   for(const [id,row] of this.semanticEmbeddingIndex){
     const current=corpusById.get(id);
     if(!current||row.providerId!==provider.providerId||row.contentHash!==memoContentHash(current.content)||!row.vector.length||row.vector.some(value=>!Number.isFinite(value)))this.semanticEmbeddingIndex.delete(id);
   }
   const lexicalPoolLimit=Math.max(8,Math.min(96,Math.floor(performanceOptions.maxLexicalPool??Math.max(24,Math.min(64,safeLimit*8)))));
   const lexicalPool=this.previewRetrieve(query,lexicalPoolLimit,goalRelevance,identityRelevance,temporalOptions).filter(eligible);
   const hasCurrentVector=(item:MemoryItem2)=>{const row=this.semanticEmbeddingIndex.get(item.id);return Boolean(row&&row.providerId===provider.providerId&&row.contentHash===memoContentHash(item.content)&&row.vector.length>0);};
   const missingSet=new Map<string,MemoryItem2>();
   // Prioritize lexical/fuzzy candidates but reserve part of a cold-start batch for
   // recent rows with different wording; otherwise the derived index can never discover
   // vocabulary-distant memories on a small per-turn budget.
   const backfillBudget=Math.max(1,Math.min(96,Math.floor(performanceOptions.maxIndexItems??96)));
   const lexicalBudget=Math.max(1,Math.min(backfillBudget,Math.ceil(backfillBudget*.7)));
   for(const item of lexicalPool){if(hasCurrentVector(item))continue;missingSet.set(item.id,item);if(missingSet.size>=lexicalBudget)break;}
   for(const item of [...corpus].sort((a,b)=>Number(b.createdAt)-Number(a.createdAt)||a.id.localeCompare(b.id))){
     if(missingSet.size>=backfillBudget)break;
     if(hasCurrentVector(item)||missingSet.has(item.id))continue;
     missingSet.set(item.id,item);
   }
   const missing=[...missingSet.values()].slice(0,backfillBudget);
   // Capture the exact text identity sent to the provider. Memory may be revised
   // while embedBatch is pending; a late vector must never be labelled with a new
   // content hash or be inserted for an evicted/invalidated record.
   const requestedMissing=missing.map(item=>({item,content:item.content,contentHash:memoContentHash(item.content)}));
   let newlyIndexed=0;
   try{
     const vectors=await provider.embedBatch([query,...requestedMissing.map(row=>row.content)],performanceOptions.providerTimeoutMs?{timeoutMs:performanceOptions.providerTimeoutMs}:undefined);
     if(!Array.isArray(vectors)||vectors.length!==requestedMissing.length+1)throw new Error('embedding-vector-count-mismatch');
     const queryVector=normalizeValidatedEmbeddingVector(vectors[0]);
     if(!queryVector)throw new Error('invalid-query-embedding-vector');
     for(let index=0;index<requestedMissing.length;index++){
       const requested=requestedMissing[index],vector=normalizeValidatedEmbeddingVector(vectors[index+1],queryVector.length);
       // A malformed candidate must never enter the derived index. The valid lexical
       // retrieval path remains available for this row and future requests.
       if(!vector)continue;
       const current=this.state.items.find(row=>row.id===requested.item.id);
       if(!current||!eligible(current)||memoContentHash(current.content)!==requested.contentHash)continue;
       this.semanticEmbeddingIndex.set(current.id,{contentHash:requested.contentHash,providerId:provider.providerId,vector,lastUsedAt:now});newlyIndexed++;
     }
     // Keep the derived vector index compact independently of the canonical memory capacity.
     while(this.semanticEmbeddingIndex.size>Math.min(this.maxItems,MEMORY_OS2_EMBEDDING_CACHE_CAP)){
       let oldestId:string|undefined,oldestAt=Number.POSITIVE_INFINITY;
       for(const [id,row] of this.semanticEmbeddingIndex)if(row.lastUsedAt<oldestAt){oldestAt=row.lastUsedAt;oldestId=id;}
       if(!oldestId)break;this.semanticEmbeddingIndex.delete(oldestId);
     }
     const lexicalRank=new Map(lexicalPool.map((item,index)=>[item.id,index]));
     const queryTokens=this.tokensFor(query);
     const queryEntities=extractEntities(query);
     const semanticRows:Array<{item:MemoryItem2;score:number;similarity:number;lexicalRank:number}> = [];
     for(const item of corpus){
       const cached=this.semanticEmbeddingIndex.get(item.id);
       if(!cached||cached.providerId!==provider.providerId||cached.contentHash!==memoContentHash(item.content)||cached.vector.length!==queryVector.length)continue;
       let dot=0,normA=0,normB=0;for(let i=0;i<queryVector.length;i++){dot+=queryVector[i]*cached.vector[i];normA+=queryVector[i]*queryVector[i];normB+=cached.vector[i]*cached.vector[i];}
       const similarity=normA&&normB?Math.max(0,Math.min(1,dot/Math.sqrt(normA*normB))):0;
       const rank=lexicalRank.get(item.id);const lexicalScore=rank===undefined?0:1-rank/Math.max(1,lexicalPool.length);
       const itemTokens=this.tokensFor(item.content);let covered=0;for(const token of queryTokens)if(itemTokens.has(token))covered++;
       const coverage=queryTokens.size?covered/queryTokens.size:0;const entity=overlap(queryEntities,item.entities);
       const temporalHint=this.signalFusion.temporalHint(query,item.validFromAt??item.createdAt,now);
       const evidenceFreshness=memoryEvidenceFreshness01(item,now);
       const score=clamp(.66*similarity+.19*lexicalScore+.06*coverage+.03*entity+.02*temporalHint+.01*clamp(item.salience)+.03*evidenceFreshness);
       cached.lastUsedAt=now;semanticRows.push({item,score,similarity,lexicalRank:rank??Number.MAX_SAFE_INTEGER});
     }
     semanticRows.sort((a,b)=>b.score-a.score||b.similarity-a.similarity||a.lexicalRank-b.lexicalRank||a.item.id.localeCompare(b.item.id));
     if(!semanticRows.length){
       const diag=provider.diagnostics();
       return {items:fallbackItems,semantic:{enabled:false,provider:diag.provider,model:diag.model,indexedItems:this.semanticEmbeddingIndex.size,corpusItems:corpus.length,coverage01:corpus.length?clamp(this.semanticEmbeddingIndex.size/corpus.length):0,newlyIndexed:0,fallbackReason:'no-valid-semantic-candidates',cacheEntries:diag.cacheEntries,requests:diag.requests,failures:diag.failures,lastLatencyMs:diag.lastLatencyMs}};
     }
     const topSimilarity01=semanticRows[0]?.similarity??0;
     const qualifiedRows=semanticRows.filter(row=>row.similarity>=minSimilarity01);
     if(!qualifiedRows.length){
       const diag=provider.diagnostics();
       return {items:fallbackItems,semantic:{enabled:false,provider:diag.provider,model:diag.model,indexedItems:this.semanticEmbeddingIndex.size,corpusItems:corpus.length,coverage01:corpus.length?clamp(this.semanticEmbeddingIndex.size/corpus.length):0,newlyIndexed,fallbackReason:'semantic-similarity-below-grounding-threshold',cacheEntries:diag.cacheEntries,requests:diag.requests,failures:diag.failures,lastLatencyMs:diag.lastLatencyMs,minSimilarity01,topSimilarity01,abstained:true}};
     }
     const rerankedRows=rerankSemanticCandidates(qualifiedRows,{limit:safeLimit,goalRelevance,identityRelevance});
     const items=rerankedRows.map(row=>structuredClone(row.item));
     const diag=provider.diagnostics();
     return {items,semantic:{enabled:true,provider:diag.provider,model:diag.model,indexedItems:this.semanticEmbeddingIndex.size,corpusItems:corpus.length,coverage01:corpus.length?clamp(this.semanticEmbeddingIndex.size/corpus.length):0,newlyIndexed,fallbackReason:null,cacheEntries:diag.cacheEntries,requests:diag.requests,failures:diag.failures,lastLatencyMs:diag.lastLatencyMs,minSimilarity01,topSimilarity01,abstained:false}};
   }catch(error){
     const diag=provider.diagnostics();
     return {items:fallbackItems,semantic:{enabled:false,provider:diag.provider,model:diag.model,indexedItems:this.semanticEmbeddingIndex.size,corpusItems:corpus.length,coverage01:corpus.length?clamp(this.semanticEmbeddingIndex.size/corpus.length):0,newlyIndexed:0,fallbackReason:String(error instanceof Error?error.message:error).slice(0,200),cacheEntries:diag.cacheEntries,requests:diag.requests,failures:diag.failures,lastLatencyMs:diag.lastLatencyMs}};
   }
 }
 restore(s:MemoryOSState2|undefined){
   const sourceItems=Array.isArray(s?.items)?s!.items:[];
   if(sourceItems.length>MEMORY_OS2_RESTORE_SCAN_LIMIT)throw new RangeError('Memory restore exceeds the safe scan limit of '+MEMORY_OS2_RESTORE_SCAN_LIMIT+' rows.');
   const boundedItems=sourceItems;
  const restoreNow=Date.now();
  const rawItems:MemoryItem2[]=[];
  let invalidRowsDropped=0;
  let blankIdRowsDropped=0;
  this.lastRestoreDiagnosticsData={sourceRows:sourceItems.length,acceptedRows:0,duplicateIdsResolved:0,invalidRowsDropped:0,truncatedRows:0,capacityOverrunRows:0,danglingLinksPruned:0,identityConflictsQuarantined:0,contentHashMismatchesRepaired:0,missingContentHashesRebuilt:0,invalidVectorsDiscarded:0,invalidExpiriesClosed:0,factsDowngraded:0};
  for(const candidate of boundedItems){
   const blankIdentity=Boolean(candidate&&typeof candidate==='object'&&!Array.isArray(candidate)&&
    (typeof (candidate as any).id!=='string'||!(candidate as any).id.trim()));
   const normalized=this.normalizeRestoredMemoryRow(candidate,restoreNow);
   if(normalized)rawItems.push(normalized);
   else if(blankIdentity)blankIdRowsDropped++;
   else invalidRowsDropped++;
  }
  this.lastRestoreDiagnosticsData={...this.lastRestoreDiagnosticsData,invalidRowsDropped};
  const legacyEstimate=rawItems.reduce((total,item)=>total+estimateMemoryBytes({
   content:item.content,tags:item.tags??[],context:item.context,
   semanticLinks:item.semanticLinks??[],temporalLinks:item.temporalLinks??[],
   causalLinks:item.causalLinks??[],contradictionLinks:item.contradictionLinks??[],
   evidenceSources:item.evidenceSources,evidenceLineageKeys:item.evidenceLineageKeys,
   revisionIntegrityIssues:item.revisionIntegrityIssues,revisionHistory:item.revisionHistory,
  }),0);
  const savedEstimate=Math.max(0,Math.floor(Number((s as any)?.estimatedBytes??legacyEstimate)));
  this.state={
   ...defaultMemoryOS2(),...(s??{}),version:7,
   implicitConflictCandidates:Math.max(0,Math.floor(Number((s as any)?.implicitConflictCandidates??0))),
   implicitConflictsResolved:Math.max(0,Math.floor(Number((s as any)?.implicitConflictsResolved??0))),
   staleRetrievalsAvoided:Math.max(0,Math.floor(Number((s as any)?.staleRetrievalsAvoided??0))),
   lastConflictScanAt:Number((s as any)?.lastConflictScanAt??0),
   implicitConflictsDeferred:Math.max(0,Math.floor(Number((s as any)?.implicitConflictsDeferred??0))),
   provenanceProtected:Math.max(0,Math.floor(Number((s as any)?.provenanceProtected??0))),
   estimatedBytes:savedEstimate,
   byteBudget:this.byteBudgetOverride??Math.max(MEMORY_OS2_MIN_BYTE_BUDGET,Math.min(MEMORY_OS2_MAX_BYTE_BUDGET,Math.floor(Number((s as any)?.byteBudget??MEMORY_OS2_DEFAULT_BYTE_BUDGET)))),
   budgetEvictions:Math.max(0,Math.floor(Number((s as any)?.budgetEvictions??0))),
   budgetMisses:Math.max(0,Math.floor(Number((s as any)?.budgetMisses??0))),
   meanEvictionRegret01:clamp(Number((s as any)?.meanEvictionRegret01??0)),
   evictionWitnesses:Array.isArray((s as any)?.evictionWitnesses)?(s as any).evictionWitnesses.slice(-256):[],
   restoreIntegrityFindings:normalizeMemoryRestoreIntegrityFindings((s as any)?.restoreIntegrityFindings),
   items:rawItems,
  };
  // Preserve the current fail-closed identity rule: every copy of a duplicate ID
  // is dropped, because choosing one would leave external references ambiguous.
  this.state.items=normalizeMemoryRevisionGraph(this.state.items,(id,count)=>{
   this.lastRestoreDiagnosticsData={...this.lastRestoreDiagnosticsData,duplicateIdsResolved:this.lastRestoreDiagnosticsData.duplicateIdsResolved+1};
   const existing=this.state.restoreIntegrityFindings.find((finding):finding is Extract<MemoryRestoreIntegrityFinding,{code:'duplicate-memory-id-dropped'}>=>finding.code==='duplicate-memory-id-dropped'&&finding.memoryId===id);
   if(existing)existing.duplicateCount=Math.max(existing.duplicateCount,count);
   else this.state.restoreIntegrityFindings=[...this.state.restoreIntegrityFindings,{code:'duplicate-memory-id-dropped' as const,memoryId:id,duplicateCount:count}].slice(-64);
  },count=>{
   const dropped=Math.max(count,blankIdRowsDropped);
   const existing=this.state.restoreIntegrityFindings.find((finding):finding is Extract<MemoryRestoreIntegrityFinding,{code:'blank-memory-id-dropped'}>=>finding.code==='blank-memory-id-dropped');
   if(existing)existing.count=Math.max(existing.count,dropped);
   else this.state.restoreIntegrityFindings=[...this.state.restoreIntegrityFindings,{code:'blank-memory-id-dropped' as const,count:dropped}].slice(-64);
  });
  if(blankIdRowsDropped>0){
   const existing=this.state.restoreIntegrityFindings.find((finding):finding is Extract<MemoryRestoreIntegrityFinding,{code:'blank-memory-id-dropped'}>=>finding.code==='blank-memory-id-dropped');
   if(existing)existing.count=Math.max(existing.count,blankIdRowsDropped);
   else this.state.restoreIntegrityFindings=[...this.state.restoreIntegrityFindings,{code:'blank-memory-id-dropped' as const,count:blankIdRowsDropped}].slice(-64);
  }
  const normalizedRows=this.state.items;
   const protectedRows=normalizedRows.filter(item=>this.isProtectedMemoryItem(item));
   const capacityOverrunRows=Math.max(0,protectedRows.length-this.maxItems);
   const retainedIds=new Set<string>();
   if(capacityOverrunRows>0){for(const item of protectedRows)retainedIds.add(item.id);}
   else{
    const protectedIds=new Set(protectedRows.map(item=>item.id));
    const slots=this.maxItems-protectedRows.length;
    const selectedUnprotected=normalizedRows.filter(item=>!protectedIds.has(item.id)).sort((a,b)=>
     this.memoryRetentionScore(b)-this.memoryRetentionScore(a)||b.lastAccessAt-a.lastAccessAt||b.createdAt-a.createdAt||a.id.localeCompare(b.id)
    ).slice(0,slots);
    for(const item of protectedRows)retainedIds.add(item.id);
    for(const item of selectedUnprotected)retainedIds.add(item.id);
   }
   this.state.items=normalizedRows.filter(item=>retainedIds.has(item.id));
   let danglingLinksPruned=0;
   const retainedCanonicalIds=new Set(this.state.items.map(item=>item.id));
   const sourceCanonicalIds=new Set(normalizedRows.map(item=>item.id));
   for(const item of this.state.items){
    // Relationship IDs may intentionally target another memory substrate. Only
    // prune IDs that existed in this restore snapshot but lost capacity selection.
    for(const field of ['semanticLinks','temporalLinks','causalLinks','contradictionLinks'] as const){
     const previous=item[field]??[];
     const next=[...new Set(previous.filter(id=>!sourceCanonicalIds.has(id)||retainedCanonicalIds.has(id)))];
     danglingLinksPruned+=previous.length-next.length;item[field]=next;
    }
    if(item.supersedesId&&sourceCanonicalIds.has(item.supersedesId)&&!retainedCanonicalIds.has(item.supersedesId)){item.supersedesId=null;danglingLinksPruned++;}
    if(item.supersededById&&sourceCanonicalIds.has(item.supersededById)&&!retainedCanonicalIds.has(item.supersededById)){item.supersededById=null;danglingLinksPruned++;}
   }
   this.lastRestoreDiagnosticsData={...this.lastRestoreDiagnosticsData,acceptedRows:this.state.items.length,truncatedRows:normalizedRows.length-this.state.items.length,capacityOverrunRows,danglingLinksPruned};
  this.state.estimatedBytes=this.state.items.reduce((total,item)=>total+estimateMemoryBytes(item),0);
  this.adaptivePolicy.restore(this.state.adaptiveMemoryPolicy);
  this.exactIndex.clear();this.contentIndex.clear();this.itemIndex.clear();this.spatialIndex.clear();this.tokenCache.clear();this.lowerContentCache.clear();this.tokenIndex.clear();this.metadataTokenIndex.clear();this.bitemporalMetadataTokenIndex.clear();this.characterGramIndex.clear();this.conceptGroupIndex.clear();this.documentFrequency.clear();this.itemTokenLength.clear();this.revisionGroupIndex.clear();this.semanticEmbeddingIndex.clear();this.semanticEmbeddingRetry.clear();this.removalReceipts.length=0;this.totalTokenLength=0;this.linkSupportCache=null;this.linkSupportCacheVersion=-1;this.lastCandidateCount=0;
  const indexAt=Date.now();
  for(const item of this.state.items){
   const exactKey=`${item.kind}|${item.source}|${canonicalizeMemoryContent(item.content)}`;
   const contentKey=`${item.kind}|${canonicalizeMemoryContent(item.content)}`;
   const previousExactId=this.exactIndex.get(exactKey),previousContentId=this.contentIndex.get(contentKey);
   const previousExact=previousExactId?this.itemIndex.get(previousExactId):undefined;
   const previousContent=previousContentId?this.itemIndex.get(previousContentId):undefined;
   this.itemIndex.set(item.id,item);
   if(!previousExact||this.preferIndexRecord(item,previousExact,indexAt))this.exactIndex.set(exactKey,item.id);
   if(!previousContent||this.preferIndexRecord(item,previousContent,indexAt))this.contentIndex.set(contentKey,item.id);
   this.indexItem(item);
  }
 }

 private tokensFor(text:string){const key=String(text);const hit=this.tokenCache.get(key);if(hit)return hit;const value=new Set(tokenize(key));if(this.tokenCache.size>=512){const first=this.tokenCache.keys().next().value as string|undefined;if(first)this.tokenCache.delete(first);}this.tokenCache.set(key,value);return value;}
 /** Curated metadata is indexed independently: it must not affect content-only BM25 statistics. */
 private metadataTokens(item:MemoryItem2):Set<string>{
  const parts:string[]=[];
  for(const value of (Array.isArray(item.tags)?item.tags:[]).slice(0,24))if(typeof value==='string'&&value.trim())parts.push(value.trim().slice(0,160));
  for(const value of (Array.isArray(item.entities)?item.entities:[]).slice(0,24))if(typeof value==='string'&&value.trim())parts.push(value.trim().slice(0,160));
  const allowedContextKeys=/^(topic|category|subject|project|domain|title|label|goal|intent|location|relationship|type|environment|language|preference|person|organization)$/i;
  for(const [key,value] of Object.entries(item.context??{}).slice(0,32))if(allowedContextKeys.test(key)&&typeof value==='string'&&value.trim())parts.push(value.trim().slice(0,160));
  return this.tokensFor(parts.join(' '));
 }
 private bitemporalMetadataTokens(item:MemoryItem2):Set<string>{
  const tokens=new Set<string>();
  for(const version of [...(item.bitemporalHistory??[]),this.bitemporalIntervalFor(item)]){
   const view={...item,tags:version.tags??[],entities:version.entities??[],context:version.context===undefined?{}:(version.context??{})} as MemoryItem2;
   for(const token of this.metadataTokens(view))tokens.add(token);
  }
  return tokens;
 }
 private reindexMetadataForItem(item:MemoryItem2):void{
  for(const index of [this.metadataTokenIndex,this.bitemporalMetadataTokenIndex]){
   for(const [token,ids] of index)if(ids.delete(item.id)&&ids.size===0)index.delete(token);
  }
  for(const token of this.metadataTokens(item)){
   let ids=this.metadataTokenIndex.get(token);if(!ids){ids=new Set<string>();this.metadataTokenIndex.set(token,ids);}ids.add(item.id);
  }
  for(const token of this.bitemporalMetadataTokens(item)){
   let ids=this.bitemporalMetadataTokenIndex.get(token);if(!ids){ids=new Set<string>();this.bitemporalMetadataTokenIndex.set(token,ids);}ids.add(item.id);
  }
 }
 private lowerFor(id:string,text:string){const hit=this.lowerContentCache.get(id);if(hit!==undefined)return hit;const value=text.toLowerCase();if(this.lowerContentCache.size>=512){const first=this.lowerContentCache.keys().next().value as string|undefined;if(first)this.lowerContentCache.delete(first);}this.lowerContentCache.set(id,value);return value;}
 private provenanceStrength(m:MemoryItem2){const authority=clamp(Number(m.sourceAuthority01??.5));const reliability=clamp(Number(m.confidence??.5));const independence=m.independenceKey?1:0;const classBonus=m.provenanceClass==='device'?1:m.provenanceClass==='external'?.92:m.provenanceClass==='user'?.86:m.provenanceClass==='agent'?.68:m.provenanceClass==='derived'?.52:m.provenanceClass==='simulation'?.28:.5;const independentWitnesses=Math.max(0,this.independentEvidenceCount(m)-1);return clamp(authority*.50+reliability*.24+independence*.06+classBonus*.10+Math.min(.10,independentWitnesses*.025));}
 private provenanceClassFor(source:string,explicit?:MemoryProvenanceClass):MemoryProvenanceClass{if(explicit&&['device','external','user','agent','derived','simulation','unknown'].includes(explicit))return explicit;const s=String(source).toLowerCase();if(s.includes('device')||s.includes('android'))return 'device';if(s.includes('external')||s.includes('api')||s.includes('os'))return 'external';if(s.includes('user'))return 'user';if(s.includes('simulation')||s.includes('synthetic'))return 'simulation';if(s.includes('agent')||s.includes('model')||s.includes('llm'))return 'agent';if(s.includes('derived'))return 'derived';return 'unknown';}
 private sourceAuthorityDefault(provenanceClass:MemoryProvenanceClass){return ({device:.95,external:.9,user:.86,agent:.68,derived:.52,simulation:.28,unknown:.5} as Record<MemoryProvenanceClass,number>)[provenanceClass]??.5;}
 private evidenceKey(evidence:Pick<MemoryEvidenceSource,'source'|'provenanceClass'|'independenceKey'>){
  const independent=String(evidence.independenceKey??'').trim().normalize('NFKC').toLowerCase();
  if(independent)return `lineage:${independent}`;
  return `source:${String(evidence.provenanceClass)}:${String(evidence.source??'').trim().normalize('NFKC').toLowerCase()}`;
 }
 private normalizeEvidenceSources(item:any):MemoryEvidenceSource[]{
  const finite=(value:unknown,fallback:number)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;
  const source=String(item?.source??'unknown').slice(0,240)||'unknown';
  const provenanceClass=this.provenanceClassFor(source,item?.provenanceClass);
  const observedAt=finite(item?.observedAt,finite(item?.createdAt,Date.now()));
  const evidenceFreshnessAt=finite(item?.evidenceFreshnessAt,observedAt);
  const primary:MemoryEvidenceSource={source,provenanceClass,sourceAuthority01:clamp(finite(item?.sourceAuthority01,this.sourceAuthorityDefault(provenanceClass))),independenceKey:item?.independenceKey==null?undefined:String(item.independenceKey).trim().slice(0,96)||undefined,observedAt,evidenceFreshnessAt};
  const raw=Array.isArray(item?.evidenceSources)?item.evidenceSources.slice(0,32):[];
  const normalizedRaw:MemoryEvidenceSource[]=raw.map((row:any)=>{
   const cls=this.provenanceClassFor(String(row?.source??source),row?.provenanceClass);
   const obs=finite(row?.observedAt,observedAt);
   return {source:String(row?.source??source).slice(0,240)||source,provenanceClass:cls,sourceAuthority01:clamp(finite(row?.sourceAuthority01,this.sourceAuthorityDefault(cls))),independenceKey:row?.independenceKey==null?undefined:String(row.independenceKey).trim().slice(0,96)||undefined,observedAt:obs,evidenceFreshnessAt:finite(row?.evidenceFreshnessAt,obs)};
  });
  // When the serialized trail already contains the primary lineage, prefer its
  // publisher-bound source label to the generic owning subsystem label.
  const hasPrimary=normalizedRaw.some(row=>this.evidenceKey(row)===this.evidenceKey(primary));
  const rows:MemoryEvidenceSource[]=[...normalizedRaw,...(hasPrimary?[]:[primary])];
  const dedup=new Map<string,MemoryEvidenceSource>();
  for(const row of rows){const key=this.evidenceKey(row);const previous=dedup.get(key);if(!previous){dedup.set(key,row);continue;}
   const useNew=row.evidenceFreshnessAt>previous.evidenceFreshnessAt || (row.evidenceFreshnessAt===previous.evidenceFreshnessAt&&row.sourceAuthority01>previous.sourceAuthority01);
   const chosen=useNew?row:previous;
   dedup.set(key,{...chosen,sourceAuthority01:Math.max(previous.sourceAuthority01,row.sourceAuthority01),observedAt:Math.max(previous.observedAt,row.observedAt),evidenceFreshnessAt:Math.max(previous.evidenceFreshnessAt,row.evidenceFreshnessAt)});
  }
  // Keep the highest-quality/freshest independent lineages within the same
  // byte-bounded canonical record. Replays of one lineage never multiply votes.
  return [...dedup.values()].sort((a,b)=>{
   const score=(x:MemoryEvidenceSource)=>x.sourceAuthority01*.65+clamp(1-Math.max(0,Date.now()-x.evidenceFreshnessAt)/(180*86400000))*.35;
   return score(b)-score(a)||b.observedAt-a.observedAt||this.evidenceKey(a).localeCompare(this.evidenceKey(b));
  }).slice(0,8);
 }
 private mergeIncomingEvidence(item:MemoryItem2,input:MemoryEncodeInput,now:number):{addedIndependentSource:boolean;independentSources:number}{
  const previous=this.normalizeEvidenceSources(item);
  const incoming=this.normalizeEvidenceSources({...input,observedAt:input.observedAt??now,evidenceFreshnessAt:input.evidenceFreshnessAt??input.observedAt??now});
  const previousSeenKeys=new Set([...(Array.isArray(item.evidenceLineageKeys)?item.evidenceLineageKeys:[]),...previous.map(e=>this.evidenceKey(e))]);
  const combined=this.normalizeEvidenceSources({...item,evidenceSources:[...previous,...incoming]});
  item.evidenceSources=combined;
  const incomingKeys=incoming.map(e=>this.evidenceKey(e));
  item.evidenceLineageKeys=[...new Set([...(item.evidenceLineageKeys??[]),...previous.map(e=>this.evidenceKey(e)),...incomingKeys])].slice(-32);
  const newKeys=incomingKeys.filter(key=>!previousSeenKeys.has(key));
  const retainedKeys=new Set(combined.map(e=>this.evidenceKey(e)));
  const addedIndependentSource=newKeys.some(key=>retainedKeys.has(key));
  return {addedIndependentSource,independentSources:combined.length};
 }
 private independentEvidenceCount(item:MemoryItem2){return this.normalizeEvidenceSources(item).length;}
 private implicitConflictSignals(newer:MemoryItem2, older:MemoryItem2){
  // Imported HMX hypotheses are unverified external claims. Text-only similarity,
  // polarity and context heuristics must not rewrite their validity or supersede a
  // local record; only explicit review or grounded evidence reconciliation may do so.
  if(newer.id===older.id||isUnverifiedHmxImportedMemory(newer)||isUnverifiedHmxImportedMemory(older))return {score:0,contextConflict:false,polarityConflict:false,entityOverlap:0,semantic:0};
  const semantic=cosine(newer.semanticVector.length?newer.semanticVector:vectorize(newer.content),older.semanticVector.length?older.semanticVector:vectorize(older.content));
  const entityOverlap=overlap(newer.entities,older.entities); const newCtx=newer.context??{}; const oldCtx=older.context??{};
  const normalizedContextValue=(value:unknown)=>String(value??'').trim().toLowerCase();
  const newSubject=normalizedContextValue(newCtx.subject),oldSubject=normalizedContextValue(oldCtx.subject);
  const newAttribute=normalizedContextValue(newCtx.attribute),oldAttribute=normalizedContextValue(oldCtx.attribute);
  // Generic context fields such as "value" are only comparable inside the
  // same subject/attribute scope. Different entities must never become one
  // revision chain merely because a shared key contains different values.
  const sameSubjectScope=newSubject===oldSubject;
  const sameAttributeScope=newAttribute===oldAttribute;
  let contextConflict=false;
  if(sameSubjectScope&&sameAttributeScope){
   for(const key of Object.keys(newCtx)){
    if(key==='subject'||key==='attribute'||!(key in oldCtx))continue;
    const nv=normalizedContextValue(newCtx[key]),ov=normalizedContextValue(oldCtx[key]);
    if(nv&&ov&&nv!==ov){contextConflict=true;break;}
   }
  }
  const polarityConflict=sharedEntityCount(newer.entities,older.entities)>=2&&hasNegationPolarityDifference(newer.content,older.content);
  const identifierShift=sameSubjectScope&&identifierLike(newer.content)!==identifierLike(older.content)&&entityOverlap>=.18;
  const score=Math.max(contextConflict&&semantic>=.55?.90:0,polarityConflict&&semantic>=.64?.82:0,identifierShift&&semantic>=.70?.76:0);
  return {score,contextConflict,polarityConflict,entityOverlap,semantic};
 }
 adjudicateImplicitConflicts(input:{limit?:number;pairBudget?:number;at?:number}={}):{candidates:number;resolved:number;at:number}{
  const at=Number(input.at??Date.now()); const newerRows=this.state.items.slice().filter(m=>m.validUntilAt==null&&m.epistemicStatus!=='quarantined').sort((a,b)=>Number(b.observedAt??b.createdAt)-Number(a.observedAt??a.createdAt)).slice(0,Math.max(8,Math.min(64,Math.floor(input.limit??32))));
  let candidates=0,resolved=0,pairs=0; const pairBudget=Math.max(16,Math.min(512,Math.floor(input.pairBudget??192)));
  const isStandaloneRevisionRecord=(item:MemoryItem2):boolean=>{
   const group=item.revisionGroupId??item.id;
   const groupSize=this.revisionGroupIndex.get(group)?.size??1;
   return !item.supersedesId&&!item.supersededById&&Number(item.revisionSequence??1)<=1&&groupSize<=1;
  };
  for(let ni=0;ni<newerRows.length&&pairs<pairBudget;ni++){
   const newer=newerRows[ni]!;
   // Heuristic adjudication only connects standalone observations. Existing
   // lineages require explicit, lineage-aware revision operations.
   if(!isStandaloneRevisionRecord(newer))continue;
   const newerAt=Number(newer.observedAt??newer.createdAt);
   for(let oi=ni+1;oi<this.state.items.length&&pairs<pairBudget;oi++){
    const older=this.state.items[oi]!;
    if(older.id===newer.id||older.validUntilAt!=null||older.epistemicStatus==='quarantined'||!isStandaloneRevisionRecord(older))continue;
    const olderAt=Number(older.observedAt??older.createdAt);
    if(!(olderAt<newerAt))continue;
    if(newer.revisionGroupId&&older.revisionGroupId&&newer.revisionGroupId===older.revisionGroupId)continue;
    pairs++;
    const signal=this.implicitConflictSignals(newer,older);
    if(signal.score<.75)continue;
    candidates++;
    const newerProv=this.provenanceStrength(newer),olderProv=this.provenanceStrength(older);
    if(olderProv-newerProv>.18){
      const recordedAt=Math.max(at,Number(newer.recordedFromAt??newer.createdAt)+1);
      this.beginBitemporalRevision(newer,recordedAt);
      this.recordRevision(newer,{at:recordedAt,from:newer.epistemicStatus,to:'quarantined',reason:'implicit-conflict-provenance-protection'});
      newer.epistemicStatus='quarantined';
      this.state.implicitConflictsDeferred++; this.state.provenanceProtected++; this.state.quarantined++;
      // One observation is adjudicated at most once per scan. Continuing here
      // could quarantine it repeatedly against unrelated older candidates.
      break;
    }
    const group=older.revisionGroupId??older.id;
    const previousNewGroup=this.revisionGroupIndex.get(newer.revisionGroupId??newer.id);
    // This adjudication is one recorded transaction that changes both ends of
    // the revision edge. Advance both records beyond their prior transaction
    // intervals; otherwise a fast pair of writes can leave the child recorded
    // before its parent and restore will reject both sides of the live edge.
    const recordedAt=Math.max(
      at,
      Number(older.recordedFromAt??older.createdAt)+1,
      Number(newer.recordedFromAt??newer.createdAt)+1,
    );
    this.beginBitemporalRevision(older,recordedAt);
    this.beginBitemporalRevision(newer,recordedAt);
    if(previousNewGroup)previousNewGroup.delete(newer.id);
    newer.revisionGroupId=group;
    newer.revisionSequence=Math.max(Number(older.revisionSequence??1)+1,Number(newer.revisionSequence??1));
    let groupSet=this.revisionGroupIndex.get(group);
    if(!groupSet){groupSet=new Set<string>();this.revisionGroupIndex.set(group,groupSet);}
    groupSet.add(older.id);groupSet.add(newer.id);
    // A revision transition must have one half-open valid-time boundary. The
    // old row closes exactly where the new row begins; otherwise a backdated
    // child is silently repaired on restore and live/loaded state diverges.
    const supersessionValidAt=Math.max(
      newerAt,
      Number(older.validFromAt??older.createdAt)+1,
      Number(newer.validFromAt??newer.createdAt),
    );
    if(Number(newer.validFromAt??newer.createdAt)<supersessionValidAt){
      const childStatus=newer.epistemicStatus;
      newer.validFromAt=supersessionValidAt;
      this.recordRevision(newer,{at:recordedAt,from:childStatus,to:childStatus,reason:'implicit-state-conflict-supersession'});
    }
    older.validUntilAt=supersessionValidAt;
    older.supersededById=newer.id;
    this.recordRevision(older,{at:recordedAt,from:older.epistemicStatus,to:older.epistemicStatus,reason:signal.contextConflict?'implicit-state-conflict-context':'implicit-state-conflict'});
    newer.supersedesId=older.id;
    const olderBytesBeforeLinks=estimateMemoryBytes(older),newerBytesBeforeLinks=estimateMemoryBytes(newer);
    older.contradictionLinks=[...new Set([...(older.contradictionLinks??[]),newer.id])].slice(0,6);
    newer.contradictionLinks=[...new Set([...(newer.contradictionLinks??[]),older.id])].slice(0,6);
    this.state.estimatedBytes=Math.max(0,this.state.estimatedBytes-olderBytesBeforeLinks-newerBytesBeforeLinks+estimateMemoryBytes(older)+estimateMemoryBytes(newer));
    this.state.implicitConflictsResolved++;this.state.reconsolidations++;resolved++;
    // A child has exactly one predecessor in a linear revision lineage. Stop
    // scanning older candidates after the first successful adjudication;
    // otherwise the next match overwrites supersedesId and leaves an orphaned
    // supersededById edge on the previously selected parent.
    break;
   }
  }
  this.state.implicitConflictCandidates+=candidates;this.state.lastConflictScanAt=at;return {candidates,resolved,at};
 }

 private buildMemoryItem(input:MemoryEncodeInput,identity:{stableId:string;contentHash:string},entities:string[],semanticVector:number[],now:number):MemoryItem2{
  const sourceIsValid=typeof input.source==='string'&&Boolean(input.source.trim());
  const source=sourceIsValid?input.source.trim().slice(0,240):'unknown';
  const confidenceIsValid=typeof input.confidence==='number'&&Number.isFinite(input.confidence)&&input.confidence>=0&&input.confidence<=1;
  const confidence=clamp(typeof input.confidence==='number'&&Number.isFinite(input.confidence)?input.confidence:.5);
  const statusIsValid=EPISTEMIC_STATUSES.has(input.epistemicStatus);
  const epistemicStatus=statusIsValid&&sourceIsValid&&(input.epistemicStatus!=='fact'||confidenceIsValid)
    ?input.epistemicStatus:'unknown';
  const validFromAt=Number.isFinite(Number(input.validFromAt))?Number(input.validFromAt):now;
  const validUntilAt=input.validUntilAt==null?null:
    (Number.isFinite(Number(input.validUntilAt))?Math.max(validFromAt,Number(input.validUntilAt)):validFromAt);
  const normalizedInput:MemoryEncodeInput={
    ...input,source,confidence,epistemicStatus,
    salience:normalizeMemorySignal(input.salience,.5),
    emotionalWeight:normalizeMemorySignal(input.emotionalWeight,0),
    identityRelevance:normalizeMemorySignal(input.identityRelevance,0),
    goalRelevance:normalizeMemorySignal(input.goalRelevance,0),
    socialRelevance:normalizeMemorySignal(input.socialRelevance,0),
    predictionError:normalizeMemorySignal(input.predictionError,0),
  };
  const provenanceClass=this.provenanceClassFor(source,input.provenanceClass);
  const defaults={device:.95,external:.9,user:.86,agent:.68,derived:.52,simulation:.28,unknown:.5} as Record<MemoryProvenanceClass,number>;
  const evidenceSources=this.normalizeEvidenceSources({...normalizedInput,sourceAuthority01:input.sourceAuthority01??defaults[provenanceClass],provenanceClass,observedAt:input.observedAt??now,evidenceFreshnessAt:input.evidenceFreshnessAt??input.observedAt??now});
  const evidenceLineageKeys=[...new Set([...(Array.isArray(input.evidenceLineageKeys)?input.evidenceLineageKeys:[]),...evidenceSources.map(row=>this.evidenceKey(row))])].slice(-32);
  return {
    ...normalizedInput,
    id:input.id??identity.stableId,
    contentHash:input.contentHash??identity.contentHash,
    entities,
    createdAt:now,lastAccessAt:now,retrievalCount:0,revisionHistory:[],dormant:false,
    semanticVector,temperature01:0,residencyTier:'hot',
    tags:mergeMemoTags([],normalizedInput.tags),
    semanticLinks:Array.isArray(input.semanticLinks)?input.semanticLinks.slice():[],
    temporalLinks:Array.isArray(input.temporalLinks)?input.temporalLinks.slice():[],
    causalLinks:Array.isArray(input.causalLinks)?input.causalLinks.slice():[],
    contradictionLinks:Array.isArray(input.contradictionLinks)?input.contradictionLinks.slice():[],
    validFromAt,validUntilAt,
    observedAt:Number.isFinite(Number(input.observedAt))?Number(input.observedAt):now,
    recordedFromAt:Number.isFinite(Number(input.recordedFromAt))?Number(input.recordedFromAt):now,
    recordedUntilAt:input.recordedUntilAt==null?null:(Number.isFinite(Number(input.recordedUntilAt))?Number(input.recordedUntilAt):now),
    freshnessUntilAt:input.freshnessUntilAt==null?null:(Number.isFinite(Number(input.freshnessUntilAt))?Number(input.freshnessUntilAt):null),
    temporalKind:input.temporalKind!==undefined&&MEMORY_TEMPORAL_KINDS.has(input.temporalKind)?input.temporalKind:(epistemicStatus==='fact'?'fact':'assessment'),
    bitemporalHistory:normalizeBitemporalHistory(input.bitemporalHistory),
    supersedesId:input.supersedesId??null,supersededById:input.supersededById??null,
    revisionGroupId:String(input.revisionGroupId??(input.id??identity.stableId)),
    revisionSequence:Number.isFinite(Number(input.revisionSequence))?Math.max(1,Math.floor(Number(input.revisionSequence))):1,
    provenanceClass,
    sourceAuthority01:clamp(Number(input.sourceAuthority01??defaults[provenanceClass]??.5)),
    independenceKey:input.independenceKey?.slice(0,96),
    evidenceFreshnessAt:Number.isFinite(Number(input.evidenceFreshnessAt))?Number(input.evidenceFreshnessAt):Number(input.observedAt??now),
    freshnessHalfLifeMs:normalizeFreshnessHalfLife(input.freshnessHalfLifeMs),
    evidenceSources,evidenceLineageKeys,
  };
 }
 encode(input:MemoryEncodeInput, options:{clone?:boolean;forceDistinct?:boolean}={}){
   const now=Date.now();
   const canonicalContent=canonicalizeMemoryContent(input.content);
   const identity=deriveMemoryIdentity(canonicalContent,input.kind,input.source);
   if(options.forceDistinct&&input.id){
     const forced=this.itemIndex.get(input.id);
     if(forced&&canonicalizeMemoryContent(forced.content)===canonicalContent)return options.clone===false?forced:structuredClone(forced);
   }
   const exactId=options.forceDistinct?undefined:this.exactIndex.get(`${input.kind}|${input.source}|${canonicalContent}`);
   const contentId=options.forceDistinct?undefined:this.contentIndex.get(`${input.kind}|${canonicalContent}`);
   const indexedCandidates=[...new Set([exactId,contentId].filter((id):id is string=>Boolean(id)))].map(id=>this.itemIndex.get(id)).filter((m):m is MemoryItem2=>Boolean(m));
   const existing=indexedCandidates.filter(m=>this.validAt(m,now)&&m.epistemicStatus!=='quarantined'&&!m.dormant).sort((a,b)=>this.preferIndexRecord(a,b,now)?-1:this.preferIndexRecord(b,a,now)?1:0)[0];
   if(existing){
    const priorBytes=estimateMemoryBytes(existing);
    const previousBitemporal=this.bitemporalIntervalFor(existing);
    const evidenceMerge=this.mergeIncomingEvidence(existing,input,now);
    if(input.freshnessHalfLifeMs!==undefined)existing.freshnessHalfLifeMs=normalizeFreshnessHalfLife(input.freshnessHalfLifeMs);
    const incomingFreshnessAt=Number(input.evidenceFreshnessAt??input.observedAt??now);
    const previousFreshnessAt=Number(existing.evidenceFreshnessAt??0);
    if(Number.isFinite(incomingFreshnessAt)&&incomingFreshnessAt>previousFreshnessAt)existing.evidenceFreshnessAt=incomingFreshnessAt;
    existing.lastAccessAt=now;
    // Omitted reconsolidation signals are neutral: never convert undefined to NaN
    // and never erase an existing salience/affect value just because a caller
    // supplied only new context or provenance.
    const incomingSalience=normalizeMemorySignal(input.salience,existing.salience);
    const incomingConfidence=normalizeMemorySignal(input.confidence,existing.confidence);
    const incomingPredictionError=normalizeMemorySignal(input.predictionError,existing.predictionError);
    existing.salience=clamp(existing.salience*.8+incomingSalience*.2);
    // A repeated import from the same source/lineage is not independent evidence
    // and must not drive confidence towards 1 by replaying the same observation.
    if(evidenceMerge.addedIndependentSource)existing.confidence=clamp(existing.confidence*.82+incomingConfidence*.18);
    existing.predictionError=clamp(existing.predictionError*.75+incomingPredictionError*.25);
    existing.temperature01=memoryTemperature(existing);
    const incomingTemperature=memoryTemperature({
      ...existing,
      salience:incomingSalience,
      emotionalWeight:normalizeMemorySignal(input.emotionalWeight,existing.emotionalWeight),
      identityRelevance:normalizeMemorySignal(input.identityRelevance,existing.identityRelevance),
      goalRelevance:normalizeMemorySignal(input.goalRelevance,existing.goalRelevance),
      socialRelevance:normalizeMemorySignal(input.socialRelevance,existing.socialRelevance),
      predictionError:incomingPredictionError,
      lastAccessAt:now,
    },now);
    existing.temperature01=clamp(existing.temperature01*.82+incomingTemperature*.18);
    existing.residencyTier='hot';
    existing.source=existing.source||input.source;
    existing.contentHash=existing.contentHash||memoContentHash(existing.content);
    existing.tags=mergeMemoTags(existing.tags,input.tags);
    this.spatialIndex.remove(existing.id);
    const incomingObservedAt=Number(input.observedAt);
    const existingObservedAt=Number(existing.observedAt??existing.createdAt);
    // Spatial coordinates are point-in-time evidence. Only a strictly newer
    // observation may move the canonical point or refresh its validity window.
    const hasNewerObservation=Number.isFinite(incomingObservedAt)&&incomingObservedAt>existingObservedAt;
    const hasSpatialObservation=Boolean(input.context&&
      typeof input.context.spatialFrameId==='string'&&
      typeof input.context.spatialX==='string'&&
      typeof input.context.spatialY==='string');
    let contextPatch=input.context;
    if(hasSpatialObservation&&!hasNewerObservation&&contextPatch){
      contextPatch={...contextPatch};
      for(const key of Object.keys(contextPatch)){
        if(key.startsWith('spatial')||key.startsWith('grounded'))delete contextPatch[key];
      }
    }
    existing.context=mergeMemoContext(existing.context,contextPatch);
    if(hasNewerObservation){
      existing.observedAt=incomingObservedAt;
      if(Number(existing.revisionSequence??1)<=1&&Object.prototype.hasOwnProperty.call(input,'validFromAt')&&Number.isFinite(input.validFromAt))existing.validFromAt=Number(input.validFromAt);
      if(Object.prototype.hasOwnProperty.call(input,'validUntilAt')){
        if(input.validUntilAt===null)existing.validUntilAt=null;
        else if(Number.isFinite(input.validUntilAt))existing.validUntilAt=Number(input.validUntilAt);
      }
    }
    this.spatialIndex.upsert(existing.id,existing.context);
    const nextBitemporal=this.bitemporalIntervalFor(existing);
    const bitemporalChanged=!this.sameBitemporalState(previousBitemporal,nextBitemporal);
    const recordedAt=bitemporalChanged?Math.max(now,Number(existing.recordedFromAt??existing.createdAt)+1):now;
    if(bitemporalChanged)this.beginBitemporalRevision(existing,recordedAt,previousBitemporal,false);
    if(bitemporalChanged)this.reindexMetadataForItem(existing);
    this.state.estimatedBytes=Math.max(0,this.state.estimatedBytes-priorBytes+estimateMemoryBytes(existing));
    if(bitemporalChanged)this.recordRevision(existing,{at:recordedAt,from:existing.epistemicStatus,to:existing.epistemicStatus,reason:'independent-evidence-reconsolidation'});
    this.state.reconsolidations++;
    this.exactIndex.set(`${existing.kind}|${existing.source}|${canonicalizeMemoryContent(existing.content)}`,existing.id);
    this.contentIndex.set(`${existing.kind}|${canonicalizeMemoryContent(existing.content)}`,existing.id);
    return options.clone===false?existing:structuredClone(existing);
   }
   const semanticVector=vectorize(input.content); const entities=[...new Set([...(input.entities??[]),...extractEntities(input.content)])];
   // If canonical content already exists only as an expired/quarantined record,
   // a fresh observation gets its own stable-in-process identity rather than
   // mutating history or overwriting the historical item's map entry.
   const requestedId=String(input.id??identity.stableId);
   const collision=this.itemIndex.has(requestedId);
   let materializedInput:MemoryEncodeInput=input;
   if(collision){
     // An explicit caller ID cannot shadow a different canonical row. Derive a
     // stable collision ID from the payload and requested ID so replay remains
     // idempotent across restarts and preserves both observations.
     if(input.id){
       const collisionSeed=canonicalContent+'\0explicit-id-collision:'+String(input.id);
       let candidate=stableMemoryId(collisionSeed,input.kind,input.source);
       let suffix=0;
       while(this.itemIndex.has(candidate)){
         const occupied=this.itemIndex.get(candidate);
         if(occupied&&canonicalizeMemoryContent(occupied.content)===canonicalContent){
           return options.clone===false?occupied:structuredClone(occupied);
         }
         suffix++;
         candidate=stableMemoryId(collisionSeed+'\0'+suffix,input.kind,input.source);
         if(suffix>64)throw new Error('Unable to allocate a unique MemoryOS2 identity after explicit ID collision.');
       }
       materializedInput={...input,id:candidate};
     }else{
       materializedInput={...input,id:stableMemoryId(canonicalContent+'\0reobserved:'+now+':'+this.state.items.length+':'+this.state.reconsolidations,input.kind,input.source)};
     }
   }
   const item=this.buildMemoryItem(materializedInput,identity,entities,semanticVector,now);
   if(collision&&!input.id&&!options.forceDistinct&&!materializedInput.revisionGroupId)item.revisionGroupId=item.id;
   item.temperature01=memoryTemperature(item,now);
   const best:Array<{x:MemoryItem2;sim:number;ent:number;rank:number}>=[];
   for(const x of this.state.items.slice(0,512)){
     if(x.dormant||x.epistemicStatus==='quarantined')continue;
     const sim=cosine(semanticVector,x.semanticVector); const ent=overlap(entities,x.entities); const rank=sim+ent*.25;
     if(sim<.50&&ent<.20)continue;
     let at=best.length; while(at>0&&best[at-1]!.rank<rank)at--;
     if(at<4)best.splice(at,0,{x,sim,ent,rank}); if(best.length>4)best.pop();
   }
   item.semanticLinks=best.filter(x=>x.sim>=.62||x.ent>=.34).map(x=>x.x.id).slice(0,4);
   const itemStart=Number(item.validFromAt??now),itemEnd=item.validUntilAt==null?Number.POSITIVE_INFINITY:Number(item.validUntilAt);
   item.temporalLinks=this.state.items.slice(0,256).filter(x=>{
     const xStart=Number(x.validFromAt??x.createdAt),xEnd=x.validUntilAt==null?Number.POSITIVE_INFINITY:Number(x.validUntilAt);
     const overlapWindow=Number.isFinite(itemStart)&&Number.isFinite(xStart)?Math.abs(itemStart-xStart)<=3*86400000||Math.max(itemStart,xStart)<=Math.min(itemEnd,xEnd):false;
     return (overlap(entities,x.entities)>=.20||best.some(b=>b.x.id===x.id&&b.sim>=.55))&&overlapWindow;
   }).slice(0,6).map(x=>x.id);
   item.causalLinks=this.state.items.slice(0,256).filter(x=>x.causalLinks.includes(item.id)).slice(0,3).map(x=>x.id);
   item.contradictionLinks=best.filter(x=>x.sim>=.64&&sharedEntityCount(entities,x.x.entities)>=2&&hasNegationPolarityDifference(item.content,x.x.content)).map(x=>x.x.id).slice(0,4);
   const requiredEvictions=Math.max(0,this.state.items.length-this.maxItems+1);
   if(requiredEvictions>0){
    const victims=this.selectCapacityVictims(requiredEvictions);
    if(victims.length!==requiredEvictions)throw new MemoryCapacityExhaustedError(requiredEvictions,victims.length);
    for(const victim of victims)if(!this.removeCanonicalItemById(victim.id,'capacity-overflow',false))throw new MemoryCapacityExhaustedError(requiredEvictions,0);
    const remainingIds=new Set(this.state.items.map(row=>row.id));
    for(const field of ['semanticLinks','temporalLinks','causalLinks','contradictionLinks'] as const)item[field]=(item[field]??[]).filter(id=>remainingIds.has(id)&&id!==item.id);
   }
   this.state.items.unshift(item as MemoryItem2);this.state.estimatedBytes+=estimateMemoryBytes(item as MemoryItem2);this.itemIndex.set(item.id,item as MemoryItem2);this.linkSupportCache=null;
   this.exactIndex.set(`${item.kind}|${item.source}|${canonicalizeMemoryContent(item.content)}`,item.id);
   this.contentIndex.set(`${item.kind}|${canonicalizeMemoryContent(item.content)}`,item.id);this.indexItem(item);this.lowerContentCache.delete(item.id);
   for(const linkedId of item.contradictionLinks??[]){
     const linked=this.itemIndex.get(linkedId);if(!linked)continue;
     const previousLinks=linked.contradictionLinks??[];
     const nextLinks=[...new Set([...previousLinks,item.id])].slice(0,6);
     const changed=nextLinks.length!==previousLinks.length||nextLinks.some((id,index)=>id!==previousLinks[index]);
     if(changed){
      const previousBytes=estimateMemoryBytes(linked);
      linked.contradictionLinks=nextLinks;
      this.state.estimatedBytes=Math.max(0,this.state.estimatedBytes-previousBytes+estimateMemoryBytes(linked));
      this.state.linkUpdates++;
     }
    }
   this.state.linkUpdates+=item.semanticLinks.length+item.temporalLinks.length;
   if(item.epistemicStatus==='quarantined')this.state.quarantined++;return options.clone===false?(item as MemoryItem2):structuredClone(item as MemoryItem2);
 }
 retrieve(query:string,limit=8,goalRelevance=0,identityRelevance=0,temporalOptions:MemoryTemporalQueryOptions={},clone=true){
   const qTokens=this.tokensFor(query);
   const conceptQuery=expandMemoryQueryConcepts(qTokens);
   const queryEntities=extractEntities(query);
   const spatialRequested=temporalOptions.spatial!==undefined;
   const spatialQuery=spatialRequested?normalizeMemorySpatialQuery(temporalOptions.spatial):null;
   const spatialHits=spatialQuery?this.spatialIndex.query(spatialQuery,64):[];
   const spatialHitById=new Map(spatialHits.map(hit=>[hit.id,hit]));
   this.state.semanticQueries++;
   const wallClockNow=Date.now();
   const requestedAsOf=typeof temporalOptions.asOfAt==='number'&&Number.isFinite(temporalOptions.asOfAt)?temporalOptions.asOfAt:undefined;
   const requestedKnowledgeAt=typeof temporalOptions.knowledgeAtAt==='number'&&Number.isFinite(temporalOptions.knowledgeAtAt)?temporalOptions.knowledgeAtAt:undefined;
   const temporalMode:MemoryTemporalMode=temporalOptions.temporalMode??'current';
   // A point-in-time hint must not rewind ordinary/current retrieval. Only the
   // explicit `at` mode opts into historical time; `all` remains an archive view.
   const now=temporalMode==='at'&&requestedAsOf!==undefined?requestedAsOf:wallClockNow;
   const isValidAt=(m:MemoryItem2,at:number)=>{const from=Number(m.validFromAt??m.createdAt),until=m.validUntilAt==null?Number.POSITIVE_INFINITY:Number(m.validUntilAt);return from<=at&&at<until;};
   const queryLower=query.toLowerCase();
   const queryIntentMode=detectMemoryQueryIntent(query);
   // Context belongs to the current query, not a lifetime counter. Using
   // linkUpdates/semanticQueries here made unrelated questions drift into causal
   // or temporal policy buckets after enough ordinary retrievals.
   const contextCausal=(queryIntentMode==='causal'||/\b(why|cause|causal|because|reason|effect|consequence)\b/iu.test(query)||/(причин|почему|следств)/iu.test(query))?1:0;
   const contextTemporal=(temporalMode!=='current'||queryIntentMode==='episodic'||/\b(today|now|yesterday|recent|recently|last|earlier|week|month|year)\b/iu.test(query)||/(сегодня|сейчас|вчера|недав|послед|раньше|недел|месяц|год)/iu.test(query))?1:0;
   this.activePolicy=this.adaptivePolicy.choose({pressure01:clamp(this.state.items.length/this.maxItems),goal01:clamp(goalRelevance),causal01:contextCausal,temporal01:contextTemporal,mobile:true},now);
   if(this.linkSupportCacheVersion!==this.state.linkUpdates||!this.linkSupportCache){
     const support=new Map<string,number>();
     for(const source of this.state.items){
       for(const linkedId of source.semanticLinks.slice(0,8)) support.set(linkedId,(support.get(linkedId)||0)+source.salience/6);
       for(const linkedId of source.causalLinks.slice(0,8)) support.set(linkedId,(support.get(linkedId)||0)+source.predictionError/5);
     }
     this.linkSupportCache=support;this.linkSupportCacheVersion=this.state.linkUpdates;
   }
   const linkSupport=this.linkSupportCache;
   const rows:Array<{m:MemoryItem2;canonical:MemoryItem2;score:number;bm25:number;entity:number;lexical:number}> = [];
   // Candidate truncation must not depend on the insertion order of the snapshot.
   // Accumulate inverse-document-frequency support across all unique query terms, then
   // select a bounded deterministic top set. The old first-192 walk could omit relevant
   // memories solely because their row happened to be later in an imported snapshot.
   const candidatePriority=new Map<string,{idfSupport:number;matchedTerms:number;fuzzySupport:number;fuzzyMatches:number;metadataSupport:number;metadataMatches:number;conceptSupport:number;conceptMatches:number}>();
   const priorityFor=(id:string)=>{const prior=candidatePriority.get(id)??{idfSupport:0,matchedTerms:0,fuzzySupport:0,fuzzyMatches:0,metadataSupport:0,metadataMatches:0,conceptSupport:0,conceptMatches:0};candidatePriority.set(id,prior);return prior;};
   const corpusSize=Math.max(1,this.state.items.length);
   const idfFor=(token:string)=>{const df=this.documentFrequency.get(token)??0;return Math.log(1+(corpusSize-df+.5)/(df+.5));};
   for(const token of qTokens){
     const ids=this.tokenIndex.get(token);
     const idf=idfFor(token);
     if(ids)for(const id of ids){const priority=priorityFor(id);priority.idfSupport+=idf;priority.matchedTerms++;}
     if(this.metadataRecallEnabled){
       const metadataIndex=requestedKnowledgeAt!==undefined&&temporalMode!=='all'?this.bitemporalMetadataTokenIndex:this.metadataTokenIndex;
       const metadataIds=metadataIndex.get(token);
       if(metadataIds){const support=idf*.42;for(const id of metadataIds){const priority=priorityFor(id);priority.metadataSupport+=support;priority.metadataMatches++;}}
     }
     // Fuzzy discovery only runs for meaningful token lengths. Candidate terms
     // come from shared character n-grams, not a full corpus scan. This lets
     // spelling variants and inflected forms enter the bounded retrieval pool.
     if([...token].length<4)continue;
     const grams=charTrigrams(token);const voteCounts=new Map<string,number>();
     for(const gram of grams)for(const candidateToken of this.characterGramIndex.get(gram)??[]){
       if(candidateToken===token||Math.abs([...candidateToken].length-[...token].length)>Math.max(2,Math.floor([...token].length*.4)))continue;
       voteCounts.set(candidateToken,(voteCounts.get(candidateToken)??0)+1);
     }
     const fuzzyTerms=[...voteCounts.entries()].map(([candidateToken,votes])=>({token:candidateToken,similarity:charDiceSimilarity(token,candidateToken),votes}))
       .filter(row=>row.similarity>=.38)
       .sort((a,b)=>b.similarity-a.similarity||b.votes-a.votes||(this.documentFrequency.get(a.token)??0)-(this.documentFrequency.get(b.token)??0)||a.token.localeCompare(b.token))
       .slice(0,8);
     for(const fuzzyTerm of fuzzyTerms){
       const fuzzyIds=this.tokenIndex.get(fuzzyTerm.token);if(!fuzzyIds)continue;
       const support=fuzzyTerm.similarity*idfFor(fuzzyTerm.token)*.72;
       for(const id of fuzzyIds){const priority=priorityFor(id);priority.fuzzySupport+=support;priority.fuzzyMatches++;}
     }
   }
   const queryPhrase=queryLower.trim();
   // Bilingual concept aliases can discover a memory whose wording differs from the
   // query (e.g. "why did it fail" → a note phrased as a "failure cause"). These hits
   // receive only 34% lexical support and remain subordinate to direct token/fuzzy hits.
   for(const [token,weight] of conceptQuery.weights){
     if(weight>=1)continue;
     const ids=this.tokenIndex.get(token);if(!ids)continue;
     const support=idfFor(token)*weight;
     for(const id of ids){const priority=priorityFor(id);priority.idfSupport+=support;priority.matchedTerms+=weight*.25;}
   }
   // Concept-group postings: a memory expressing an active query concept is a
   // candidate even when it shares no literal token (the cross-lingual case). The
   // support stays below direct evidence so the bridge only breaks lexical ties.
   for(const groupIndex of conceptQuery.groups){
     const ids=this.conceptGroupIndex.get(groupIndex);if(!ids)continue;
     for(const id of ids){const priority=priorityFor(id);priority.conceptSupport+=.9;priority.conceptMatches++;}
   }
   const rankedSeedIds=[...candidatePriority.entries()].map(([id,priority])=>{
     const item=this.itemIndex.get(id);
     if(!item)return {id,score:priority.idfSupport+priority.fuzzySupport,matchedTerms:priority.matchedTerms,fuzzyMatches:priority.fuzzyMatches,exactPhrase:0,validAt:0,lastAccessAt:0,salience:0,createdAt:0,revisionSequence:0};
     const exactPhrase=queryPhrase.length>=4&&this.lowerFor(id,item.content).includes(queryPhrase)?1:0;
     const validAt=temporalMode==='all'||isValidAt(item,now)?1:0;
     // A tiny lexical coverage/phrase term breaks high-fanout ties without letting
     // recency overpower a genuinely rarer query match.
     const score=priority.idfSupport+priority.fuzzySupport*.70+priority.metadataSupport*.72+priority.conceptSupport*.30+exactPhrase*.65+Math.min(priority.matchedTerms,8)*.035;
     return {id,score,matchedTerms:priority.matchedTerms,fuzzyMatches:priority.fuzzyMatches,exactPhrase,validAt,lastAccessAt:Number(item.lastAccessAt??0),salience:clamp(Number(item.salience??0)),createdAt:Number(item.observedAt??item.createdAt??0),revisionSequence:Number(item.revisionSequence??1)};
   }).sort((a,b)=>b.score-a.score||b.matchedTerms-a.matchedTerms||b.fuzzyMatches-a.fuzzyMatches||b.exactPhrase-a.exactPhrase||b.validAt-a.validAt||b.revisionSequence-a.revisionSequence||b.lastAccessAt-a.lastAccessAt||b.salience-a.salience||b.createdAt-a.createdAt||a.id.localeCompare(b.id)).slice(0,spatialQuery?128:192).map(row=>row.id);
   const candidateIds=new Set<string>(rankedSeedIds);
   // Reserve at most 64 slots for explicit spatial evidence while preserving the
   // global 192-candidate ceiling and ordinary lexical candidate ordering.
   for(const hit of spatialHits){if(candidateIds.size>=192)break;candidateIds.add(hit.id);}
   if(candidateIds.size<96){
     // Preserve the prior recent-memory fallback intent, but use explicit fields and ID
     // as stable tie-breaks instead of relying on serialized array order.
     const fallback=[...this.state.items].sort((a,b)=>Number(b.createdAt)-Number(a.createdAt)||a.id.localeCompare(b.id));
     for(const m of fallback.slice(0,128)){candidateIds.add(m.id);if(candidateIds.size>=192)break;}
   }
   // Revision-aware recall: a lexical hit on one revision should be able to
   // surface the rest of the bounded revision chain before temporal filtering.
   // This prevents a renamed/corrected fact from becoming unreachable only
   // because its newest wording changed.
   for(const seedId of [...candidateIds].slice(0,96)){
     const seed=this.itemIndex.get(seedId);
     if(!seed)continue;
     const group=seed.revisionGroupId??seed.id;
     const revisionIds=this.revisionGroupIndex.get(group);
     const orderedRevisionIds=[...(revisionIds??[])].sort((a,b)=>{
       const left=this.itemIndex.get(a),right=this.itemIndex.get(b);
       return Number(right?.revisionSequence??1)-Number(left?.revisionSequence??1)||Number(right?.createdAt??0)-Number(left?.createdAt??0)||a.localeCompare(b);
     });
     for(const revisionId of orderedRevisionIds){
       // Check before insertion: checking after .add() allowed a 192-item seed
       // pool to grow to 193 before the loop broke.
       if(candidateIds.size>=192)break;
       candidateIds.add(revisionId);
     }
     if(candidateIds.size>=192)break;
   }
   // Native graph-memory adaptation: existing semantic/causal links expand recall
   // without introducing a separate graph database. Only one bounded hop is
   // traversed so mobile candidate growth remains predictable.
   const graphSeeds=[...candidateIds].slice(0,96);
   for(const seedId of graphSeeds){
     const seed=this.itemIndex.get(seedId);
     if(!seed)continue;
     for(const linkedId of [...(seed.semanticLinks??[]),...(seed.causalLinks??[])].slice(0,6)){
       // The graph expansion shares the same strict bound as lexical/revision
       // discovery; never insert the over-budget item before testing the cap.
       if(candidateIds.size>=192)break;
       candidateIds.add(linkedId);
     }
     if(candidateIds.size>=192)break;
   }
   if(candidateIds.size>192)throw new Error(`memory retrieval candidate budget exceeded: ${candidateIds.size}/192`);
   this.lastCandidateCount=candidateIds.size;
   const identifierBias=identifierLike(query);
   const rawRows:Array<{m:MemoryItem2;canonical:MemoryItem2;bm25:number;entity:number;lexical:number;coverage:number;fuzzy:number;metadata:number;conceptCoverage:number;temporal:number;causal:number;identity:number;goal:number;recency:number;evidenceFreshness:number;spatial:number;spatialDistance:number|null}> = [];
   for(const id of candidateIds){
     const canonical=this.itemIndex.get(id);
     if(!canonical)continue;
     let m=canonical;
     if(requestedKnowledgeAt!==undefined&&temporalMode!=='all'){
      const version=this.bitemporalVersionAt(canonical,now,requestedKnowledgeAt);
      if(!version){this.state.staleRetrievalsAvoided++;continue;}
      m=this.materializeBitemporalView(canonical,version);
     }else{
      if(canonical.dormant||canonical.epistemicStatus==='quarantined')continue;
      if(temporalMode!=='all'&&((canonical.validUntilAt!=null&&Number(canonical.validUntilAt)<=now)||(canonical.supersededById!=null&&canonical.validUntilAt==null))){this.state.staleRetrievalsAvoided++;continue;}
      if(temporalMode!=='all'&&!isValidAt(canonical,now))continue;
     }
     if(m.dormant||m.epistemicStatus==='quarantined')continue;
     const temporalValid=temporalMode==='all'||requestedKnowledgeAt!==undefined?true:isValidAt(m,now);
     m.temperature01=memoryTemperature(m,now);
     const lexicalTokens=this.tokensFor(m.content);
     const metadataTokens=this.metadataRecallEnabled?this.metadataTokens(m):new Set<string>();
     const exact=this.lowerFor(m.id,m.content).includes(queryLower)?1:0;
     const queryTokenArray=[...qTokens];
     const metadata=this.metadataRecallEnabled&&queryTokenArray.length?queryTokenArray.filter(token=>metadataTokens.has(token)).length/queryTokenArray.length:0;
     const coverage=queryTokenArray.length?queryTokenArray.filter(token=>lexicalTokens.has(token)).length/queryTokenArray.length:0;
     const fuzzy=fuzzyTokenCoverage(queryTokenArray,lexicalTokens);
     const bm25=bm25Score(queryTokenArray,m.content,this.state.items.length,this.documentFrequency,this.itemTokenLength,this.totalTokenLength,m.id);
     const lexical=clamp(.24*coverage+.14*exact+.42*normalizeBm25(bm25)+.20*fuzzy);
     const entity=overlap(queryEntities,m.entities);
     const conceptCoverage=conceptGroupCoverage(conceptQuery.groups,lexicalTokens);
     const spatialHit=spatialHitById.get(m.id);
     const spatial=spatialHit?spatialHit.relevance01:0;
     const spatialDistance=spatialHit?.distance??null;
     const recency=clamp(1-(now-m.lastAccessAt)/(1000*60*60*24*21));
     const evidenceFreshness=memoryEvidenceFreshness01(m,now);
     const causal=clamp(linkSupport?.get(m.id)||0);
     const temporalBase=this.signalFusion.temporalHint(query,m.validFromAt??m.createdAt,now); const validity=temporalMode==='all'?1:(isValidAt(m,now)?1:0); const temporal=clamp(.72*validity+.28*temporalBase);
     const identity=clamp(m.identityRelevance*clamp(identityRelevance));
     const goal=clamp(m.goalRelevance*clamp(goalRelevance));
     rawRows.push({m,canonical,bm25,entity,lexical,coverage,fuzzy,metadata,conceptCoverage,temporal,causal,identity,goal,recency,evidenceFreshness,spatial,spatialDistance});
   }
   const rrfK=60;
   const rankBy=(score:(row:typeof rawRows[number])=>number)=>new Map(rawRows.filter(row=>score(row)>0).sort((a,b)=>score(b)-score(a)||a.m.id.localeCompare(b.m.id)).map((row,index)=>[row.m.id,index+1]));
   const bm25Rank=rankBy(row=>row.bm25);
   const coverageRank=rankBy(row=>row.coverage+(row.lexical>=.95?.25:0));
   const fuzzyRank=rankBy(row=>row.fuzzy);
   const entityRank=rankBy(row=>row.entity);
   const relationshipRank=rankBy(row=>row.causal*.65+(contextTemporal>.55?row.temporal*.25:0)+row.m.semanticLinks.length*.015+row.m.causalLinks.length*.025);
   // Reciprocal-rank fusion combines partially independent retrieval signals.
   // The hashed token vector is intentionally not a ranking channel: it is not
   // a semantic embedding and was largely duplicating the lexical projection.
   const metadataRank=rankBy(row=>row.metadata);
   const rrfWeights={bm25:1,coverage:.90,fuzzy:.60,metadata:(this.metadataRecallEnabled ? .28 : 0),entity:.42,relationship:.32};
   const maxRrf=Object.values(rrfWeights).reduce((sum,weight)=>sum+weight/(rrfK+1),0);
   const maxBm25=Math.max(0,...rawRows.map(x=>x.bm25));
   const fuzzyCandidateIds=new Set<string>([...candidatePriority.entries()].filter(([,priority])=>priority.fuzzyMatches>0).map(([id])=>id));
   const rawRowsById=new Map(rawRows.map(row=>[row.m.id,row]));
   const topRows=rawRows.map(row=>{
     const rrfNorm=clamp((rrfWeights.bm25/(rrfK+(bm25Rank.get(row.m.id)??rawRows.length+1))+rrfWeights.coverage/(rrfK+(coverageRank.get(row.m.id)??rawRows.length+1))+rrfWeights.fuzzy/(rrfK+(fuzzyRank.get(row.m.id)??rawRows.length+1))+rrfWeights.metadata/(rrfK+(metadataRank.get(row.m.id)??rawRows.length+1))+rrfWeights.entity/(rrfK+(entityRank.get(row.m.id)??rawRows.length+1))+rrfWeights.relationship/(rrfK+(relationshipRank.get(row.m.id)??rawRows.length+1)))/maxRrf);
     const bm25Norm=maxBm25>0?normalizeBm25(row.bm25,maxBm25):0;
     const lexical=this.metadataRecallEnabled?clamp(.18*row.lexical+.40*bm25Norm+.21*row.coverage+.16*row.fuzzy+.08*rrfNorm+.07*row.metadata):clamp(.18*row.lexical+.43*bm25Norm+.22*row.coverage+.17*row.fuzzy+.10*rrfNorm);
     const fused=this.signalFusion.score({semantic01:0,lexical01:identifierBias?clamp(lexical+.10*row.lexical):lexical,entity01:row.entity,temporal01:row.temporal,causal01:row.causal,recency01:row.recency,evidenceFreshness01:row.evidenceFreshness,salience01:row.m.salience,identity01:row.identity,goal01:row.goal,predictionError01:row.m.predictionError,temperature01:row.m.temperature01});
     const policyBias=this.activePolicy==='semantic'?(row.fuzzy*.04+row.coverage*.04):this.activePolicy==='causal'?row.causal*.10:this.activePolicy==='temporal'?row.temporal*.10:this.activePolicy==='hybrid'?(rrfNorm+row.entity)*.06:(row.identity+row.goal)*.04;
     // Intent adds a bounded preference for the memory system that answers the
     // question being asked (event, procedure, self, goal, cause, or fact). It is
     // intentionally modest and cannot rescue an unrelated lexical candidate.
     const intentFit=memoryIntentFit(queryIntentMode,row.m);
     const intentBoost01=intentFit*.12;
     // One active concept group is a modest lexical bridge, not a substitute for
     // direct evidence. The bounded 0.10 boost helps paraphrases enter the top-k while
     // direct BM25/coverage/phrase scores still dominate exact matches.
     const conceptBoost01=row.conceptCoverage*.10;
     const spatialBoost01=spatialQuery?row.spatial*.24:0;
     fused.score01=clamp(fused.score01+policyBias+intentBoost01+conceptBoost01+spatialBoost01);
     return {m:row.m,canonical:row.canonical,score:fused.score01,bm25:row.bm25,entity:row.entity,lexical,intentBoost01,conceptBoost01,spatialBoost01};
   }).sort((a,b)=>b.score-a.score||a.m.id.localeCompare(b.m.id)).slice(0,Math.max(1,limit));
   // Answerability gate: a high recency/salience/identity score is not proof that a
   // memory answers the current question. Require item-level lexical, entity, fuzzy,
   // concept or exact-phrase evidence, except for explicit typed recall requests whose
   // purpose is to ask for a category of memory (profile, episode, goal or procedure).
   // In particular, never let the bounded recent-memory fallback turn a no-match query
   // into a confident-looking autobiographical answer.
   const conceptMatchesById=new Map<string,number>([...candidatePriority.entries()].map(([id,priority])=>[id,priority.conceptMatches]));
   const minQueryCoverage=qTokens.size>=5?.30:qTokens.size>=3?.34:qTokens.size===2?.50:1;
   const identifierPattern=/(?:(?<![\p{L}\p{N}])\p{L}{2,}(?:[-_/]\p{L}{1,})*[-_/]?\p{N}{1,}(?![\p{L}\p{N}])|\b[A-Z]{2,}[-_/]?[0-9]{2,}\b|\b[0-9]{3,}\b|\b[A-F0-9]{8,}\b)/gu;
   // Cyrillic codes (КХ-РУ-3) must normalize to the same letters, so the strip keeps any
   // script's letters and digits; the previous ASCII-only strip turned КХ-РУ-3 into "3" and
   // every such code looked identical to every other one.
   const normalizeIdentifier=(value:string)=>value.toLocaleUpperCase().replace(/[^\p{L}\p{N}]/gu,'');
   const queryIdentifiers=[...(String(query).matchAll(identifierPattern))].map(match=>normalizeIdentifier(match[0]));
   const groundedRows=topRows.filter(({m})=>{
     // Exact identifiers are direct evidence even when the prose query includes several
     // generic words; this is important for temporal, replay and incident lookups.
     const memoryIdentifiers=[...(String(m.content).matchAll(identifierPattern))].map(match=>normalizeIdentifier(match[0]));
     const identifierEvidence=queryIdentifiers.length>0&&queryIdentifiers.some(identifier=>memoryIdentifiers.includes(identifier));
     const evidence=rawRowsById.get(m.id);
     if(!evidence)return false;
     const exactPhrase=queryPhrase.length>=4&&this.lowerFor(m.id,m.content).includes(queryPhrase);
     // Deterministic morphology fallback: a single strong word-root match must survive
     // provider timeout even when long natural-language queries dilute average fuzzy coverage.
     const queryTokenArray=[...qTokens];
     const memoryTokens=this.tokensFor(m.content);
     const morphologyEvidence=queryTokenArray.some(queryToken=>
       [...memoryTokens].some(memoryToken=>{
         if(memoryToken===queryToken)return false;
         const shorter=queryToken.length<=memoryToken.length?queryToken:memoryToken;
         const longer=queryToken.length<=memoryToken.length?memoryToken:queryToken;
         const suffix=longer.slice(shorter.length);
         // Preserve common third-person/plural s/es matches for short but meaningful
         // roots (e.g. live ↔ lives) without treating arbitrary four-letter prefixes
         // such as live ↔ liver as the same lexical evidence.
         const inflectionalMatch=shorter.length>=4&&longer.startsWith(shorter)&&/^(?:s|es)$/u.test(suffix);
         const stableRootMatch=conceptStemPrefixMatches(queryToken,memoryToken);
         return inflectionalMatch||stableRootMatch;
       }));
     const metadataEvidence=this.metadataRecallEnabled&&evidence.metadata>=.66;
     // A code in the query that the memory does not carry is a conflict, not a near miss:
     // character fuzziness between КХ-ПЛОМБА-0 and КХ-РУ-0, or between KX-SEAL-0 and KX-EN-0,
     // otherwise grounds an unrelated record and the answerability gate never abstains.
     const identifierConflict=queryIdentifiers.length>0&&memoryIdentifiers.length>0&&!identifierEvidence;
     // Bilingual concept grounding: a memory that expresses the query's active
     // concept groups is direct evidence of aboutness even with zero literal token
     // overlap. Bounded to a focused (<=3 group) query and >=50% group coverage so a
     // generic single concept cannot ground an unrelated memory; the abstention test
     // corpus carries no concept vocabulary and is unaffected.
     const conceptGroupCount=conceptQuery.groups.length;
     const conceptGrounding=conceptGroupCount>=1&&conceptGroupCount<=3&&(conceptMatchesById.get(m.id)??0)>=1&&evidence.conceptCoverage>=.50&&qTokens.size<=8;
     const spatialEvidence=Boolean(spatialQuery&&evidence.spatialDistance!==null);
     const weakEvidence=metadataEvidence||evidence.coverage>=minQueryCoverage||evidence.entity>=.40||
       (qTokens.size<5&&evidence.fuzzy>=.45)||
       (qTokens.size<=4&&evidence.conceptCoverage>=.45&&evidence.coverage>=.16)||
       conceptGrounding;
     const lexicalEvidence=spatialEvidence||identifierEvidence||exactPhrase||morphologyEvidence||(!identifierConflict&&weakEvidence);
     // A causal paraphrase may have no literal-token overlap with the event text.
     // Permit the concept bridge only when the memory carries explicit causal lineage;
     // generic semantic/recency matches still cannot bypass the answerability gate.
     const hasDecision=typeof m.context?.decisionId==='string'&&m.context.decisionId.trim().length>0;
     const hasObservation=typeof m.context?.observationId==='string'&&m.context.observationId.trim().length>0;
     const hasCausalOutcome=typeof m.context?.outcomeDirection==='string'&&m.context.outcomeDirection.trim().length>0;
     const causalLineage=(Array.isArray(m.causalLinks)&&m.causalLinks.length>0)||(hasDecision&&hasObservation&&hasCausalOutcome);
     const causalConceptEvidence=evidence.conceptCoverage>=.45&&causalLineage&&(
       queryIntentMode==='causal'||
       (queryIntentMode==='general'&&m.kind==='episodic'&&hasDecision&&hasObservation&&hasCausalOutcome&&evidence.conceptCoverage>=.55)
     );
     const typedRecall=['identity','episodic','goal','procedural'].includes(queryIntentMode)&&
       memoryIntentFit(queryIntentMode,m)>=.82;
     return lexicalEvidence||causalConceptEvidence||typedRecall;
   });
   rows.push(...groundedRows);
   // Export only IDs that survived the same answerability gate as canonical recall.
   // This prevents the shadow evaluator from resurrecting ungrounded lexical candidates.
   if(this.captureRankedChannelIds){
    const groundedIds=new Set(groundedRows.map(row=>row.m.id));
    const take=(ranked:Map<string,number>)=>[...ranked.entries()].filter(([id])=>groundedIds.has(id)).sort((left,right)=>right[1]-left[1]||(left[0]<right[0]?-1:left[0]>right[0]?1:0)).slice(0,this.rankedChannelCaptureLimit).map(([id])=>id);
    this.lastRankedChannelIds={
     bm25:take(bm25Rank),
     coverage:take(coverageRank),
     fuzzy:take(fuzzyRank),
     metadata:take(metadataRank),
     entity:take(entityRank),
     relationship:take(relationshipRank),
    };
   }
   // When the answerability gate abstains, report which curated concepts the
   // query activated but the eligible corpus could not support. This is a
   // retrieval diagnostic only: it never creates a candidate or bypasses the
   // grounding gate.
   const partialActivations=groundedRows.length?[]:conceptQuery.groups.flatMap(groupIndex=>{
    const aliases=MEMORY_RETRIEVAL_CONCEPT_GROUPS[groupIndex]??[];
    const queryTermMatches=[...qTokens].filter(token=>aliases.some(alias=>conceptAliasMatchScore(token,alias)>0));
    if(!queryTermMatches.length)return [];
    const supportIds=this.conceptGroupIndex.get(groupIndex)??new Set<string>();
    let bestLexicalSupport01=0;
    for(const id of supportIds){
     const item=this.itemIndex.get(id);
     if(!item||item.dormant||item.epistemicStatus==='quarantined'||(temporalMode!=='all'&&!isValidAt(item,now)))continue;
     const memoryTokens=this.tokensFor(item.content);
     const matched=queryTermMatches.filter(queryToken=>
      memoryTokens.has(queryToken)||[...memoryTokens].some(memoryToken=>conceptStemPrefixMatches(queryToken,memoryToken))
     ).length;
     bestLexicalSupport01=Math.max(bestLexicalSupport01,clamp(matched/Math.max(1,queryTermMatches.length)));
    }
    return [{conceptGroupIndex:groupIndex,queryTermMatches,bestLexicalSupport01}];
   });
   this.lastHybridDiagnostics={...this.lastHybridDiagnostics,spatialRequested,spatialInvalidQuery:spatialRequested&&!spatialQuery,spatialFrameId:spatialQuery?.frameId??null,spatialCandidateCount:spatialHits.length,bm25Enabled:true,bm25CandidateCount:rawRows.filter(x=>x.bm25>0).length,bm25Max:maxBm25,rrfEnabled:true,identifierBias,temporalMode,asOfAt:now,queryIntentMode,maxQueryIntentBoost01:Math.max(0,...groundedRows.map(x=>x.intentBoost01)),candidateSelection:this.metadataRecallEnabled?'idf-coverage-fuzzy-concept-metadata-rrf-stable-id':'idf-coverage-fuzzy-concept-rrf-stable-id',candidateSelectionLimit:192,fuzzyEnabled:true,fuzzyCandidateCount:fuzzyCandidateIds.size,semanticVectorUsedForRanking:false,semanticEmbeddingProvider:'none',rrfSignals:this.metadataRecallEnabled?['bm25','token-coverage','character-fuzzy','metadata-tags-entities-topic','bilingual-concept-bridge','entity','graph-temporal','intent-kind-fit']:['bm25','token-coverage','character-fuzzy','bilingual-concept-bridge','entity','graph-temporal','intent-kind-fit'],answerabilityGate:'direct-evidence-or-typed-recall-v1',rankedBeforeGate:topRows.length,groundedAfterGate:groundedRows.length,abstained:groundedRows.length===0,abstentionReason:groundedRows.length===0?'no-grounded-evidence':null,partialActivations};
   // semanticHits is retained only for persisted-state compatibility. It is not
   // incremented by retrieval: the legacy hashed token projection is not a semantic
   // retrieval channel, and its previous calculation silently warmed cold memories.
   // Residency planning and explicit get()/consolidation own vector materialization.
   this.state.adaptiveMemoryPolicy=this.adaptivePolicy.snapshot();
   const queryTokens=[...qTokens];
   for(const witness of this.state.evictionWitnesses){
     if(witness.tokens.length<2||queryTokens.length<2)continue;
     const ov=overlap(queryTokens,witness.tokens);
     if(ov<.30)continue;
     const retainedOverlap=rows.reduce((best,row)=>Math.max(best,overlap(queryTokens,tokenize(row.m.content))),0);
     const realized=clamp(witness.value01*Math.max(ov,retainedOverlap));
     witness.matchedQueries++;
     witness.realizedRegret01=Math.max(witness.realizedRegret01,realized);
     if(realized>.05){
       const n=Math.max(1,witness.matchedQueries);
       this.state.meanEvictionRegret01=clamp(this.state.meanEvictionRegret01+(realized-this.state.meanEvictionRegret01)/n);
       this.state.budgetMisses++;
     }
   }
   return rows.map(({m,canonical})=>{
    canonical.lastAccessAt=wallClockNow;
    canonical.retrievalCount++;
    if(m!==canonical){
     const historic={...m,lastAccessAt:wallClockNow,retrievalCount:canonical.retrievalCount};
     return clone?structuredClone(historic):historic;
    }
    return clone?structuredClone(canonical):canonical;
   });
 }
 /**
  * Commit the outcome of a read-only retrieval preview to canonical state.
  * Only selected rows receive access/retrieval updates. The exact-content guard
  * prevents a result computed for an older revision from warming a newer revision.
  */
 commitSelectedRetrieval(
  query:string,
  selectedItems:ReadonlyArray<Pick<MemoryItem2,'id'|'content'>>,
  goalRelevance=0,
  identityRelevance=0,
  temporalOptions:MemoryTemporalQueryOptions={}
 ):MemoryItem2[]{
  const wallClockNow=Date.now();
  const requestedAsOf=typeof temporalOptions.asOfAt==='number'&&Number.isFinite(temporalOptions.asOfAt)?temporalOptions.asOfAt:undefined;
  const requestedKnowledgeAt=typeof temporalOptions.knowledgeAtAt==='number'&&Number.isFinite(temporalOptions.knowledgeAtAt)?temporalOptions.knowledgeAtAt:undefined;
  const temporalMode:MemoryTemporalMode=temporalOptions.temporalMode??'current';
  const now=temporalMode==='at'&&requestedAsOf!==undefined?requestedAsOf:wallClockNow;
  const queryIntentMode=detectMemoryQueryIntent(query);
  const contextCausal=queryIntentMode==='causal'||/\b(why|cause|causal|because|reason|effect|consequence)\b/iu.test(query)||/(причин|почему|следств)/iu.test(query);
  const contextTemporal=temporalMode!=='current'||queryIntentMode==='episodic'||/\b(today|now|yesterday|recent|recently|last|earlier|week|month|year)\b/iu.test(query)||/(сегодня|сейчас|вчера|недав|послед|раньше|недел|месяц|год)/iu.test(query);
  this.state.semanticQueries++;
  this.activePolicy=this.adaptivePolicy.choose({
   pressure01:clamp(this.state.items.length/this.maxItems),
   goal01:clamp(goalRelevance),
   causal01:contextCausal?1:0,
   temporal01:contextTemporal?1:0,
   mobile:true,
  },now);
  const validAt=(item:MemoryItem2,at:number)=>{
   const from=Number(item.validFromAt??item.createdAt);
   const until=item.validUntilAt==null?Number.POSITIVE_INFINITY:Number(item.validUntilAt);
   return from<=at&&at<until;
  };
  const seen=new Set<string>();
  const rows:MemoryItem2[]=[];
  for(const selected of selectedItems.slice(0,32)){
   if(!selected||typeof selected.id!=='string'||typeof selected.content!=='string'||seen.has(selected.id))continue;
   seen.add(selected.id);
   const item=this.state.items.find(candidate=>candidate.id===selected.id);
   if(!item||item.content!==selected.content)continue;
   const historicalVersion=requestedKnowledgeAt!==undefined&&temporalMode!=='all'?this.bitemporalVersionAt(item,now,requestedKnowledgeAt):null;
   if(requestedKnowledgeAt!==undefined&&temporalMode!=='all'&&!historicalVersion){
    this.state.staleRetrievalsAvoided++;
    continue;
   }
   const historicalView=historicalVersion?this.materializeBitemporalView(item,historicalVersion):item;
   if(historicalView.dormant||historicalView.epistemicStatus==='quarantined')continue;
   if(requestedKnowledgeAt===undefined||temporalMode==='all'){
    if(temporalMode!=='all'&&((item.validUntilAt!=null&&Number(item.validUntilAt)<=now)||(item.supersededById!=null&&item.validUntilAt==null))){
     this.state.staleRetrievalsAvoided++;
     continue;
    }
    if(temporalMode!=='all'&&!validAt(item,now)){
     this.state.staleRetrievalsAvoided++;
     continue;
    }
   }
   item.lastAccessAt=wallClockNow;
   item.retrievalCount++;
   item.temperature01=memoryTemperature(item,wallClockNow);
   rows.push(historicalVersion
    ?structuredClone({...historicalView,lastAccessAt:wallClockNow,retrievalCount:item.retrievalCount})
    :structuredClone(item));
  }
  this.state.adaptiveMemoryPolicy=this.adaptivePolicy.snapshot();
  return rows;
 }
 reconcile(inputs:MemoryEncodeInput[],options:{clone?:boolean}={}):{created:number;reused:number;ids:string[]}{
  let created=0,reused=0;
  const ids:string[]=[];
  for(const input of inputs.slice(0,256)){
   const canonical=canonicalizeMemoryContent(input.content);
   const before=this.contentIndex.get(`${input.kind}|${canonical}`);
   const item=this.encode(input,{clone:false});
   if(before)reused++;else created++;
   ids.push(item.id);
  }
  return {created,reused,ids:options.clone===false?ids:ids.slice()};
 }
 observeRetrievalOutcome(reward01:number, policy?:MemoryPolicyName){ this.adaptivePolicy.observe(policy??this.activePolicy,clamp(reward01)); this.state.adaptiveMemoryPolicy=this.adaptivePolicy.snapshot(); }
 observeRetrievalOutcomeV2(outcome:{quality01:number;retention01?:number;transfer01?:number;interference01?:number;computeCost01?:number;delayed01?:number}, policy?:MemoryPolicyName){ const reward=this.adaptivePolicy.observeOutcome(policy??this.activePolicy,outcome); this.state.adaptiveMemoryPolicy=this.adaptivePolicy.snapshot(); return reward; }
 adaptivePolicyDiagnostics(){ return this.adaptivePolicy.diagnostics(); }
 private recordRevision(m:MemoryItem2,entry:MemoryItem2['revisionHistory'][number]){
  const tracked=this.itemIndex.get(m.id)===m;const before=tracked?estimateMemoryBytes(m):0;
  m.revisionHistory=normalizeRevisionHistory([entry,...m.revisionHistory]);
  if(tracked)this.state.estimatedBytes=Math.max(0,this.state.estimatedBytes-before+estimateMemoryBytes(m));
 }
 revise(id:string,to:EpistemicStatus,reason:string){
  const requested=this.itemIndex.get(String(id))??this.state.items.find(x=>x.id===id);if(!requested)return;
  const m=this.currentRevisionTip(requested);
  if(m.epistemicStatus===to)return;
  const from=m.epistemicStatus;
  const recordedAt=Math.max(Date.now(),Number(m.recordedFromAt??m.createdAt)+1);
  this.beginBitemporalRevision(m,recordedAt);
  this.recordRevision(m,{at:recordedAt,from,to,reason});
  m.epistemicStatus=to;m.lastAccessAt=Date.now();this.state.reconsolidations++;if(to==='quarantined')this.state.quarantined++;
 }
 reviseContent(id:string,newContent:string,options:{reason?:string;validAt?:number;recordedAt?:number;source?:string;epistemicStatus?:EpistemicStatus;salience?:number;confidence?:number;freshnessUntilAt?:number|null;temporalKind?:MemoryTemporalKind}={}){
   const requested=this.itemIndex.get(String(id)); if(!requested||!String(newContent).trim())return null;
   const group=requested.revisionGroupId??requested.id;
   // A correction against a historical ID revises the current tip of that same chain.
   const chain=[...(this.revisionGroupIndex.get(group)??new Set([requested.id]))].map(itemId=>this.itemIndex.get(itemId)).filter((x):x is MemoryItem2=>Boolean(x));
   const parent=this.currentRevisionTip(requested);
   const canonicalContent=canonicalizeMemoryContent(newContent);
   if(canonicalizeMemoryContent(parent.content)===canonicalContent)return structuredClone(parent);
   const requestedAt=Number.isFinite(Number(options.validAt))?Number(options.validAt):Date.now();
   const at=requestedAt;
   const requestedRecordedAt=Number.isFinite(Number(options.recordedAt))?Number(options.recordedAt):Date.now();
   const recordedAt=Math.max(requestedRecordedAt,Number(parent.recordedFromAt??parent.createdAt)+1);
   const nextSeq=Math.max(0,...chain.map(x=>Number(x.revisionSequence??1)))+1;
   const source=String(options.source??parent.source);
   // Memo content-addressed identity is still the canonical content hash, while
   // an explicit revision gets a lineage-scoped ID. This prevents an identical
   // phrase in an unrelated chain from hijacking a correction's history.
   const revisionId=stableMemoryId(`${canonicalContent}\0revision:${group}\0${nextSeq}\0${parent.id}`,parent.kind,source);
   const already=this.itemIndex.get(revisionId);
   if(already&&canonicalizeMemoryContent(already.content)===canonicalContent&&(already.revisionGroupId??already.id)===group)return structuredClone(already);
   this.beginBitemporalRevision(parent,recordedAt);
   const replacement=this.encode({
     id:revisionId,content:canonicalContent,kind:parent.kind,source,tags:parent.tags,context:parent.context,
     salience:options.salience??parent.salience,emotionalWeight:parent.emotionalWeight,identityRelevance:parent.identityRelevance,goalRelevance:parent.goalRelevance,socialRelevance:parent.socialRelevance,predictionError:parent.predictionError,confidence:options.confidence??parent.confidence,epistemicStatus:options.epistemicStatus??parent.epistemicStatus,entities:parent.entities,semanticLinks:[],temporalLinks:[],causalLinks:[],contradictionLinks:[],
     // Content changes must never reset the evidence base. The new version inherits
     // the complete bounded independent-source trail and its compact replay ledger.
     provenanceClass:parent.provenanceClass,sourceAuthority01:parent.sourceAuthority01,
     independenceKey:parent.independenceKey,evidenceFreshnessAt:parent.evidenceFreshnessAt,
     evidenceSources:parent.evidenceSources?.map(row=>({...row})),
     evidenceLineageKeys:[...(parent.evidenceLineageKeys??[])],
     validFromAt:at,validUntilAt:null,observedAt:at,recordedFromAt:recordedAt,recordedUntilAt:null,
     freshnessUntilAt:options.freshnessUntilAt??parent.freshnessUntilAt??null,
     temporalKind:options.temporalKind??parent.temporalKind??(parent.epistemicStatus==='fact'?'fact':'assessment'),
     bitemporalHistory:[],supersedesId:parent.id,supersededById:null,revisionGroupId:group,revisionSequence:nextSeq
   },{clone:false,forceDistinct:true});
   parent.validUntilAt=Math.max(Number(parent.validFromAt??parent.createdAt),at);
   parent.supersededById=replacement.id;parent.lastAccessAt=Math.max(parent.lastAccessAt,Date.now());
   this.recordRevision(parent,{at:recordedAt,from:parent.epistemicStatus,to:parent.epistemicStatus,reason:String(options.reason??'content-revision').slice(0,240)});
   replacement.supersedesId=parent.id;replacement.supersededById=null;replacement.revisionGroupId=group;replacement.revisionSequence=nextSeq;
   replacement.temporalLinks=[...new Set([...(replacement.temporalLinks??[]),parent.id])].slice(0,6);
   let revisions=this.revisionGroupIndex.get(group);if(!revisions){revisions=new Set<string>();this.revisionGroupIndex.set(group,revisions);}revisions.add(parent.id);revisions.add(replacement.id);
   this.state.reconsolidations++;
   return structuredClone(replacement);
 }

 updateContext(id:string, patch:Record<string,string|undefined>) {
   const m=this.resolveRevisionTip(id);if(!m)return null;
   const before=estimateMemoryBytes(m);
   const previousBitemporal=this.bitemporalIntervalFor(m);
   this.spatialIndex.remove(m.id);
   m.context=mergeMemoContext(m.context,patch);
   this.spatialIndex.upsert(m.id,m.context);
   const nextBitemporal=this.bitemporalIntervalFor(m);
   const changed=!this.sameBitemporalState(previousBitemporal,nextBitemporal);
   let recordedAt:number|undefined;
   if(changed){
    recordedAt=Math.max(Date.now(),Number(m.recordedFromAt??m.createdAt)+1);
    this.beginBitemporalRevision(m,recordedAt,previousBitemporal,false);
    this.state.reconsolidations++;
   }
   this.reindexMetadataForItem(m);
   // Reconcile the full snapshot first; recordRevision then accounts only for
   // its own bounded audit-entry delta. Reversing these operations counted that
   // delta twice and could trigger premature byte-budget eviction.
   this.state.estimatedBytes=Math.max(0,this.state.estimatedBytes-before+estimateMemoryBytes(m));
   if(recordedAt!==undefined)this.recordRevision(m,{at:recordedAt,from:m.epistemicStatus,to:m.epistemicStatus,reason:'context-update'});
   return structuredClone(m.context??{});
 }
 /**
  * Merge only validated relationships through the canonical MemoryOS2 owner.
  * Unknown targets are rejected; every accepted relationship is also recorded in
  * transaction-time history so a past knowledgeAtAt query cannot see future links.
  */
 addLinks(id:string, patch:Partial<Pick<MemoryItem2,'semanticLinks'|'temporalLinks'|'causalLinks'|'contradictionLinks'>>, reason='relationship-import'):MemoryItem2|null {
   const item=this.resolveRevisionTip(id);
   if(!item)return null;
   const beforeBytes=estimateMemoryBytes(item);
   const previousBitemporal=this.bitemporalIntervalFor(item);
   const now=Date.now();
   let added=0;
   const merge=(field:'semanticLinks'|'temporalLinks'|'causalLinks'|'contradictionLinks')=>{
     const current=Array.isArray(item[field])?[...item[field] as string[]]:[];
     const values=patch[field];
     const incoming=Array.isArray(values)
       ?values.filter((target):target is string=>typeof target==='string'&&target.length>0&&target.length<=160&&target.trim()===target&&target!==item.id&&this.itemIndex.has(target)).slice(0,24)
       :[];
     const next=[...new Set([...current,...incoming])].slice(0,24);
     added+=Math.max(0,next.length-current.length);
     item[field]=next as never;
   };
   merge('semanticLinks');
   merge('temporalLinks');
   merge('causalLinks');
   merge('contradictionLinks');
   if(added){
     const recordedAt=Math.max(now,Number(item.recordedFromAt??item.createdAt)+1);
     this.beginBitemporalRevision(item,recordedAt,previousBitemporal,false);
     this.state.estimatedBytes=Math.max(0,this.state.estimatedBytes-beforeBytes+estimateMemoryBytes(item));
     this.recordRevision(item,{at:recordedAt,from:item.epistemicStatus,to:item.epistemicStatus,reason:String(reason||'relationship-import').slice(0,240)});
     this.state.linkUpdates+=added;
     this.state.reconsolidations++;
     this.linkSupportCache=null;
   }
   return structuredClone(item);
 }
 /** Merge one independently attributed evidence source through the canonical MemoryOS2 owner. */
 attachEvidenceSource(id:string, source:MemoryEvidenceSource, reason='evidence-lineage'):MemoryItem2|null {
   const item=this.resolveRevisionTip(id);if(!item)return null;
   const beforeBytes=estimateMemoryBytes(item);
   const previousBitemporal=this.bitemporalIntervalFor(item);
   const beforeSources=JSON.stringify(item.evidenceSources??[]);
   const beforeKeys=JSON.stringify(item.evidenceLineageKeys??[]);
   const now=Date.now();
   const input:MemoryEncodeInput={
     ...item,
     source:source.source,
     provenanceClass:source.provenanceClass,
     sourceAuthority01:source.sourceAuthority01,
     independenceKey:source.independenceKey,
     observedAt:source.observedAt,
     evidenceFreshnessAt:source.evidenceFreshnessAt,
     evidenceSources:[source],
   };
   this.mergeIncomingEvidence(item,input,now);
   const changed=beforeSources!==JSON.stringify(item.evidenceSources??[])||beforeKeys!==JSON.stringify(item.evidenceLineageKeys??[]);
   if(!changed)return structuredClone(item);
   const recordedAt=Math.max(now,Number(item.recordedFromAt??item.createdAt)+1);
   this.beginBitemporalRevision(item,recordedAt,previousBitemporal,false);
   item.lastAccessAt=now;
   item.temperature01=memoryTemperature(item);
   this.state.estimatedBytes=Math.max(0,this.state.estimatedBytes-beforeBytes+estimateMemoryBytes(item));
   this.recordRevision(item,{at:recordedAt,from:item.epistemicStatus,to:item.epistemicStatus,reason:String(reason||'evidence-lineage').slice(0,240)});
   this.state.reconsolidations++;
   return structuredClone(item);
 }

 updateSignals(id:string, patch:Partial<Pick<MemoryItem2,'salience'|'emotionalWeight'|'identityRelevance'|'goalRelevance'|'socialRelevance'|'predictionError'|'confidence'|'dormant'>>, reason='reconsolidation') {
   const m=this.resolveRevisionTip(id);if(!m)return null;
   const beforeBytes=estimateMemoryBytes(m);
   const fromStatus=m.epistemicStatus;
   const previousBitemporal=this.bitemporalIntervalFor(m);
   const c=(x:number)=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
   if(patch.salience!==undefined)m.salience=c(patch.salience);
   if(patch.emotionalWeight!==undefined)m.emotionalWeight=c(patch.emotionalWeight);
   if(patch.identityRelevance!==undefined)m.identityRelevance=c(patch.identityRelevance);
   if(patch.goalRelevance!==undefined)m.goalRelevance=c(patch.goalRelevance);
   if(patch.socialRelevance!==undefined)m.socialRelevance=c(patch.socialRelevance);
   if(patch.predictionError!==undefined)m.predictionError=c(patch.predictionError);
   if(patch.confidence!==undefined)m.confidence=c(patch.confidence);
   if(patch.dormant!==undefined)m.dormant=Boolean(patch.dormant);
   const now=Date.now();
   const changed=!this.sameBitemporalState(previousBitemporal,this.bitemporalIntervalFor(m));
   const recordedAt=changed?Math.max(now,Number(m.recordedFromAt??m.createdAt)+1):now;
   if(changed)this.beginBitemporalRevision(m,recordedAt,previousBitemporal,false);
   m.lastAccessAt=now;
   m.temperature01=memoryTemperature(m);
   this.state.estimatedBytes=Math.max(0,this.state.estimatedBytes-beforeBytes+estimateMemoryBytes(m));
   if(reason){this.recordRevision(m,{at:changed?recordedAt:now,from:fromStatus,to:fromStatus,reason});}
   this.state.reconsolidations++;
   return structuredClone(m);
 }
 get(id:string){const m=this.state.items.find(x=>x.id===id); if(!m)return null; if(!m.semanticVector.length)m.semanticVector=vectorize(m.content); m.lastAccessAt=Date.now(); m.temperature01=memoryTemperature(m); m.residencyTier='hot'; return structuredClone(m);}
 markDormant(id:string,dormant=true,reason='memory-economy'){return this.updateSignals(id,{dormant},reason);}
 private isProtectedMemoryItem(item:Pick<MemoryItem2,'kind'|'epistemicStatus'>):boolean {
  return item.epistemicStatus==='quarantined'||item.kind==='identity'||item.kind==='autobiographical';
 }
 private memoryRetentionScore(item:MemoryItem2):number {
  return item.salience*.5+item.confidence*.2+item.goalRelevance*.12+item.identityRelevance*.1+Math.min(.08,item.retrievalCount*.01);
 }
 private selectCapacityVictims(count:number,protectedIds:ReadonlySet<string>=new Set()):MemoryItem2[] {
  if(count<=0)return [];
  return this.state.items.filter(item=>!protectedIds.has(item.id)&&!this.isProtectedMemoryItem(item)).sort((a,b)=>
   this.memoryRetentionScore(a)-this.memoryRetentionScore(b)||a.lastAccessAt-b.lastAccessAt||a.createdAt-b.createdAt||a.id.localeCompare(b.id)
  ).slice(0,count);
 }
 drainRemovalReceipts():MemoryRemovalReceipt[] { return this.removalReceipts.splice(0,this.removalReceipts.length); }
 private removeCanonicalItemById(id:string,reason:string,allowProtected=false):boolean {
  const index=this.state.items.findIndex(item=>item.id===id);
  if(index<0)return false;
  const item=this.state.items[index]!;
  if(!allowProtected&&this.isProtectedMemoryItem(item))return false;
  const bytes=estimateMemoryBytes(item);
  this.removeIndexedId(id);
  this.semanticEmbeddingIndex.delete(id);
  this.semanticEmbeddingRetry.delete(id);
  this.lowerContentCache.delete(id);
  this.state.items.splice(index,1);
  this.itemIndex.delete(id);
  const revisionGroup=String(item.revisionGroupId??item.id);
  const groupMembers=this.revisionGroupIndex.get(revisionGroup);
  if(groupMembers){groupMembers.delete(id);if(groupMembers.size===0)this.revisionGroupIndex.delete(revisionGroup);}
  // Removing the final successor re-opens its predecessor as the active tip.
  // Record this knowledge transition bitemporally so reloads agree with the
  // live store and historical queries can still see the former supersession.
  if(!item.supersededById&&item.supersedesId){
   const predecessor=this.itemIndex.get(item.supersedesId);
   if(predecessor?.supersededById===id){
    const reopenedAt=Math.max(Date.now(),Number(predecessor.recordedFromAt??predecessor.createdAt)+1);
    const status=predecessor.epistemicStatus;
    this.beginBitemporalRevision(predecessor,reopenedAt);
    predecessor.supersededById=null;
    predecessor.validUntilAt=null;
    this.recordRevision(predecessor,{at:reopenedAt,from:status,to:status,reason:'successor-'+String(reason||'memory-removal').slice(0,96)+'-removed'});
   }
  }
  this.rebuildDedupIndexesFor(item);
  for(const remaining of this.state.items){
   if(remaining.contradictionLinks?.includes(id))remaining.contradictionLinks=remaining.contradictionLinks.filter(value=>value!==id);
   if(remaining.temporalLinks?.includes(id))remaining.temporalLinks=remaining.temporalLinks.filter(value=>value!==id);
   if(remaining.semanticLinks?.includes(id))remaining.semanticLinks=remaining.semanticLinks.filter(value=>value!==id);
   if(remaining.causalLinks?.includes(id))remaining.causalLinks=remaining.causalLinks.filter(value=>value!==id);
   if(remaining.supersedesId===id)remaining.supersedesId=null;
   if(remaining.supersededById===id)remaining.supersededById=null;
  }
  this.state.estimatedBytes=this.state.items.reduce((total,row)=>total+estimateMemoryBytes(row),0);
  this.state.forgetCount++;
  this.state.reconsolidations++;
  this.linkSupportCache=null;
  this.removalReceipts.push({id,reason:String(reason||'memory-removal').slice(0,120),at:Date.now(),bytes});
  if(this.removalReceipts.length>512)this.removalReceipts.shift();
  return true;
 }
 forgetById(id:string,reason='memory-knockout'){
  return this.removeCanonicalItemById(id,reason,false);
 }
 enforceByteBudget(options:{maxBytes?:number;tick?:number;protectedIds?:string[];reason?:string;valueAdjustment?:(m:MemoryItem2)=>number}={}){
   const requestedBudget=Number(options.maxBytes??this.state.byteBudget??MEMORY_OS2_DEFAULT_BYTE_BUDGET);
   const budget=Math.max(MEMORY_OS2_MIN_BYTE_BUDGET,Math.min(MEMORY_OS2_MAX_BYTE_BUDGET,Math.floor(Number.isFinite(requestedBudget)?requestedBudget:MEMORY_OS2_DEFAULT_BYTE_BUDGET)));
   this.state.byteBudget=budget;
   const protectedIds=new Set(options.protectedIds??[]);
   const removed:string[]=[];
   const scoreValue=(m:MemoryItem2)=>clamp(.24*m.salience+.16*m.identityRelevance+.16*m.goalRelevance+.10*m.socialRelevance+.12*m.predictionError+.10*m.confidence+.08*m.emotionalWeight+.04*Math.min(1,m.retrievalCount/12));
   const harm=(m:MemoryItem2)=>clamp(.22*(m.dormant?1:0)+.18*(1-m.confidence)+.15*Math.min(1,m.semanticLinks.length/8));
   // `valueAdjustment` lets an external policy re-weight retention value per item
   // (e.g. channel reliability from the assimilated write policy). It is clamped so a
   // caller can nudge eviction order but never invert a clearly valuable memory.
      // Local bound: the module-level `clamp` normalizes to 0..1, which would silently turn every
   // protective weight (>1) into 1 and leave only demotion working.
   const adjust=(m:MemoryItem2)=>{if(!options.valueAdjustment)return 1;const raw=Number(options.valueAdjustment(m));return Math.max(.5,Math.min(1.5,Number.isFinite(raw)?raw:1));};
   const density=(m:MemoryItem2)=>{const bytes=Math.max(96,estimateMemoryBytes(m));return clamp(Math.max(0,scoreValue(m)-.30*harm(m)+.05*clamp(Number(m.sourceAuthority01??.5)))*Math.sqrt(512/bytes)*adjust(m));};
   while(this.state.estimatedBytes>budget){
     const candidates=this.state.items.filter(m=>!protectedIds.has(m.id)&&m.epistemicStatus!=='quarantined'&&m.kind!=='identity'&&m.kind!=='autobiographical');
     if(!candidates.length)break;
     candidates.sort((a,b)=>density(a)-density(b));
     const victim=candidates[0]!;
     const next=candidates[1];
     const bytes=estimateMemoryBytes(victim);
     const witness:MemoryEvictionWitness={id:victim.id,kind:victim.kind,at:Date.now(),tick:Math.max(0,Math.floor(Number(options.tick??0))),bytes,value01:scoreValue(victim),netValuePerByte01:density(victim),reason:String(options.reason??'byte-budget'),tokens:tokenize(victim.content).slice(0,12),matchedQueries:0,realizedRegret01:0,counterfactualRegret01:next?clamp(density(next)-density(victim)):0};
     this.state.evictionWitnesses=[...this.state.evictionWitnesses,witness].slice(-256);
     if(!this.forgetById(victim.id,String(options.reason??'byte-budget')))break;
     this.state.budgetEvictions++; removed.push(victim.id);
   }
   return {budget,usedBytes:this.state.estimatedBytes,utilization01:clamp(this.state.estimatedBytes/Math.max(1,budget)),evicted:removed};
  }
  budgetDiagnostics(){return {byteBudget:this.state.byteBudget,estimatedBytes:this.state.estimatedBytes,utilization01:clamp(this.state.estimatedBytes/Math.max(1,this.state.byteBudget)),budgetEvictions:this.state.budgetEvictions,budgetMisses:this.state.budgetMisses,meanEvictionRegret01:this.state.meanEvictionRegret01,witnesses:this.state.evictionWitnesses.length};}
  memoryAccountingDiagnostics(){
   const recomputedBytes=this.state.items.reduce((total,item)=>total+estimateMemoryBytes(item),0);
   const estimatedBytes=this.state.estimatedBytes;
   return {
    items:this.state.items.length,estimatedBytes,recomputedBytes,
    driftBytes:estimatedBytes-recomputedBytes,
    exact:estimatedBytes===recomputedBytes,
    driftRatio01:recomputedBytes?clamp(Math.abs(estimatedBytes-recomputedBytes)/recomputedBytes):0,
   };
  }

 maintain(options:{pressure01?:number;maxItems?:number}={}){
  const now=Date.now();const before=this.state.items.length;const removedIds:string[]=[];
  const pressure=clamp(options.pressure01??0);
  for(const m of this.state.items){
   const ageDays=Math.max(0,(now-m.lastAccessAt)/(1000*60*60*24));
   const durability=m.salience*.25+m.identityRelevance*.18+m.goalRelevance*.16+m.socialRelevance*.1+m.predictionError*.1+m.confidence*.12+Math.min(.1,m.retrievalCount*.006)+Math.min(.09,m.semanticLinks.length*.02);
   m.temperature01=memoryTemperature(m,now);
   const invalidHistorical=m.validUntilAt!=null&&Number(m.validUntilAt)<=now;
   if((ageDays>21&&durability<.3)||invalidHistorical&&ageDays>7){if(!m.dormant){m.dormant=true;this.state.forgetCount++;}}
   if(ageDays<7&&m.dormant&&durability>.42&&!invalidHistorical)m.dormant=false;
  }
  if(now-this.state.lastConflictScanAt>=1000)this.adjudicateImplicitConflicts({at:now,limit:32,pairBudget:192});
  const requestedHardCap=Number(options.maxItems??this.maxItems);
  const hardCap=Math.max(128,Math.min(this.maxItems,Math.floor(Number.isFinite(requestedHardCap)?requestedHardCap:this.maxItems)));
  const required=Math.max(0,this.state.items.length-hardCap);
  for(const victim of this.selectCapacityVictims(required))if(this.forgetById(victim.id,'capacity'))removedIds.push(victim.id);
  if(pressure>=.85){
   const candidates=this.state.items.filter(item=>!this.isProtectedMemoryItem(item)&&item.dormant).sort((a,b)=>memoryTemperature(a,now)-memoryTemperature(b,now)||a.lastAccessAt-b.lastAccessAt||a.id.localeCompare(b.id));
   const pressureCount=Math.min(candidates.length,Math.max(0,Math.floor(this.state.items.length*.12)));
   for(const victim of candidates.slice(0,pressureCount))if(this.forgetById(victim.id,'pressure'))removedIds.push(victim.id);
  }
  this.state.lastMaintenanceAt=now;
  const capacity=this.capacityDiagnostics();
  return {hardCap,before,after:this.state.items.length,removedIds,unresolvedCapacity:capacity.overCapacity,capacity};
 }

 applyResidencyPlan(input:{hotBudget?:number;warmBudget?:number;coldBudget?:number;pressure01?:number;identityTension01?:number}={}){
   const defaultPlan=this.residencyGovernor.plan({hotBudget:input.hotBudget??32,warmBudget:input.warmBudget??192,coldBudget:input.coldBudget??768,pressure01:input.pressure01??0,identityTension01:input.identityTension01??0,maxItems:this.maxItems});
   const protectedKinds=(m:MemoryItem2)=>m.kind==='identity'||m.kind==='autobiographical';
   const ranked=this.state.items.slice().sort((a,b)=>{
     const pa=protectedKinds(a)?1:0,pb=protectedKinds(b)?1:0;
     if(pa!==pb)return pb-pa;
     return (b.temperature01+b.salience*.25+b.confidence*.15)-(a.temperature01+a.salience*.25+a.confidence*.15);
   });
   const hotSet=new Set(ranked.filter(m=>!m.dormant).slice(0,defaultPlan.hotBudget).map(m=>m.id));
   const warmSet=new Set(ranked.filter(m=>!hotSet.has(m.id)&&!m.dormant).slice(0,defaultPlan.warmBudget).map(m=>m.id));
   for(const item of this.state.items){
     item.residencyTier=hotSet.has(item.id)?'hot':warmSet.has(item.id)?'warm':'cold';
     if(item.residencyTier==='cold' && item.semanticVector.length && item.semanticVector.every(x=>Number.isFinite(x))) item.semanticVector=[];
   }
   return {...defaultPlan,tierCounts:{hot:this.state.items.filter(m=>m.residencyTier==='hot').length,warm:this.state.items.filter(m=>m.residencyTier==='warm').length,cold:this.state.items.filter(m=>m.residencyTier==='cold').length}};
 }

 residencyDiagnostics(){
   const counts:{hot:number;warm:number;cold:number}={hot:0,warm:0,cold:0};
   for(const item of this.state.items)counts[item.residencyTier??'cold']++;
   return {counts,targetItems:this.state.items.length,materializedVectors:this.state.items.reduce((n,m)=>n+(m.semanticVector.length?1:0),0),estimatedBytes:this.state.estimatedBytes};
 }

 private indexItem(item:MemoryItem2){
   this.spatialIndex.upsert(item.id,item.context);
   const group=item.revisionGroupId??item.id;
   let revisions=this.revisionGroupIndex.get(group);
   if(!revisions){revisions=new Set<string>();this.revisionGroupIndex.set(group,revisions);}
   revisions.add(item.id);
   const uniqueTokens=[...this.tokensFor(item.content)];
   this.itemTokenLength.set(item.id,uniqueTokens.length);
   this.totalTokenLength+=uniqueTokens.length;
   for(const token of uniqueTokens){
     const previousDf=this.documentFrequency.get(token)||0;
     this.documentFrequency.set(token,previousDf+1);
     let ids=this.tokenIndex.get(token);
     if(!ids){ids=new Set<string>();this.tokenIndex.set(token,ids);}
     // The canonical corpus may use the explicit 10k profile; retain complete postings so
     // a token cannot silently hide newer/high-value rows after an arbitrary 96-ID prefix.
     if(!ids.has(item.id))ids.add(item.id);
     if(previousDf===0)for(const gram of charTrigrams(token)){let posting=this.characterGramIndex.get(gram);if(!posting){posting=new Set<string>();this.characterGramIndex.set(gram,posting);}posting.add(token);}
   }
   this.reindexMetadataForItem(item);
   // Bilingual concept postings: which concept groups this memory expresses. Built
   // from the item's own tokens so cross-lingual recall can reach a memory whose
   // wording shares no literal token with the query.
   for(const groupIndex of memoryConceptGroupsForTokens(uniqueTokens)){
     let ids=this.conceptGroupIndex.get(groupIndex);
     if(!ids){ids=new Set<string>();this.conceptGroupIndex.set(groupIndex,ids);}
     ids.add(item.id);
   }
 }
 private removeIndexedId(id:string){
   this.spatialIndex.remove(id);
   // Concept postings are derived indexes too: forgetting or evicting a memory
   // must remove every membership, even if a previous restore left an orphaned one.
   for(const [groupIndex,ids] of this.conceptGroupIndex){
     if(ids.delete(id)&&ids.size===0)this.conceptGroupIndex.delete(groupIndex);
   }
   const item=this.itemIndex.get(id);
   if(item){
     const group=item.revisionGroupId??item.id;
     const revisions=this.revisionGroupIndex.get(group);
     if(revisions){revisions.delete(id);if(revisions.size===0)this.revisionGroupIndex.delete(group);}
     const uniqueTokens=[...this.tokensFor(item.content)];
     this.totalTokenLength=Math.max(0,this.totalTokenLength-(this.itemTokenLength.get(id)||uniqueTokens.length));
     this.itemTokenLength.delete(id);
     for(const token of uniqueTokens){
       const df=(this.documentFrequency.get(token)||0)-1;
       if(df>0)this.documentFrequency.set(token,df);else{
         this.documentFrequency.delete(token);
         for(const gram of charTrigrams(token)){const posting=this.characterGramIndex.get(gram);if(posting){posting.delete(token);if(posting.size===0)this.characterGramIndex.delete(gram);}}
       }
     }
   }
   for(const [token,ids] of this.tokenIndex){
     if(ids.delete(id)&&ids.size===0)this.tokenIndex.delete(token);
   }
   for(const [token,ids] of this.metadataTokenIndex){
     if(ids.delete(id)&&ids.size===0)this.metadataTokenIndex.delete(token);
   }
   for(const [token,ids] of this.bitemporalMetadataTokenIndex){
     if(ids.delete(id)&&ids.size===0)this.bitemporalMetadataTokenIndex.delete(token);
   }
 }

 /** Point-in-time lookup from the canonical revision chain; this is read-only. */
 temporalAt(id:string,at=Date.now()):MemoryItem2|null{
   const seed=this.itemIndex.get(String(id));if(!seed||!Number.isFinite(at))return null;
   const group=seed.revisionGroupId??seed.id;
   const candidates=[...(this.revisionGroupIndex.get(group)??new Set([seed.id]))].map(itemId=>this.itemIndex.get(itemId)).filter((m):m is MemoryItem2=>m!==undefined&&this.validAt(m,at));
   candidates.sort((a,b)=>Number(b.revisionSequence??1)-Number(a.revisionSequence??1)||Number(b.observedAt??b.createdAt)-Number(a.observedAt??a.createdAt)||a.id.localeCompare(b.id));
   return candidates[0]?structuredClone(candidates[0]):null;
 }
  /** Query a revision chain at independent world-time and system-knowledge coordinates. */
  temporalBitemporalAt(id:string,validAt:number,knowledgeAtAt:number):MemoryItem2|null{
   const seed=this.itemIndex.get(String(id));
   if(!seed||!Number.isFinite(validAt)||!Number.isFinite(knowledgeAtAt))return null;
   const group=seed.revisionGroupId??seed.id;
   const ids=this.revisionGroupIndex.get(group)??new Set([seed.id]);
   const candidates=[...ids].map(itemId=>{
    const item=this.itemIndex.get(itemId);
    if(!item)return null;
    const interval=this.bitemporalVersionAt(item,validAt,knowledgeAtAt);
    return interval?{item,interval}:null;
   }).filter((row):row is {item:MemoryItem2;interval:MemoryBitemporalInterval}=>row!==null);
   candidates.sort((a,b)=>Number(b.item.revisionSequence??1)-Number(a.item.revisionSequence??1)||
    b.interval.recordedFromAt-a.interval.recordedFromAt||
    Number(b.item.observedAt??b.item.createdAt)-Number(a.item.observedAt??a.item.createdAt)||
    a.item.id.localeCompare(b.item.id));
   const selected=candidates[0];
   if(!selected)return null;
   return this.materializeBitemporalView(selected.item,selected.interval);
  }
  temporalBitemporalHistory(id:string):MemoryItem2[]{
   const seed=this.itemIndex.get(String(id));if(!seed)return [];
   const group=seed.revisionGroupId??seed.id;
   const ids=this.revisionGroupIndex.get(group)??new Set([seed.id]);
   const rows:MemoryItem2[]=[];
   for(const itemId of ids){
    const item=this.itemIndex.get(itemId);if(!item)continue;
    for(const version of [...(item.bitemporalHistory??[]),this.bitemporalIntervalFor(item)])
     rows.push(this.materializeBitemporalView(item,version));
   }
   return rows.sort((a,b)=>Number(a.recordedFromAt)-Number(b.recordedFromAt)||
    Number(a.validFromAt)-Number(b.validFromAt)||Number(a.revisionSequence??1)-Number(b.revisionSequence??1)||a.id.localeCompare(b.id));
  }
  temporalBitemporalDiff(id:string,validAt:number,fromKnowledgeAt:number,toKnowledgeAt:number){
   const from=this.temporalBitemporalAt(id,validAt,fromKnowledgeAt);
   const to=this.temporalBitemporalAt(id,validAt,toKnowledgeAt);
   const signature=(row:MemoryItem2|null)=>row?stableMemoryJson({
    id:row.id,contentHash:row.contentHash,content:row.content,
    ...this.bitemporalIntervalFor(row),
   }):'null';
   return {memoryId:String(id),validAt,fromKnowledgeAt,toKnowledgeAt,from,to,changed:signature(from)!==signature(to)};
  }
  temporalDiff(id:string,fromAt:number,toAt:number){
   const from=this.temporalAt(id,fromAt),to=this.temporalAt(id,toAt);
   return {memoryId:String(id),from,to,changed:(from?.contentHash??from?.content??null)!==(to?.contentHash??to?.content??null)};
 }

 temporalDiagnostics(){
   const now=Date.now(); const current=this.state.items.filter(m=>{const from=Number(m.validFromAt??m.createdAt),until=m.validUntilAt==null?Infinity:Number(m.validUntilAt);return from<=now&&now<until;}).length;
   const historical=this.state.items.filter(m=>m.validUntilAt!=null).length;
   const chains=new Map<string,number>(); for(const m of this.state.items)chains.set(m.revisionGroupId??m.id,Math.max(chains.get(m.revisionGroupId??m.id)??0,Number(m.revisionSequence??1)));
   const maxRevision=Math.max(0,...chains.values());
   const bitemporalHistoryEntries=this.state.items.reduce((total,item)=>total+(item.bitemporalHistory?.length??0),0);
   const maxBitemporalDepth=this.state.items.reduce((max,item)=>Math.max(max,item.bitemporalHistory?.length??0),0);
   const transactionCovered=this.state.items.filter(item=>Number.isFinite(Number(item.recordedFromAt??item.createdAt))).length;
   return {
    current,historical,revisedItems:historical,revisionGroups:chains.size,maxRevision,
    validityCoverage01:this.state.items.length?clamp((current+historical)/this.state.items.length):1,
    bitemporalHistoryEntries,maxBitemporalDepth,
    transactionTimeCoverage01:this.state.items.length?clamp(transactionCovered/this.state.items.length):1,
    bitemporalItems:this.state.items.filter(item=>(item.bitemporalHistory?.length??0)>0).length,
   };
 }
 temporalChain(id:string){const m=this.itemIndex.get(id);if(!m)return [];const group=m.revisionGroupId??m.id;return this.state.items.filter(x=>(x.revisionGroupId??x.id)===group).sort((a,b)=>(a.revisionSequence??1)-(b.revisionSequence??1)).map(x=>structuredClone(x));}
 temperatureSummary(limit=16){return this.state.items.slice().sort((a,b)=>b.temperature01-a.temperature01).slice(0,Math.max(1,Math.min(32,Math.floor(limit)))).map(m=>({id:m.id,residencyTier:m.residencyTier??'cold',temperature01:m.temperature01,salience:m.salience,emotionalWeight:m.emotionalWeight,identityRelevance:m.identityRelevance,goalRelevance:m.goalRelevance,socialRelevance:m.socialRelevance,predictionError:m.predictionError,lastAccessAt:m.lastAccessAt}));}

 inspectRecent(limit=24){
   const n=Math.max(1,Math.min(64,Math.floor(limit)));
   return this.state.items.slice(0,n).map(m=>({
     id:m.id,kind:m.kind,content:m.content.slice(0,220),
     salience:m.salience,confidence:m.confidence,identityRelevance:m.identityRelevance,
     goalRelevance:m.goalRelevance,socialRelevance:m.socialRelevance,predictionError:m.predictionError,temperature01:m.temperature01,
     retrievalCount:m.retrievalCount,dormant:m.dormant,epistemicStatus:m.epistemicStatus,
     independentEvidenceSources:this.independentEvidenceCount(m),evidenceSources:this.normalizeEvidenceSources(m),
     createdAt:m.createdAt,lastAccessAt:m.lastAccessAt
   }));
 }

 size(){return this.state.items.length;}
 capacityLimit(){return this.maxItems;}
 snapshotItem(id:string):MemoryItem2|null {
  const item=this.itemIndex.get(String(id));
  return item?structuredClone(item):null;
 }
 /** Read-only canonical view: resolve a retained historical ID to its active revision tip. */
 snapshotCurrentRevisionItem(id:string):MemoryItem2|null {
  const item=this.resolveRevisionTip(String(id));
  return item?structuredClone(item):null;
 }
 snapshotPrefix(limit:number):MemoryItem2[] {
  const count=Math.max(0,Math.min(this.state.items.length,Math.floor(Number.isFinite(limit)?limit:0)));
  return this.state.items.slice(0,count).map(item=>structuredClone(item));
 }
 canonicalIdsSnapshot():string[] {return this.state.items.map(item=>item.id);}
 private snapshotWithItems(items:readonly MemoryItem2[]):MemoryOSState2 {
  const {items:_canonicalItems,...rest}=this.state;
  return {...structuredClone(rest),items:items.map(item=>structuredClone(item))} as MemoryOSState2;
 }
 compatibilityProjectionSnapshotForId(id:string):MemoryOSState2 {
  const item=this.itemIndex.get(String(id));
  return this.snapshotWithItems(item?[item]:[]);
 }
 compatibilityProjectionSnapshot(limit=96):MemoryOSState2 {
  const max=Math.max(1,Math.min(96,Math.floor(limit)));
  const now=Date.now();
  const selected=this.state.items.filter(item=>{
   const validFromAt=item.validFromAt??item.createdAt;
   const validUntilAt=item.validUntilAt;
   return !item.dormant&&item.epistemicStatus!=='quarantined'&&Number.isFinite(validFromAt)&&validFromAt<=now&&(validUntilAt==null||(Number.isFinite(validUntilAt)&&validUntilAt>now));
  }).sort((a,b)=>(b.salience+b.identityRelevance+b.goalRelevance)-(a.salience+a.identityRelevance+a.goalRelevance)).slice(0,max);
  return this.snapshotWithItems(selected);
 }
 activeSemanticSnapshot(limit=1000,at=Date.now()):MemoryItem2[] {
  const max=Math.max(1,Math.min(1000,Math.floor(limit)));
  return this.state.items.filter(item=>{
   const validFromAt=item.validFromAt??item.createdAt;
   const validUntilAt=item.validUntilAt;
   return !item.dormant&&item.epistemicStatus!=='quarantined'&&Number.isFinite(validFromAt)&&validFromAt<=at&&(validUntilAt==null||(Number.isFinite(validUntilAt)&&validUntilAt>at));
  }).sort((a,b)=>(b.salience+b.identityRelevance+b.goalRelevance)-(a.salience+a.identityRelevance+a.goalRelevance)).slice(0,max).map(item=>structuredClone(item));
 }
 capacityDiagnostics(){
  const protectedRows=this.state.items.filter(item=>this.isProtectedMemoryItem(item)).length;
  const items=this.state.items.length;
  return {items,hardCap:this.maxItems,overCapacity:items>this.maxItems,overCapacityRows:Math.max(0,items-this.maxItems),protectedRows,evictableRows:items-protectedRows};
 }
 retrievalDiagnostics(){return {candidateCount:this.lastCandidateCount,totalItems:this.state.items.length,pruning01:this.state.items.length?Math.max(0,1-this.lastCandidateCount/this.state.items.length):0,signalFusion:true,hybridRetrieval:true,...this.lastHybridDiagnostics};}
 indexDiagnostics(){
   let staleItemIndex=0,missingItemIndex=0,staleExact=0,staleContent=0,dfMismatch=0;
   const ids=new Set(this.state.items.map(m=>m.id));
   for(const id of this.itemIndex.keys())if(!ids.has(id))staleItemIndex++;
   for(const id of ids)if(!this.itemIndex.has(id))missingItemIndex++;
   for(const id of this.exactIndex.values())if(!ids.has(id))staleExact++;
   for(const id of this.contentIndex.values())if(!ids.has(id))staleContent++;
   const expectedDf=new Map<string,number>(); let expectedTotal=0;
   for(const m of this.state.items){const tokens=this.tokensFor(m.content);expectedTotal+=tokens.size;for(const token of tokens)expectedDf.set(token,(expectedDf.get(token)||0)+1);}
   if(expectedTotal!==this.totalTokenLength)dfMismatch++;
   if(expectedDf.size!==this.documentFrequency.size)dfMismatch++;
   else for(const [token,count] of expectedDf)if(this.documentFrequency.get(token)!==count){dfMismatch++;break;}
   const expectedGrams=new Map<string,Set<string>>();
   for(const token of expectedDf.keys())for(const gram of charTrigrams(token)){let posting=expectedGrams.get(gram);if(!posting){posting=new Set<string>();expectedGrams.set(gram,posting);}posting.add(token);}
   let characterGramMismatch=expectedGrams.size===this.characterGramIndex.size?0:1;
   if(!characterGramMismatch)for(const [gram,tokens] of expectedGrams){const actual=this.characterGramIndex.get(gram);if(!actual||actual.size!==tokens.size||[...tokens].some(token=>!actual.has(token))){characterGramMismatch++;break;}}
   const expectedMetadataIndex=new Map<string,Set<string>>();
   for(const item of this.state.items)for(const token of this.metadataTokens(item)){let posting=expectedMetadataIndex.get(token);if(!posting){posting=new Set<string>();expectedMetadataIndex.set(token,posting);}posting.add(item.id);}
   let metadataIndexMismatch=expectedMetadataIndex.size===this.metadataTokenIndex.size?0:1;
   if(!metadataIndexMismatch)for(const [token,expectedIds] of expectedMetadataIndex){const actual=this.metadataTokenIndex.get(token);if(!actual||actual.size!==expectedIds.size||[...expectedIds].some(id=>!actual.has(id))){metadataIndexMismatch++;break;}}
   const expectedConceptIndex=new Map<number,Set<string>>();
   for(const item of this.state.items){
     for(const groupIndex of memoryConceptGroupsForTokens(this.tokensFor(item.content))){
       let posting=expectedConceptIndex.get(groupIndex);
       if(!posting){posting=new Set<string>();expectedConceptIndex.set(groupIndex,posting);}
       posting.add(item.id);
     }
   }
   let conceptIndexMismatch=expectedConceptIndex.size===this.conceptGroupIndex.size?0:1;
   if(!conceptIndexMismatch)for(const [groupIndex,expectedIds] of expectedConceptIndex){
     const actual=this.conceptGroupIndex.get(groupIndex);
     if(!actual||actual.size!==expectedIds.size||[...expectedIds].some(id=>!actual.has(id))){
       conceptIndexMismatch++;break;
     }
   }
   const conceptIndexReferences=[...this.conceptGroupIndex.values()].reduce((total,ids)=>total+ids.size,0);
   const spatialIndexDiagnostics=this.spatialIndex.diagnostics(this.state.items);
   return {pass:staleItemIndex===0&&missingItemIndex===0&&staleExact===0&&staleContent===0&&dfMismatch===0&&characterGramMismatch===0&&metadataIndexMismatch===0&&conceptIndexMismatch===0&&spatialIndexDiagnostics.pass,items:this.state.items.length,itemIndexSize:this.itemIndex.size,staleItemIndex,missingItemIndex,staleExact,staleContent,dfMismatch,characterGramMismatch,characterGramVocabulary:this.characterGramIndex.size,metadataIndexMismatch,metadataTokenVocabulary:this.metadataTokenIndex.size,conceptIndexMismatch,conceptIndexVocabulary:this.conceptGroupIndex.size,conceptIndexReferences,spatialIndex:spatialIndexDiagnostics,semanticEmbeddingProvider:'none' as const,semanticVectorUsedForRanking:false};
 }
 /**
  * Read-only /doctor pass adapted from MemFS maintenance: checks memory identity, provenance,
  * revision pointers and link hygiene without merging, deleting, or rewriting canonical records.
  * Link targets can belong to an external graph, so those findings are warnings, not automatic repairs.
  */
 doctor(options:{at?:number;maxIssues?:number}={}){
  const at=Number.isFinite(options.at)?Number(options.at):Date.now();
  const maxIssues=Math.max(1,Math.min(128,Math.floor(options.maxIssues??64)));
  const items=this.state.items;
  const restore=this.restoreDiagnostics();
  const idCounts=new Map<string,number>();
  const hashCounts=new Map<string,number>();
  const revisionMembers=new Map<string,MemoryItem2[]>();
  const issues:Array<{code:string;severity:'error'|'warning';memoryId:string|null;detail:string}> = [];
  let totalErrors=0,totalWarnings=0;
  const add=(code:string,severity:'error'|'warning',memoryId:string|null,detail:string)=>{if(severity==='error')totalErrors++;else totalWarnings++;if(issues.length<maxIssues)issues.push({code,severity,memoryId,detail:detail.slice(0,240)});};
  if(restore.invalidRowsDropped>0)add('restore-invalid-rows-dropped','error',null,String(restore.invalidRowsDropped)+' malformed snapshot rows were rejected before indexing.');
  if(restore.truncatedRows>0)add('restore-row-limit-truncated','warning',null,String(restore.truncatedRows)+' lower-retention unprotected snapshot rows were omitted to respect the configured '+this.maxItems+'-record limit.');
   if(restore.capacityOverrunRows>0)add('restore-protected-capacity-overrun','warning',null,String(restore.capacityOverrunRows)+' protected snapshot rows exceed the configured '+this.maxItems+'-record cap and were preserved losslessly.');
   if(restore.danglingLinksPruned>0)add('restore-dangling-links-pruned','warning',null,String(restore.danglingLinksPruned)+' relationship references to rows outside the restored canonical set were removed.');
  if(restore.duplicateIdsResolved>0)add('restore-duplicate-ids-resolved','warning',null,String(restore.duplicateIdsResolved)+' duplicate-ID rows were resolved using temporal/revision authority.');
  if(restore.identityConflictsQuarantined>0)add('restore-identity-conflicts-quarantined','error',null,String(restore.identityConflictsQuarantined)+' tied conflicting memory identities were quarantined.');
  if(restore.contentHashMismatchesRepaired>0)add('restore-content-hash-mismatch-repaired','error',null,String(restore.contentHashMismatchesRepaired)+' serialized content hashes differed from canonical content and were repaired during restore.');
  if(restore.missingContentHashesRebuilt>0)add('restore-content-hash-missing-rebuilt','warning',null,String(restore.missingContentHashesRebuilt)+' legacy rows had no content hash; hashes were rebuilt from content.');
  if(restore.invalidVectorsDiscarded>0)add('restore-invalid-vectors-discarded','warning',null,String(restore.invalidVectorsDiscarded)+' invalid derived embedding vectors were discarded and left for lazy rebuild.');
  if(restore.invalidExpiriesClosed>0)add('restore-invalid-expiries-closed','error',null,String(restore.invalidExpiriesClosed)+' malformed expiry values were closed to an empty validity interval.');
  if(restore.factsDowngraded>0)add('restore-facts-downgraded','error',null,String(restore.factsDowngraded)+' records marked fact were downgraded because source or confidence was invalid.');
  let restoreDuplicateIds=0,restoreDroppedBlankIds=0;
  for(const finding of this.state.restoreIntegrityFindings){
   if(finding.code==='duplicate-memory-id-dropped'){
    restoreDuplicateIds++;
    add(finding.code,'warning',finding.memoryId,'Restore dropped '+finding.duplicateCount+' records sharing the same memory ID.');
   }else{
    restoreDroppedBlankIds+=finding.count;
    add(finding.code,'warning',null,'Restore dropped '+finding.count+' records with blank memory IDs.');
   }
  }
  for(const item of items){idCounts.set(item.id,(idCounts.get(item.id)??0)+1);}
  const ids=new Set(items.map(item=>item.id));
  let hashMismatch=restore.contentHashMismatchesRepaired,invalidConfidence=0,invalidStatus=0,danglingRevision=0,invalidRevisionEdges=0,revisionRestoreFindings=0,danglingLinks=0,duplicateContent=0,futureEvidence=0,duplicateEvidenceKeys=0;
  for(const item of items){
   const actualHash=memoContentHash(String(item.content??''));
   if(!item.contentHash||item.contentHash!==actualHash){hashMismatch++;add('content-hash-mismatch','error',item.id,'Stored content hash is absent or differs from the canonical content hash.');}
   if(!Number.isFinite(item.confidence)||item.confidence<0||item.confidence>1){invalidConfidence++;add('invalid-confidence','error',item.id,'Confidence is not a finite value in [0,1].');}
   if(!EPISTEMIC_STATUSES.has(item.epistemicStatus)){invalidStatus++;add('invalid-epistemic-status','error',item.id,'Memory epistemic status is not in the supported enum.');}
   if(Number.isFinite(item.observedAt)&&Number(item.observedAt)>at+300000){futureEvidence++;add('future-observation-timestamp','warning',item.id,'Observation timestamp is more than five minutes in the future.');}
   if(Number.isFinite(item.evidenceFreshnessAt)&&Number(item.evidenceFreshnessAt)>at+300000){futureEvidence++;add('future-evidence-freshness','warning',item.id,'Evidence freshness timestamp is more than five minutes in the future.');}
   for(const issue of item.revisionIntegrityIssues??[]){
    revisionRestoreFindings++;
    if(String(issue).startsWith('dangling-'))danglingRevision++;else invalidRevisionEdges++;
    add('revision-restore-integrity-finding','warning',item.id,'Restore normalized a damaged revision edge: '+String(issue).slice(0,120));
   }
   const group=item.revisionGroupId??item.id;
   const revisions=revisionMembers.get(group)??[];revisions.push(item);revisionMembers.set(group,revisions);
   for(const [field,ref] of [['supersedesId',item.supersedesId],['supersededById',item.supersededById]] as Array<[string,string|null|undefined]>){
    if(ref&& !ids.has(ref)){danglingRevision++;add('dangling-revision-pointer','warning',item.id,field+' references missing memory '+String(ref).slice(0,100));}
   }
   const links:Array<[string,string[]]>=[['semanticLinks',item.semanticLinks??[]],['temporalLinks',item.temporalLinks??[]],['causalLinks',item.causalLinks??[]],['contradictionLinks',item.contradictionLinks??[]]];
   for(const [field,refs] of links){
    if(!Array.isArray(refs))continue;
    if(refs.includes(item.id)){danglingLinks++;add('self-referential-link','warning',item.id,field+' contains a self-link.');}
    for(const ref of refs){if(typeof ref==='string'&&!ids.has(ref)){danglingLinks++;add('unresolved-memory-link','warning',item.id,field+' references an ID not currently present in MemoryOS2: '+ref.slice(0,96));}}
   }
   const evidenceKeys=new Set<string>();
   for(const source of item.evidenceSources??[]){
    if(Number.isFinite(source.observedAt)&&source.observedAt>at+300000){futureEvidence++;add('future-source-observation','warning',item.id,'An evidence source has an observation timestamp in the future.');}
    const key=String(source.independenceKey??source.source??'').trim();
    if(key&&evidenceKeys.has(key)){duplicateEvidenceKeys++;add('duplicate-evidence-source-key','warning',item.id,'The same independence key occurs multiple times in one record.');}
    if(key)evidenceKeys.add(key);
   }
   const hashKey=[actualHash,item.kind,item.source,item.epistemicStatus].join('|');
   hashCounts.set(hashKey,(hashCounts.get(hashKey)??0)+1);
  }
  for(const [id,count] of idCounts){if(count>1)add('duplicate-memory-id','error',id,'The snapshot contains '+count+' records with the same ID.');}
  for(const [key,count] of hashCounts){if(count>1){duplicateContent+=count-1;add('duplicate-content-candidate','warning',null,'Same canonical content hash, kind, source and epistemic status appear '+count+' times; inspect before any merge.');}}
  let revisionSequenceCollisions=0,brokenReciprocalRevisions=0;
  for(const [group,rows] of revisionMembers){
   const seqs=new Set<number>();
   for(const item of rows){
    const seq=Number(item.revisionSequence??1);
    if(seqs.has(seq)){revisionSequenceCollisions++;add('duplicate-revision-sequence','warning',item.id,'Revision group '+group+' contains a repeated sequence '+seq+'.');}
    seqs.add(seq);
    if(item.supersedesId){const previous=items.find(other=>other.id===item.supersedesId);if(previous&&previous.supersededById!==item.id){brokenReciprocalRevisions++;add('revision-link-not-reciprocal','warning',item.id,'Previous revision does not point back through supersededById.');}}
    if(item.supersededById){const next=items.find(other=>other.id===item.supersededById);if(next&&next.supersedesId!==item.id){brokenReciprocalRevisions++;add('revision-link-not-reciprocal','warning',item.id,'Next revision does not point back through supersedesId.');}}
   }
  }
  const index=this.indexDiagnostics();
  if(!index.pass)add('index-integrity-failure','error',null,'The canonical memory indexes disagree with the persisted memory list.');
  const errors=totalErrors;
  const warnings=totalWarnings;
  return {version:1,readOnly:true,pass:errors===0,at,itemCount:items.length,issueCount:errors+warnings,errors,warnings,issues,truncated:errors+warnings>issues.length,restore,counts:{duplicateIds:[...idCounts.values()].filter(count=>count>1).length+restoreDuplicateIds,restoreDroppedBlankIds,hashMismatch,invalidConfidence,invalidStatus,duplicateContent,danglingRevision,invalidRevisionEdges,revisionRestoreFindings,danglingLinks,futureEvidence,duplicateEvidenceKeys,revisionSequenceCollisions,brokenReciprocalRevisions,indexIntegrityFailures:index.pass?0:1,restoreDuplicateRows:restore.duplicateIdsResolved,restoreInvalidRows:restore.invalidRowsDropped,restoreTruncatedRows:restore.truncatedRows,restoreDuplicateIds:restore.duplicateIdsResolved,restoreIdentityConflicts:restore.identityConflictsQuarantined,restoreContentHashMismatches:restore.contentHashMismatchesRepaired,restoreMissingContentHashes:restore.missingContentHashesRebuilt,restoreInvalidVectors:restore.invalidVectorsDiscarded,restoreInvalidExpiries:restore.invalidExpiriesClosed,restoreFactsDowngraded:restore.factsDowngraded},indexes:index};
 }
 evidenceTrail(id:string){
  const item=this.itemIndex.get(String(id));if(!item)return null;
  const evidence=this.normalizeEvidenceSources(item);
  return {memoryId:item.id,independentSources:evidence.length,sources:structuredClone(evidence),corroborationBonus01:Math.min(.10,Math.max(0,evidence.length-1)*.025)};
 }
 statsLight(){const evidenceCounts=this.state.items.map(m=>this.independentEvidenceCount(m));return {items:this.state.items.length,dormant:this.state.items.reduce((n,m)=>n+(m.dormant?1:0),0),forgetCount:this.state.forgetCount,reconsolidations:this.state.reconsolidations,quarantined:this.state.quarantined,memoriesWithIndependentEvidence:evidenceCounts.filter(n=>n>1).length,independentEvidenceEntries:evidenceCounts.reduce((n,x)=>n+x,0)};}
 implicitConflictDiagnostics(){return {candidates:this.state.implicitConflictCandidates,resolved:this.state.implicitConflictsResolved,deferred:this.state.implicitConflictsDeferred,provenanceProtected:this.state.provenanceProtected,staleRetrievalsAvoided:this.state.staleRetrievalsAvoided,lastScanAt:this.state.lastConflictScanAt};}
 contradictionDiagnostics(){const linked=this.state.items.reduce((n,m)=>n+(m.contradictionLinks?.length??0),0);const withContradictions=this.state.items.filter(m=>(m.contradictionLinks?.length??0)>0).length;return {linkedPairs:linked,itemsWithContradictions:withContradictions,contradictionItemRate01:this.state.items.length?withContradictions/this.state.items.length:0};}
 memoIdentityDiagnostics(){const ids=this.state.items.map(m=>m.id);const stable=this.state.items.filter(m=>m.id===stableMemoryId(m.content,m.kind,m.source)).length;const hashes=this.state.items.filter(m=>m.contentHash===memoContentHash(m.content)).length;const uniqueHashes=new Set(this.state.items.map(m=>m.contentHash)).size;return {items:this.state.items.length,stableIds:stable,stableIdRate01:this.state.items.length?stable/this.state.items.length:1,contentHashes:hashes,contentHashRate01:this.state.items.length?hashes/this.state.items.length:1,uniqueContentHashes:uniqueHashes,hashCollisionFree01:this.state.items.length?uniqueHashes/this.state.items.length:1};}
 snapshot(_options:{clone?:boolean}={}){return structuredClone(this.state);}
}
