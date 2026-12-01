# NK1 «Возрождение» — полный аудит проблем и незавершённых работ

**Дата аудита:** 1 декабря 2026  
**Проверенная сборочная ветка:** `revival/assembly`  
**HEAD:** `36ff1c2188bbe5bc70027906b4a5d8ff2fb488ad`  
**Базовая ветка:** `workpass70-source`  
**HEAD базы:** `cae8d1bc88285a8cf4d06bcddf5a9ff0dcd6438d`  
**Разница:** 66 коммитов впереди, 0 позади; PR #1246 остаётся открытым Draft.

## 1. Итог

Сборка содержит работающие основные контуры Runtime, App/UI, checkpoint/persistence, avatar browser pipeline и Termux startup profile. Однако считать проект полностью работоспособным нельзя.

Наиболее опасные обнаруженные проблемы:

1. CognitiveHealth checkpoint не проходит восстановление после перезапуска из-за несовместимости JSON-нормализации и строгого readback-сравнения.
2. ActionGateway допускает fail-open ветку для зарегистрированного, но не классифицированного high-risk tool: отсутствие permission class трактуется как отсутствие необходимости в approval.
3. HTTP-сервер вызывает `runtime.stop()` без `await`, а затем может выполнить `process.exit(0)` после закрытия HTTP-сервера или по таймеру.
4. Серверные HTTP-мутации Core не проходят через единый публичный сериализованный Runtime mutation queue; отдельный PR #1174 с такой интеграцией не включён в Revival.
5. Безопасный N.E.K.O. plugin message ingress присутствует как код, но его host-facing путь остаётся disconnected; соответствующий PR #1169 не включён.
6. В runtime wiring census остаются 62 orphan-модуля.
7. Полноценный semantic TypeScript typecheck Runtime в CI фактически не выполняется: шаг сообщает `TYPECHECK=DEGRADED` и использует Node strip-only syntax check.
8. Release/redistribution заблокированы состоянием лицензий и отсутствием одобрения владельцев источников.
9. Первичный архив `gearonone.zip` на 19 ноября не представлен в доступной файловой поверхности аудита; его содержимое и source parity не подтверждены.
10. Визуальный UI smoke проходит, хотя сам отчёт выставляет `visualCompletionVerified=false` и регистрирует внутренние переполнения.

**Итоговый статус:** ядро запускается и проходит большую часть CI, но есть подтверждённая ошибка restart, fail-open approval boundary, незафиксированный shutdown, неполное runtime wiring, неготовность release licensing и отсутствие ряда реальных device/holdout проверок.

## 2. Охват инвентаризации

GitHub recursive tree на HEAD перечисляет **10 848 файлов и 925 каталогов**. Дерево не было truncated.

Основные каталоги:
- `runtime/`: 4 980 файлов;
- `legacy/`: 3 443 файла;
- `docs/`: 854 файла;
- `research/`: 808 файлов;
- `app/`: 412 файлов;
- остальные файлы — инструменты, workflow, manifests, contracts и конфигурация.

Проведено:
- полный обход Git tree, путей, размеров, Git blob IDs, типов и каталогов;
- поиск повторяющихся blob ID и проверка case collisions;
- сверка активных веток, открытых PR, CI runs и ключевых workflow;
- анализ Runtime/Core, persistence, ActionGateway, server shutdown, CognitiveHealth, UI/Avatar, Termux startup, source/release manifests, SBOM, license review;
- сопоставление 75 аспектов и runtime wiring census;
- выборочный глубокий разбор исходников и тестов с точными участками.

**Важная граница:** полный структурный обход 10 848 файлов выполнен. Это не означает, что каждая строка каждого из 10 848 файлов вручную прочитана. Большие каталоги `legacy/` и `research/` прошли инвентаризацию, duplicate/path review и выборочную проверку; их полный семантический разбор остаётся отдельной работой. Не буду выдавать структурную инвентаризацию за полный line-by-line аудит.

