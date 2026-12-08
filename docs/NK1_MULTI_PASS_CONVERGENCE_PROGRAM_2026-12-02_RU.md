# NK1 — многопроходная программа сходимости и развития (2026-12-02)

**Канонический source:** `workpass70-source` @ `5993213`.
**Назначение:** превратить накопленные ветки, исследования и модули в один связный, проверяемый цифровой организм, а не в коллекцию параллельных силосов.
**Статус документа:** план и triage-оценка. Проценты — не измеренный benchmark и не разрешение на release.

---

## 1. Живое состояние репозитория

| Показатель | Значение |
|---|---|
| Канонический source | `workpass70-source` |
| Source HEAD на момент прохода | `5993213` (2026-12-02) |
| Открытые PR | 272 |
| Draft PR | 217 |
| Stacked PR (base ≠ source) | 127 |
| Stale ≥ 14 дней | 206 |
| Duplicate-кластеры | 4 |
| Runtime TS-файлы | 768 |
| Runtime тест-файлы | 1641 |
| Runtime npm scripts | > 1600 |
| Semantic typecheck | PASS (`tsc`, app-lock) |
| Independent memory uplift | не доказан (`recallDelta=0` в прежних прогонах) |
| Release parity | UNVERIFIED; последний ZIP от 2026-10-19 |

Аудит: `docs/BRANCH_CONVERGENCE_AUDIT_2026-12-02.md` и `.json`.

### 1.1 Главный организационный риск

272 открытых PR и 300+ веток создают три проблемы:

1. **Потеря причинности.** Непонятно, какая ветка является актуальной версией механизма, а какая — устаревшим вариантом.
2. **Stacked-зависимости.** 127 PR стоят на других feature-ветках; merge по одному ломает базовые SHA.
3. **Дублирование.** 4 явных кластера (`branch-retirement-readonly`, `nk1-unified-embodiment-motor-2026-10-31`, `p0-runtime-checkpoint-envelope`, `workpass356-strict-tool-receipt-ingress-2026-10-26`) требуют выбора канонического варианта.

Правило: **сначала сходимость и evidence, потом новый код**. Новые ветки создаются только для независимо тестируемого инкремента.

---

## 2. Оценка прогресса

Проценты ниже — взвешенная инженерная оценка по доменам, а не измерение. Она отделяет **реализацию** от **независимой проверки и release readiness**.

| Домен | Реализация | Проверенность | Вес | Комментарий |
|---|---:|---:|---:|---|
| Сборка, CI, воспроизводимость | 88% | 72% | 12% | typecheck PASS; branch protection не enforced |
| Персистентность и непрерывность | 90% | 78% | 12% | закрыты 2 потери persisted state; нужен soak/restart |
| Память и retrieval | 84% | 58% | 15% | MemoryOS2/HMX сильны; independent uplift не доказан |
| Обучение и агентность | 84% | 62% | 13% | outcome verification есть; transfer/anti-forgetting не закрыты |
| Единый мозг и когнитивный цикл | 88% | 66% | 14% | новый nucleus/projection слой + замкнутый аллостаз |
| Воплощение, речь, аватар | 82% | 55% | 12% | контракты есть; browser/Android E2E не закрыт |
| Идентичность и личность | 86% | 64% | 10% | continuity/personality loops есть; longitudinal holdout нет |
| Безопасность и governance | 88% | 74% | 7% | fail-closed gates; license review pending |
| Исследовательская интеграция | 72% | 45% | 5% | intake ledger есть; воспроизведённых переносов мало |

**Взвешенная реализация: ~86.5%.**
**Взвешенная независимая проверенность: ~63%.**
**Интегральная готовность к цели «автономный цифровой организм»: ~74%** — потому что ключевые evidence gates (independent memory, learning transfer, device E2E, soak, identity holdout) остаются открытыми.

Прирост этого прохода: **+1.3 п.п. реализации** за счёт единого мозга, замкнутого контура и восстановления двух потерянных persisted-полей.

---

## 3. Целевая структура: один мозг, а не набор модулей

### 3.1 Карта «регион → канонический владелец → новый слой»

