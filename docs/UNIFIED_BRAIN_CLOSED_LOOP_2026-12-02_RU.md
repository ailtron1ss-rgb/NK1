# NK1 — замкнутый контур единого мозга и сохранение состояния (2026-12-02)

**Ветка:** `integration/unified-brain-closed-loop-20261202` (от `workpass70-source` @ `5993213`).
**Донор:** PR #1247, `aspect/unified-brain-substrate-20261130` (3 коммита, +1538/−8).
**Статус:** IMPLEMENTED + TESTED на синтетических регрессиях и `tsc`; не является заявлением о сознании, device E2E или release parity.

---

## 1. Что было не так

1. `ArtificialBrainAtlas` перечислял шесть `critical`-регионов с отсутствующими структурными возможностями: ядерные/проекционные уровни таламуса, базальных ганглиев, гипоталамуса, нейромодуляции, интероцепции и коры. Скалярные контроллеры были, но структурной композиции «один мозг» не было.
2. `UnifiedBrainSystem` донора вычислял интероцепцию и нейромодуляцию как параллельные ветви. Автономный/аллостатический выход не влиял на восходящую нейромодуляцию в том же такте, то есть контур оставался разомкнутым.
3. `StateMigrations` не переносил `motorLearningLoop` и `hypothalamicHomeostasis` из persisted state. `OrganismCore` записывал эти поля, но после рестарта они всегда восстанавливались как `undefined`. Это реальная потеря непрерывности обучения и гомеостаза.
4. Не было воспроизводимого инвентаря 272 открытых PR/веток: какие stacked, какие stale, какие дублируют друг друга.

## 2. Что изменено

### 2.1 Донорская структурная композиция

Перенесены и подключены к каноническому `CognitiveKernelCoordinator`:

- `NeuromodulatorProjectionGraph` — source→target проекции, тоническая/фазическая динамика, attack/release, десенситизация рецепторов;
- `ThalamicNucleusRouter` — LGN/MGN/VPL/VPM/pulvinar/MD/anterior/TRN, first- vs higher-order relay, cortical feedback;
- `HypothalamicNucleusDrives` — PVN/SON/ARC/LH/VMH/DMH/SCN и автономные эффекторы;
- `BasalGangliaNucleusDynamics` — D1/D2/STN, стриарные территории;
- `InteroceptiveEfferentLoop` — insula→ACC→автономная команда с loop error;
- `CorticalAreaGraph` — feedforward/feedback распространение и integration index;
- `UnifiedBrainSystem` — единый кадр, связывающий шесть слоёв.

`ArtificialBrainAtlas` теперь учитывает новых владельцев и снимает шесть structural gaps.

### 2.2 Замкнутый аллостатический контур

Порядок такта изменён: гипоталамические ядра и интероцептивный эффекторный контур вычисляются **до** нейромодуляции. Их автономный выход модулирует тонические уровни в том же такте:

- аллостатическая нагрузка и симпатическая активность повышают норадреналин и снижают серотонин;
- парасимпатическое восстановление возвращает оба уровня к базе;
- ацетилхолин получает интероцептивную салиентность и новизну;
- дофамин снижается при энергодефиците и аллостатическом стрессе;
- `coupling.allostaticNeuromodulation01` и reason-маркер `allostatic-neuromodulation` делают вклад наблюдаемым.

Это функциональная аналогия, а не биологическая реконструкция.

### 2.3 Восстановление непрерывности

- `StateMigrations` теперь переносит `motorLearningLoop`, `hypothalamicHomeostasis` и `unifiedBrain`.
- `OrganismCore` восстанавливает `unifiedBrain` в `CognitiveKernelCoordinator.restore()` и записывает его во всех трёх точках snapshot.
- Регрессия доказывает round-trip через реальный `OrganismCore` + `MemoryStateStore`: `unifiedBrain.ticks`, каналы нейромодуляции, `homeostasis.ticks` и `motorLoop.cycles` совпадают после рестарта.

### 2.4 Инвентарь веток

Добавлен `tools/branch-convergence-audit.mjs`:

- читает открытые PR через GitHub API;
- классифицирует ветки по категориям;
- нормализует даты/`rebased`/`vN`/`current`/`final` и находит кластеры-дубликаты;
- отмечает stacked и stale;
- выдаёт JSON и Markdown.

Текущий снимок: **272 открытых PR, 217 draft, 127 stacked, 206 stale, 4 duplicate-кластера**. Отчёт: `docs/BRANCH_CONVERGENCE_AUDIT_2026-12-02.md`.

## 3. Доказательства

```text
node --experimental-strip-types tests/unified-brain-substrate.mjs
{"pass":"UNIFIED_BRAIN_SUBSTRATE","verified":true,"invalidTickGuard":true,
 "dtBounds":true,"closedLoop":true,"persistence":true}

node scripts/typecheck-runtime.mjs
TYPECHECK=PASS mode=tsc compiler=app-lock

node --test tools/branch-convergence-audit.test.mjs
pass 1 / fail 0
```

Red-тест: при удалении двух строк миграции `motorLearningLoop` и `hypothalamicHomeostasis` та же регрессия падает с `actual: 0, expected: 4` на `homeostasis.ticks`. Значит тест действительно отвергает прежнее поведение, а не только подтверждает новое.

## 4. Границы доказательства

- Не доказаны: субъективное сознание, человеческая субъектность, независимый memory uplift, реальный browser/WebGL/Android E2E, 24–72 h soak, device performance, release parity.
- Числовые коэффициенты нейромодуляции — калиброванные управляющие эвристики, не физиологические измерения.
- `UnifiedBrainSystem` — структурная композиция и вычислительная аналогия, не анатомическая эквивалентность.
- CI на exact head ещё должен подтвердить прогон; локальный `tsc` и регрессии — необходимое, но недостаточное условие.

## 5. Следующие шаги

1. Добавить SWR-подобный replay-планировщик и связать его с `MemoryOS2`/`AutobiographicalMemory`.
2. Добавить NREM/REM state machine в `BrainstemArousalSleepScheduler` и связать с consolidation quota.
3. Связать `NeuromodulatorProjectionGraph` с precision-весами `ActiveInferenceEngine` (ACh/NE → epistemic/pragmatic).
4. Добавить amygdala–vmPFC–striatum контур для limbic valuation.
5. Провести branch convergence: закрыть/пометить 4 duplicate-кластера и stacked-цепочки после проверки exact head.
6. Прогнать independent RU/EN holdout и multi-seed retrieval; не продвигать retrieval без положительного `recallDelta`.