## 3. Подтверждённые P0 — блокеры надёжности, безопасности и выпуска

### F-001 — CognitiveHealth restore/readback несовместим с JSON checkpoint

**Приоритет:** P0 · **Статус:** подтверждённый текущий failure.

Файлы:
- `runtime/neuro-kurisu/src/organism/cognition/CognitiveImmuneSystem.ts`
- `runtime/neuro-kurisu/src/organism/core/OrganismRuntime.ts`
- `runtime/neuro-kurisu/tests/cognitive-health-runtime-integration.mjs`

В `restoreHealth()` нормализатор создаёт собственные optional-поля со значением `undefined`: `recoveredAt`, `review`, `review.evidenceRef`, `reviewer`, `evidenceRef`. При JSON сериализации `undefined`-поля удаляются. После restore они появляются снова как собственные ключи объекта. Runtime сравнивает фактический snapshot с декодированным envelope через `isDeepStrictEqual`, поэтому логически эквивалентные JSON-состояния считаются разными.

Падение зафиксировано в GitHub Actions **NK1 Cognitive Health Runtime Supervision run #941**: `runtime-checkpoint-owner-restore-readback-mismatch:cognitiveHealth`, точка отказа — `OrganismRuntime.ts:709`.

Последствие: после записи CognitiveHealth observations/signals/reviews Runtime может отказать при повторной инициализации из canonical checkpoint.

Что исправить:
- формировать restore snapshot в той же canonical JSON-форме, что и envelope;
- не добавлять absent optional keys со значением `undefined`;
- добавить round-trip тест на signal без review, signal с review, recovered signal и event без optional reviewer/evidenceRef;
- тестировать реальный cold restart, а не только отдельный owner codec.

### F-002 — ActionGateway: fail-open для неизвестного high-risk permission class

**Приоритет:** P0 · **Статус:** текущий код требует исправления.

Файл: `runtime/neuro-kurisu/src/organism/system/ActionGateway.ts`.

Текущий resolver возвращает `system` при `destructive === true`, но сам по себе не выводит system approval из флагов `requiresIdempotencyKey`, `requiresUndoFirst` и `undoFirst`. Эти флаги используются отдельной проверкой durable idempotency/undo, но это не одно и то же, что human/system approval.

Если зарегистрированный tool не имеет явного/inferred permission class и не помечен `destructive=true`, resolver возвращает `null`; путь `consumeDirectActionApproval()` в этом случае допускает исполнение без approval ticket.

Открытый Draft PR #1187 заявляет исправление этого поведения, но его diff в текущем состоянии не меняет `ActionGateway.ts`; blob исходника совпадает с Revival. Diff содержит тестовое изменение, а заявленная реализация fail-closed fallback в сборочный исходник не вошла.

Что исправить:
- default-deny/system approval для неизвестных инструментов с любым high-risk/mutation/undo/idempotency признаком;
- fail-closed при неизвестном permission class;
- тесты на opaque tool id + `requiresUndoFirst`, opaque capability + `requiresIdempotencyKey`, отсутствие approval ticket, одноразовое разрешение и отказ после повторного использования;
- проверить, что governance report и listTools показывают тот же effective permission, что и execution path.

### F-003 — shutdown не дожидается durable stop Runtime

**Приоритет:** P0 · **Статус:** подтверждено кодом.

Файл: `runtime/neuro-kurisu/src/server/server.mjs`, финальный shutdown handler около строк 2970–2990.

Текущая последовательность вызывает `runtime.stop();` без `await`, затем закрывает HTTP server и вызывает `process.exit(0)` из close callback. Дополнительный forced-exit таймер может завершить процесс, пока асинхронный Runtime stop/flush ещё не завершён.

Открытый Draft PR #1244 добавляет отдельный shutdown durability coordinator, но его изменения в текущую Revival-ветку не интегрированы.

Последствие: потеря последних записей OperationalJournal, sidecar mirrors, незавершённых checkpoint/continuity операций при SIGTERM, закрытии Termux или аварийном завершении процесса.