| Биологическая аналогия | Канонические владельцы | Структурный слой 2026-12-02 | Статус |
|---|---|---|---|
| Таламус и сенсорные входы | `ThalamocorticalGate`, `CognitiveKernelCoordinator` | `ThalamicNucleusRouter` (LGN/MGN/VPL/VPM/pulvinar/MD/anterior/TRN) | IMPLEMENTED/TESTED |
| Кора и ассоциативная интеграция | `P61`, `P64`, `CorticalHierarchyEngine`, `RecurrentWorkspaceV2` | `CorticalAreaGraph` (V1/A1/S1/PPC/insula/ACC/PCC/PMC/PFC) | IMPLEMENTED/TESTED |
| Гиппокамп и эпизодическая память | `MemoryOS2`, `AutobiographicalMemory`, `MultiTimescaleMemory`, `MemoryFabric` | SWR/replay слой — следующий проход | PLANNED |
| Миндалина и лимбическая оценка | `EmotionAppraisalEngine`, `ValuePlasticity`, `SocialWorldModel` | amygdala–vmPFC–striatum контур — следующий проход | PLANNED |
| Гипоталамус и аллостаз | `HypothalamicHomeostasisController`, `PredictiveAllostasis` | `HypothalamicNucleusDrives` + автономные эффекторы | IMPLEMENTED/TESTED |
| Интероцепция и островок | `InteroceptiveStateEstimator`, `P37EmbodiedSensorium` | `InteroceptiveEfferentLoop` (insula→ACC→body) | IMPLEMENTED/TESTED |
| Базальные ганглии | `BasalGangliaSelectionCircuit`, `ActionGateway`, `P64` | `BasalGangliaNucleusDynamics` (D1/D2/STN, территории) | IMPLEMENTED/TESTED |
| Мозжечок | `CerebellarPredictiveController`, `CerebellarBasalGangliaMotorLoop` | forward model + sparse credit уже есть | IMPLEMENTED |
| Нейромодуляция | `NeuromodulationSystem`, `P28PlasticitySubstrate` | `NeuromodulatorProjectionGraph` (VTA/LC/ACh/raphe → targets) | IMPLEMENTED/TESTED |
| Ствол мозга и сон | `BrainstemArousalSleepScheduler` | NREM/REM state machine — следующий проход | PLANNED |
| Язык и социальное познание | `LanguageOrgan`, `B288SocialPredictiveSelfOtherBrain` | distributed language network — следующий проход | PLANNED |

### 3.2 Замкнутый цикл

```text
Восприятие → Таламус (ядра/TRN) → Кора (feedforward)
    ↑                                   ↓
    │                            Гипоталамус + интероцепция
    │                                   ↓
    │                         Нейромодуляция (NE↑/5-HT↓ при стрессе)
    │                                   ↓
    └──────────── Базальные ганглии ← Кора/мозжечок
                                   ↓
                         Действие → исход → обучение
```

Ключевое отличие от прежней схемы: интероцепция и аллостаз **не параллельны**, а модулируют нейромодуляцию в том же такте. Это и есть «единый мозг» на уровне управляющего контура.

---

## 4. Десять параллельных проходов

Каждый проход имеет конкретную конечную цель и acceptance gate. Проходы можно вести одновременно, если они не нарушают зависимости.

### P1 — Сходимость веток и причинность

- **Цель:** к концу прохода у каждого открытого PR есть статус: canonical / duplicate / superseded / stacked / blocked / ready.
- **Действия:** branch audit, exact-head compare, duplicate resolution, stacked-цепочки, закрытие superseded с ссылкой на canonical.
- **Acceptance:** ≤ 30 active PR; 0 необъяснённых duplicate-кластеров; для каждого merge указан exact base/head.
- **Файлы:** `tools/branch-convergence-audit.mjs`, `docs/BRANCH_CONVERGENCE_AUDIT_*.md`.

### P2 — Персистентность и непрерывность жизни