Что исправить:
- перестать принимать новые запросы;
- дождаться in-flight HTTP handlers;
- сериализованно завершить активные Runtime операции;
- `await runtime.flush()` и `await runtime.stop()`;
- получить финальную durability receipt;
- закрывать сервер и вызывать exit только после подтверждённого завершения;
- forced exit разрешать только после явного timeout/error receipt, не маскируя его exit code 0.

### F-004 — release/redistribution заблокированы лицензиями и правами владельцев

**Приоритет:** P0 для выпуска · **Статус:** подтверждено текущим `contracts/RELEASE_LICENSE_REVIEW.json`.

Проблемы:
- root `LICENSE` отсутствует;
- Runtime license заявляет private/all-rights-reserved;
- root project status — `NOASSERTION`;
- `redistributionApproved=false`;
- 8 source archive records не имеют подтверждённой лицензии/прав;
- 11 repository license/notice records остаются pending в текущем review JSON;
- locked npm dependency count — 477, в `SBOM.final.json` — 472 components; расхождение на 5 записей не объяснено;
- открытый Draft PR #1245 содержит owner-rights review, но не является завершённым human authorization receipt;
- remote 3D GLB asset должен иметь отдельную подтверждённую лицензию и provenance.

Последствие: нельзя считать собранный ZIP юридически готовым публичным релизом или свободно перераспределять донорские материалы.

Что исправить:
- получить human authorization по каждому upstream/source archive;
- заполнить root/runtime лицензии и NOTICE;
- отдельно разрешить модели/текстуры/голосовые assets;
- синхронизировать SBOM и locked dependency inventory;
- запустить final release license audit на точном финальном commit.

### F-005 — первичный donor `ge ar one.zip` не вошёл в доказанную цепочку происхождения

**Приоритет:** P0 для полноты сборки · **Статус:** исходный байтовый источник не подтверждён этим аудитом.

В Git tree текущего Revival нет пути с именем `gearonone`. В репозитории есть 8 других archive artifacts/source archive records, а `SOURCE_ARCHIVE_INDEX_2026-10-08.json` старше пользовательского архива 19 ноября. В текущей файловой поверхности File connector не вернул читаемый attachment handle или байты пользовательского архива.

Следствие: нельзя доказать, что все ветки, файлы и release-пayload из пользовательского `ge ar one` разобраны и перенесены. Я не подменял его другими архивами и не объявляю parity подтверждённым.

Что исправить:
- получить реальный backing file/bytes исходного архива;
- записать SHA-256, размер, archive central directory, все branches/tags/heads;
- сравнить его со сборочной веткой и release manifest;
- завести per-file provenance для всех extracted/integrated/skipped items.

## 4. P1 — блокеры полноценной функциональности и интеграции

### F-006 — серверные Core mutations не сериализованы через Runtime queue

Файлы:
- `runtime/neuro-kurisu/src/server/server.mjs`
- `runtime/neuro-kurisu/src/organism/core/OrganismRuntime.ts`
- `runtime/neuro-kurisu/src/organism/core/OrganismCore.ts`

В текущем Runtime нет публичного `runSerializedCoreMutation()`; серверные governance/Will/Hexis/approval handlers напрямую вызывают Core mutations и checkpoint/flush. Открытый Draft PR #1174 добавляет такую serialization boundary вместе с crash-safe continuity/approval mutation, но ветка PR заметно отстаёт от Revival и напрямую не интегрирована.

Риск: внешняя HTTP mutation пересекается с cognitive batch/checkpoint, получает persistence-busy/409 либо оставляет частично зафиксированное состояние.

Что исправить: один Runtime mutation facade для всех write routes; запрет прямых Core mutations из server routes; конкурентный HTTP-vs-cognitive-cycle test.

### F-007 — N.E.K.O. plugin ingress существует как набор модулей, но не как доказанный live host route

Orphan/candidate modules:
- `NekoPluginEventBridge.ts`
- `NekoPluginGatewayRuntime.ts`
- `NekoPluginManifestPolicyRegistry.ts`
- `PluginGatewayAdapter.ts`
- `PluginMessageIngress.ts`

Эти файлы входят в runtime wiring orphan baseline. Отдельные adapter/unit workflows проходят, но тесты напрямую импортируют модули; это не доказывает, что пользовательское plugin message действительно проходит от HTTP/host ingress через authorization, quarantine и ActionGateway.

Открытый Draft PR #1169 содержит Host-facing plugin ingress/quarantine, но не интегрирован в Revival и основан на сильно отставшей ветке.

Что исправить: реальный host route → authenticated envelope → input quarantine → manifest policy → ActionGateway → persisted receipt; end-to-end test через server entrypoint.

### F-008 — G3 perception: host-issued proof of real observation не закрыт

Файлы/направления:
- `runtime/neuro-kurisu/src/organism/world/WorldModel2Contract.ts`
- `EmbodiedInteractionController.ts`
- perception/evidence admission routes
- PR #1204

Текущие тесты подтверждают отдельные evidence contracts, но независимое доказательство реального camera/device/file observation от host не закрыто. В aspect registry live sensor grounding и device E2E остаются незавершёнными. PR #1204 добавляет host-issued perception proof, но не интегрирован.

Что исправить: различать model-generated claim, UI/device telemetry, host-attested observation и independently verified evidence; G3 принимать только по последним двум при наличии проверяемого receipt.

### F-009 — Runtime TypeScript check в CI — syntax-only, не semantic typecheck

Файлы:
- `runtime/neuro-kurisu/scripts/typecheck-runtime.mjs`
- `runtime/neuro-kurisu/package.json`
- `runtime/neuro-kurisu/tsconfig.clean.json`
- `runtime/neuro-kurisu/src/node-shims.d.ts`

На текущем NK1 Unified Organism Runtime run #4381 шаг сообщает `TYPECHECK=DEGRADED mode=node-strip-syntax-only files=760`. В Runtime workspace нет установленного TypeScript compiler dependency; fallback удаляет/проверяет TS syntax, но не выполняет semantic type analysis. Workflow при этом остаётся зелёным.

Что исправить:
- закрепить TypeScript compiler в lockfile/devDependencies или workspace-level toolchain;
- запускать `tsc --noEmit -p tsconfig.clean.json` в обязательном CI;
- сделать отсутствие compiler failure, а не warning;
- отдельно тестировать custom `node-shims.d.ts` и Node 24/22 types.

### F-010 — 62 runtime modules не достигаются из канонических entrypoints

Текущий census:
- canonical modules: 712;
- connected: 650;
- unresolved/orphans: 62;
- connection ratio: 0.9129;
- baseline allowlist: 64; два пути были отмечены как resolved, но baseline не уменьшен автоматически.

Главные группы:
- body/grounded interaction;
- N.E.K.O. plugin ingress/gateway;
- learning, code assimilation, replay buffer, promotion gate;
- memory evaluation adapters;
- research engines/citation graph;
- 3D skeletal kinematics/pose IK/multi-effector IK/trajectory limiter;
- world model contract;
- aspect fabric/graph.

Runtime Wiring workflow печатает `RUNTIME_WIRING=FAIL` из-за 62 orphan modules, но затем допускает их как known baseline и завершает strict census успешно. Это значит, что green wiring check не означает, что все canonical modules подключены.

Полный path ledger: `Прогресс/state/86_RUNTIME_ORPHANS_2026-12-01.csv`.

### F-011 — orphan baseline не требует автоматического уменьшения

Файл: `runtime/neuro-kurisu/scripts/runtime-wiring-baseline.json`; тест: `runtime/neuro-kurisu/tests/runtime-wiring-census.mjs`.