- **Цель:** любое состояние, которое влияет на поведение, переживает kill -9 и restart без потери причинности.
- **Действия:** аудит всех `persisted.*` полей, round-trip тесты, checkpoint generation, recovery watchdog, journal cursor.
- **Acceptance:** 100% поведенческих владельцев имеют restore-регрессию; corrupt/partial state fail-closed.
- **Сделано:** `motorLearningLoop`, `hypothalamicHomeostasis`, `unifiedBrain`.

### P3 — Память и независимый retrieval

- **Цель:** положительный, воспроизводимый uplift на независимом RU/EN holdout.
- **Действия:** paired seeds, immutable holdout, same-corpus baseline, leakage audit, confidence intervals, forgetting controls.
- **Acceptance:** `recallDelta > 0` с интервалом, не пересекающим 0; нет утечки holdout; ресурсная стоимость в бюджете.
- **Запрет:** не менять пороги после просмотра holdout.

### P4 — Обучение и перенос

- **Цель:** verified outcome меняет поведение на **невиданных** задачах, без катастрофического забывания.
- **Действия:** P23 verified outcome ledger, causal replay, anti-forgetting ablations, transfer battery.
- **Acceptance:** transfer > baseline; forgetting в допустимых пределах; spoofed/late/duplicate evidence отвергается.

### P5 — Единый мозг и когнитивный цикл

- **Цель:** все критические регионы атласа имеют структурного владельца и замкнутые связи.
- **Действия:** nucleus/projection слои, SWR replay, NREM/REM, amygdala–vmPFC–striatum, language network.
- **Acceptance:** `ArtificialBrainAtlas` не имеет `critical` gaps; каждый новый слой имеет behavioral test и persistence.

### P6 — Воплощение и речь

- **Цель:** реальный browser/WebGL/Live2D/VRM E2E и Android/Termux audio E2E.
- **Действия:** Playwright визуальные проверки, viseme timing, interruption races, camera ingress через ActionGateway.
- **Acceptance:** записанный E2E-прогон с артефактами; не синтетическая фикстура.

### P7 — Идентичность и личность

- **Цель:** устойчивые предпочтения, autobiographical recall и явная ревизия убеждений на longitudinal holdout.
- **Действия:** B299 personality loop, B313 behavioral divergence, counterfactual controls.
- **Acceptance:** поведение отличается от контрольной личности; изменения объяснимы историей, а не случайностью.

### P8 — Автономность и инициатива

- **Цель:** ограниченная, проверяемая инициатива с внешним postcondition.
- **Действия:** B306 initiative ledger, ActionGateway approvals, cost/risk budgets, cancellation, ACK-loss reconciliation.
- **Acceptance:** каждое внешнее действие имеет receipt + независимый postcondition; duplicate replay идемпотентен.

### P9 — Безопасность, приватность, лицензии

- **Цель:** fail-closed границы и чистый release.
- **Действия:** auth/rate-limit, input quarantine, secret redaction, license/SBOM review, archive parity.
- **Acceptance:** human license decision; independent ZIP hash; source/ZIP parity; no secrets in artifacts.

### P10 — Исследовательская интеграция

- **Цель:** каждый перенос из внешнего проекта имеет provenance, ablation и решение.
- **Действия:** research intake ledger, isolated adapters, same-budget baseline, negative-result archive.
- **Acceptance:** только измеренный выигрыш без нарушения инвариантов; отказы записаны.

---

## 5. Что извлекать из внешних проектов и исследований

Таблица — очередь извлечения, а не заявление об интеграции.