Тест блокирует появление новых orphan paths, но не требует вычёркивать resolved modules из baseline. В текущем census actual orphan count уже 62, baseline содержит 64. Поэтому метрика допускает устаревшие записи и годами может оставаться зелёной.

Что исправить: CI должен требовать baseline = actual orphan set; каждый resolved path удалять в том же commit; каждый оставшийся orphan иметь owner, reason, target milestone и expiration date.

### F-012 — checkpoint envelope охватывает только пять Runtime owners

Текущий canonical envelope охватывает World, OpenLoop, CognitiveSpine, RiskAwareRecovery и CognitiveHealth. Runtime при этом использует и другие persistable sidecar stores (в частности procedural-skill, synaptic-matrix, retry/backoff и связанные repair/projection состояния), которые живут отдельными persistence paths.

Что ещё не доказано:
- общая generation для всех sidecar stores;
- rollback всех владельцев при частичном save failure;
- автоматическое восстановление stale sidecar mirrors;
- repair/replay после crash между отдельными save operations.

Что исправить: единый owner registry, generation/checkpoint ID на каждом sidecar, strict generation coherence, repair queue и multi-store crash injection tests.

### F-013 — 225 test files помечены как unreferenced candidates

Текущий runtime test coverage inventory:
- test files found: 1 640;
- directly referenced runnable files: 1 415;
- unreferenced candidates: 225;
- package script count: 1 948;
- missing references: 0.

225 candidates не следует автоматически удалять: часть может запускаться напрямую из workflow, быть fixture/historical/manual. Но сканер не делает полный crosswalk всех test files ↔ package scripts ↔ workflow YAML ↔ PR-only workflows, поэтому не доказывает, что эти тесты реально исполняются.

Что исправить: для каждого из 225 файлов указать runner, workflow, статус (active/fixture/manual/legacy/dead) и причину; непокрытые critical tests включить в обязательный suite.

### F-014 — UI browser smoke зелёный, но visual completion не подтверждён и внутренние overflow не блокируют CI

Файлы:
- `app/scripts/full-app-ui-browser-smoke.mjs`
- `.github/workflows/nk1-full-app-ui-browser-smoke.yml`

Run #671 проходит функциональные browser checks, но отчёт выставляет `visualCompletionVerified=false`. В overflow report присутствуют:
- avatar/Live2D/Original3D content с внутренней шириной около 1 262 px внутри узкой панели 280/366 px;
- status/debug label шириной около 1 250 px;
- внутренние input/code areas, требующие отдельного layout treatment.

Smoke проверяет page/document width, но внутренние overflow offenders записывает как отчёт и не превращает в fail. Часть горизонтальных pre/code areas может быть намеренно scrollable; avatar/status clipping требует визуальной корректировки.

Что исправить: отдельные mobile/desktop assertions на clipping, focusability, label wrapping, scroll regions и screenshot review; визуальную completion подтверждать только после прохождения этого gate.

### F-015 — 3D Avatar зависит от внешнего hosted GLB

Файлы:
- `app/scripts/verify-hosted-kurisu-model.mjs`
- `app/scripts/avatar-3d-browser-acceptance.mjs`
- `app/src/components/avatar/AvatarStage.tsx`

В Git tree нет bundled `.glb/.vrm/.gltf` model payload; preflight проверяет удалённую hosted model по URL/hash. Это обеспечивает проверку сетевого asset, но делает 3D preview зависимым от доступности внешнего host. В license review права на этот asset должны быть отдельным доказанным пунктом.

Avatar 3D browser run использует software/WebGL CI; в acceptance report `physicalDeviceAcceptance=false`. 3D test PASS не равен Android hardware acceptance.

### F-016 — полноценная humanoid IK/finger articulation/3D motion не закрыта

В runtime wiring baseline остаются skeletal modules:
- `SkeletalKinematics3D.ts`
- `SkeletalMultiEffectorIK3D.ts`
- `SkeletalPoseIK3D.ts`
- `SkeletalTrajectoryLimiter3D.ts`

Draft PR #1164 и avatar audit указывают на незавершённость rig/secondary motion/PBR control integration. Текущий 3D renderer/preview существует, но это не доказательство полного humanoid motion stack или полноценной 3D social interaction.

### F-017 — физический Termux/Android acceptance отсутствует

Текущий Termux startup smoke выставляет `TERMUX_VERSION` на Linux GitHub runner. Он доказывает, что launcher не требует Python и поднимает Runtime/UI/gateway в таком профиле. Он не проверяет:
- настоящий Android ARM64 Node 22.12+;
- фактическую установку всех optional native packages на Android;
- Termux:API, mic, camera, Android TTS/STT;
- реальную работу directory fsync на Android filesystem;
- power-loss/cold-restart/device soak.

Особый риск: в production FileStateStore/OperationalJournal directory fsync принудителен. Если конкретная Android filesystem не поддержит directory fsync, write может fail closed. Это правильно для durability, но требует device acceptance.

### F-018 — learning subprocess не является OS/container sandbox

Файл: `runtime/neuro-kurisu/src/organism/learning/LearningProcessSupervisor.ts`.

Environment filtering и timeout полезны, но не создают sandbox файловой системы, сети, kernel/user privileges, контейнера или VM. Если generated/untrusted learner code исполняется с тем же OS user, оно наследует доступ к доступным этому user ресурсам. Перед включением автономного code execution нужна отдельная OS/container/VM isolation boundary.

### F-019 — Memory independent holdout не закрыт

Aspect registry отмечает independent holdout как PLANNED; прежний memory evaluation фиксирует `recallDelta=0` и отсутствие доказанного uplift относительно baseline retrieval. Наличие MemoryOS2 и retrieval modules не доказывает, что система лучше baseline на независимой RU/EN выборке.

Нужно: immutable RU/EN source-clustered holdout, paired seeds, Recall@k/Precision@k/MRR, leakage check, confidence intervals, temporal/generalization split, reproducible artifact.

### F-020 — длинный autonomy soak и continuous-development loop не доказаны

Aspect registry держит `autonomy-soak` и `continuous-development` в PLANNED. Короткие CI cycles не заменяют multi-hour/day soak, инициативу с explainable cause, recovery после provider outage, memory consistency после cold restart, bounded resource usage и human override audit.

### F-021 — N.E.K.O./external connectors неполны

В aspect registry остаются PLANNED/неподтверждёнными:
- N.E.K.O. full host/plugin gateway;
- Firecrawl;
- TinyFish;
- Context7;
- Supabase;
- MongoDB;
- Redis.

Некоторые адаптеры/контракты уже присутствуют, но наличие библиотек и adapter tests не означает, что все сервисы подключены, credentials/configuration установлены, live permissions verified и E2E acceptance закрыт. В Termux research Python bridge намеренно возвращает HTTP 503 по умолчанию.

### F-022 — Cognitive Parliament / Intent Compiler / unified brain substrate не сведены в единый завершённый путь

Открытые ветки/PR:
- #1146 — Cognitive Parliament + Intent Compiler pair;
- #1247 — unified brain substrate/projection.

Эти PR не являются частью текущей canonical сборки как завершённые merge. В PR #1247 зафиксированы незакрытые cortex association, независимая evaluation и durable Core persistence. Logical role split нельзя автоматически считать независимыми моделями: роли могут использовать общий backend family.

### F-023 — SelfAuthorship и MemoryOS2 integrity gates ещё не приняты как финальные release gates

Открытые кандидаты:
- #1162 — SelfAuthorship gate on verified execution;
- #1153 — MemoryOS2 integrity gate.

Пока эти gates не завершены и не интегрированы, нельзя считать все autonomous learning/self-authorship transitions доказанными только по факту наличия соответствующих классов и тестов.

## 5. P2/P3 — структурные, evidence и release-process проблемы

### F-024 — Release Archive Manifest устарел относительно текущего runtime tree