| Источник | Механизм | Куда адаптировать | Ожидаемый эффект | Статус |
|---|---|---|---|---|
| Active Inference / pymdp (Friston) | expected free energy, precision weighting | `ActiveInferenceEngine`, `ActiveInformationGainController` | лучше выбор explore/verify под неопределённостью | частично есть; precision из NE/ACh — PLANNED |
| Mem0 / Letta (MemGPT) / Zep Graphiti | иерархическая память, graph retrieval, consolidation | `MemoryOS2`, `MemoryFabric`, `integration/letta`, `integration/mem0` | качество долгой памяти | адаптеры есть; independent uplift — OPEN |
| HippoRAG | hippocampal graph indexing + personalized PageRank | `MemoryFabric`, `MemoryOS2` | multi-hop recall | candidate |
| Titans (test-time memory) | surprise-gated memory write | `MemoryOS2` write policy | адаптация без forgetting | candidate |
| JEPA / I-JEPA / V-JEPA | latent prediction + EMA target + anti-collapse | `B261/B262` world models | устойчивый latent world model | candidate |
| DreamerV3 | RSSM + imagination + actor-critic | `B2519/B2520` | планирование в latent space | candidate |
| Complementary Learning Systems | fast hippocampal / slow neocortical replay | `MultiTimescaleMemory`, `MemoryOS2` | consolidation без interference | частично есть |
| Global Workspace Theory | competition, ignition, broadcast | `RecurrentWorkspaceV2`, `B282` | связность cognition | частично есть |
| Predictive coding (Rao & Ballard) | hierarchical precision-weighted PE | `CorticalHierarchyEngine` | лучшая фильтрация шума | частично есть |
| Neuromodulation (LC-NE, VTA, raphe) | source→target projections, phasic/tonic | `NeuromodulatorProjectionGraph` | аллостатическая регуляция | IMPLEMENTED/TESTED |
| HRM (Hierarchical Reasoning Model) | fast/slow recurrent modules | `P61/P64` | двухтемпоральное рассуждение | candidate |
| in-toto / TUF | subject/predicate binding, freshness | verified skill evidence | защита от подделки evidence | частично есть |
| Neko / OpenClaw / Lumina / Hexis / Conscio | плагины, delivery outbox, adaptation fabrics | `integration/*` | расширяемость и социальные каналы | адаптеры есть |

Правило переноса: **сначала failure mode и baseline, потом код**. Нельзя добавлять `nn.Module`/tensor-код в runtime, где нет tensor-слоя; переносятся политики, числа и правила.

---

## 6. Что сделано в этом проходе

1. Интегрирован donor PR #1247: 6 nucleus/projection слоёв + `UnifiedBrainSystem` + atlas closure.
2. Замкнут аллостатический контур: интероцепция/гипоталамус → нейромодуляция в том же такте.
3. Исправлена потеря `motorLearningLoop` и `hypothalamicHomeostasis` в `StateMigrations`.
4. Добавлена персистентность `unifiedBrain` в `OrganismCore` и checkpoint.
5. Добавлен branch convergence audit + тест + реальный отчёт по 272 PR.
6. Добавлены регрессии: closed-loop causality, recovery, OrganismCore restart round-trip.
7. Semantic typecheck PASS; red-тест подтверждает, что регрессия отвергает старое поведение.

Подробности: `docs/UNIFIED_BRAIN_CLOSED_LOOP_2026-12-02_RU.md`.

---

## 7. Следующие 10 конкретных задач

1. SWR-like replay scheduler: связать `HippocampalMemorySubstrate`/`MemoryOS2` с ночным replay и consolidation quota.
2. NREM/REM state machine в `BrainstemArousalSleepScheduler` + persistence + regression.
3. Precision bridge: `NeuromodulatorProjectionGraph` → веса `ActiveInferenceEngine` (ACh/NE).
4. Amygdala–vmPFC–striatum контур для limbic valuation и social salience.
5. Branch convergence: разобрать 4 duplicate-кластера и 127 stacked PR; закрыть superseded.
6. Independent RU/EN holdout с paired seeds и immutable split manifest.
7. Learning transfer battery + anti-forgetting ablation.
8. Real browser/WebGL/Live2D E2E с записанными артефактами.
9. Android/Termux audio + interruption E2E на целевом устройстве.
10. 24–72 h soak + restart/recovery + memory/CPU/latency traces.

---

## 8. Правила, которые нельзя нарушать

- Один canonical owner на capability; никаких вторых memory stores, action gateways или truth records.
- Любое изменение поведения — с регрессией, которая падает до фикса.
- Не заявлять recall uplift, device performance, autonomy или consciousness без независимого evidence.
- Не использовать holdout для настройки правил, промптов или порогов.
- Не удалять ветки и артефакты по внешнему сходству; сначала manifest и ссылки.
- Не путать наличие класса, зелёный unit-тест и release readiness.
- Сохранять negative results и отказы.