`RELEASE_ARCHIVE_MANIFEST.json` generated 19 октября и содержит 4 261 file entry. В текущем runtime tree 4 980 файлов; 719 current runtime paths не покрыты этим старым manifest. Среди пропусков есть source modules, test/scripts и resource files.

Это не доказывает, что каждый из 719 файлов обязан попасть в production archive, но доказывает, что текущий release manifest не описывает сегодняшнее дерево. Перед выпуском его нужно пересоздать и классифицировать все 719 path differences.

### F-025 — SBOM/locked dependency inventory расходятся

В review JSON: 477 locked npm components. В `contracts/SBOM.final.json`: 472 components. Расхождение в 5 компонентов должно быть объяснено и закрыто до release gate.

### F-026 — duplicate blob groups не имеют единого canonical-source register

Точное совпадение Git blob SHA выявило 93 repeated groups / 209 paths:
- 74 группы затрагивают legacy snapshots/archive copies;
- 9 групп — runtime;
- 10 групп — app.

Часть duplicates намеренная (архивные snapshots, Live2D compatibility aliases, shared assets), поэтому удалять их автоматически нельзя. Проблема — нет единой per-asset/per-module записи canonical path, alias reason и upstream provenance.

### F-027 — source/release/audit metadata устарели и говорят о разных ревизиях

Обнаружены разные временные срезы:
- `SOURCE_ARCHIVE_INDEX_2026-10-08.json` — 8 октября;
- `RELEASE_ARCHIVE_MANIFEST.json` — 19 октября;
- `FUNCTION_REALITY_GRAPH.json` — 8 октября;
- `FUNCTION_PASSPORTS_203.json` — 11 сентября;
- `SEMANTIC_COVERAGE_AUDIT.json` — 13 октября;
- `engineering-os/aspect-inventory.v1.json` — 23 ноября;
- `engineering-os/aspects.v1.json` ссылается на observedSourceHead, отличный от текущего HEAD;
- `README.md`, `AGENTS.md`, `NEUROCORE_START_HERE.md` имеют handoff/checkpoint от 20–21 ноября.

Старые metrics нельзя использовать как текущую completion percentage. Исторический function graph, например, отмечал 600 priority-unreachable functions; function passport strict-verified rate около 0.48%; semantic coverage verified rate около 0.53% и evidence coverage около 0.57%. Эти проценты устарели и требуют regeneration, а не прямого переноса в текущий статус.

### F-028 — 75 аспектов связаны в governance graph, но это не runtime proof

Текущий аспект snapshot:
- 75 aspects;
- 61 IMPLEMENTED;
- 11 PLANNED;
- 1 BLOCKED;
- 1 TESTED;
- 1 CONNECTED.

Readiness inventory:
- 48: owner + tests + branch;
- 7: owner + branch;
- 17: owner + tests;
- 3: owner only.

То есть 10 аспектов не имеют привязанного test evidence, 20 — branch provenance, 3 — ни одного из этих доказательств. Кроме того, aspect graph connection означает связь в governance graph, а не достижимость из runtime entrypoint; 62 orphan modules это подтверждают.

### F-029 — 271 открытый PR, 216 из них Draft

Открыто 271 PR (страницы GitHub API 100 + 100 + 71), 216 Draft. Это создаёт значительную очередь неканонических решений. Среди важных веток есть PR, отстающие от Revival на десятки/сотни коммитов:
- #1244 shutdown durability;
- #1174 serialized mutations/ContinuityLedger;
- #1169 plugin ingress;
- #1204 host proof perception;
- #1146 brain/intent integration;
- #1245 owner rights;
- #1247 unified brain substrate.

Их нельзя сливать целыми ветками: требуется per-file diff, dependency and provenance review, selective cherry-pick/rebase.

### F-030 — монолитные центральные файлы затрудняют безопасную интеграцию

Крупные узлы:
- `OrganismCore.ts` — около 14 283 строк;
- `OrganismRuntime.ts` — около 3 760 строк;
- `server.mjs` — около 2 995 строк;
- крупные JSON graph/passport/semantic audit files.

Это не самостоятельная runtime failure, но высокий change blast radius, усложнение review, больше риск регрессии при добавлении subsystem-level behaviors.

### F-031 — модельные и provider dependencies не являются self-contained

В репозитории нет bundled local LLM weights, bundled 3D GLB/VRM и полного набора native Android audio/model dependencies. Для ряда режимов нужны external hosted model/provider keys/endpoints и сеть. Без них система переходит в fallback/disabled modes. Это должно быть явно отражено в deployment profiles и capability readiness, а не считаться полной автономной работой «из коробки».

### F-032 — тестовые PASS не равны реальному устройству/провайдеру

Текущие green runs в основном выполняются на GitHub Linux/Node runner, synthetic fixtures, mocked services и software WebGL. Не подтверждены реальным физическим устройством:
- Android Termux ARM64 install/cold restart;
- microphone/camera/Android TTS/STT;
- actual GPU/WebGL frame pacing;
- 3D body IK/skin deformation and contact;
- long-running autonomous operation;
- real upstream plugin/provider credentials and recovery from real network failures.

## 6. CI и качество доказательств

На точном HEAD `36ff1c2188bbe5bc70027906b4a5d8ff2fb488ad` GitHub Actions показывает 70 runs, 69 success и 1 failure. Отдельно важны:
- Cognitive Health Runtime Supervision run #941 — failure;
- NK1 Unified organism runtime run #4381 — overall success, но Runtime typecheck degraded;
- Runtime Wiring Census run #328 — actual 62 orphans, accepted by known baseline;
- Full App UI Browser Smoke run #671 — success, но visual completion false/overflow report;
- Avatar 3D Browser Acceptance run #771 — software WebGL path, physical-device acceptance false.

CI сейчас полезен как регрессионный контур, но его зелёный статус не означает:
- 100% runtime wiring;
- semantic TypeScript correctness;
- visual completion;
- hardware/device acceptance;
- source/legal readiness;
- complete feature integration.

## 7. Что исправлять первым

**Порядок P0:**
1. CognitiveHealth restore canonical-shape bug и реальный cold restart test.
2. ActionGateway high-risk fail-closed approval.
3. awaited shutdown coordinator и final durability receipt.
4. serialized server mutation queue + ContinuityLedger integration.
5. owner license/redistribution gate и current SBOM.
6. получить/аудировать исходный `ge ar one.zip` и доказать donor parity.

**Следом P1:**
7. semantic TypeScript compiler в обязательный CI.
8. сократить runtime wiring orphan set, начиная с plugin ingress, skeletal/learning modules.
9. host-issued perception proof.
10. global checkpoint generation/sidecar repair.
11. UI overflow/visual completion.
12. Termux device acceptance, Android fsync, audio/camera.
13. independent memory holdout, autonomy soak, continuous-development.

**Затем P2:**
14. rebase/selective integration открытых PR;
15. regenerate release manifest/SBOM/function/aspect audits;
16. canonical duplicate map;
17. split Core/Runtime/Server monoliths;
18. refresh README/Start Here/AGENTS/current release docs.

## 8. Реестры

- `Прогресс/state/FULL_REPOSITORY_AUDIT_FINDINGS_2026-12-01.csv` — проблемы с приоритетом, путями, evidence и следующими действиями.
- `Прогресс/state/FULL_REPOSITORY_AUDIT_ORPHANS_2026-12-01.csv` — все paths из текущего orphan baseline.
- `Прогресс/state/FULL_REPOSITORY_AUDIT_ASPECTS_2026-12-01.csv` — все 75 аспектов с status/owner/dependencies.
- Этот отчёт — `Прогресс/86_FULL_REPOSITORY_AUDIT_2026-12-01.md`.

**Код проекта в этом проходе не изменялся.** Добавлены только audit reports/registers. Исходная ветка `workpass70-source` не менялась.
