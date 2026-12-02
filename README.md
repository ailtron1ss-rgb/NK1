# NeuroCore

Основной репозиторий проекта NeuroCore. Репозиторий хранит release-процессы и отчёты; полное дерево исходников текущей рабочей базы доступно в ветке `workpass70-source`.

## Текущий проход — 2 декабря 2026

- **Интеграционный PR:** [#1252 — замкнутый контур единого мозга и персистентность](https://github.com/ailtron1ss-rgb/NK1/pull/1252)
- **Трекер прогресса:** [docs/PROJECT_PROGRESS_TRACKER_2026-12-02_RU.md](docs/PROJECT_PROGRESS_TRACKER_2026-12-02_RU.md)
- **Многопроходная программа:** [NK1_MULTI_PASS_CONVERGENCE_PROGRAM_2026-12-02_RU.md](https://github.com/ailtron1ss-rgb/NK1/blob/aspect/unified-brain-closed-loop-20261202/docs/NK1_MULTI_PASS_CONVERGENCE_PROGRAM_2026-12-02_RU.md)
- **Аудит веток:** [BRANCH_CONVERGENCE_AUDIT_2026-12-02.md](https://github.com/ailtron1ss-rgb/NK1/blob/aspect/unified-brain-closed-loop-20261202/docs/BRANCH_CONVERGENCE_AUDIT_2026-12-02.md)
- **Кратко:** интероцепция и гипоталамический аллостаз теперь модулируют нейромодуляцию в том же такте; `unifiedBrain`, `motorLearningLoop` и `hypothalamicHomeostasis` переживают рестарт `OrganismCore`. Взвешенная реализация ~86.5%, независимая проверенность ~63%, интегральная готовность ~74%. Сознание остаётся UNKNOWN/UNRESOLVED.

## Актуальная сборка

- **Последний проверенный hotfix:** WorkPass70 Hotfix 1, 19 октября 2026.
- [Полный исходный архив в GitHub Releases](https://github.com/ailtron1ss-rgb/NK1/releases/tag/workpass70-hotfix1-2026-10-19)
- [Полное дерево исходников](https://github.com/ailtron1ss-rgb/NK1/tree/workpass70-source)
- [Отчёт WorkPass70 Hotfix 1](https://github.com/ailtron1ss-rgb/NK1/blob/workpass70-source/WORKPASS70_HOTFIX_1_REPORT_RU.md)
- [WorkPass71 validation run](https://github.com/ailtron1ss-rgb/NK1/actions/runs/39270770457)

SHA-256 полного архива:

```text
9effadfcf0d402b462dd9cf2fd5b5793742039c9260db80578be830952bf52eb  Neuro_Kurisu_WORKPASS70_HOTFIX1_2026-10-19.zip
```

## Исправления hotfix

- Графемная сегментация viseme timeline с сохранением UTF-16 offsets браузерного SpeechSynthesis.
- Корректная обработка combining marks, флагов, ZWJ emoji и последовательностей CR/LF/tab.
- Исправлена ошибка приоритета операторов в continuum-memory timescale score.
- Исправлены блокирующие ошибки UI typecheck и восстановлена успешная development-сборка приложения.

## Проверки

- Speech timeline: 11/11.
- App script regression suite: 229/229.
- App TypeScript check: PASS.
- App Vite development build: PASS.
- Runtime TypeScript check: PASS.
- Continuum timescale regression, speech interrupt gateway, Termux TTS concurrency, receipt reconciliation и organism smoke: PASS.

## Незакрытые release gates

Эта сборка — **implementation hotfix, не production-approved**. Не подтверждены production build вместе с миграцией БД, настоящий browser/Live2D E2E, синхронизация реального Android/Termux audio, независимый multi-seed retrieval uplift (текущий benchmark всё ещё показывает `recallDelta=0`), длительный soak и полный license review. Никаких выводов о субъективном сознании или общей интеллектуальной эффективности из этих тестов не делается.

## Стратегический мастер-план и трекер прогресса

- **Масштабный мастер-план интеграции и завершения проекта (30 фаз, 300 шагов):** [docs/NK1_FINAL_MASTER_PLAN_2026-10-28_RU.md](docs/NK1_FINAL_MASTER_PLAN_2026-10-28_RU.md)
- **Проверка полноты 30-фазного плана:** `bash scripts/verify-thirty-phase-master-plan.sh`

- **Мастер-план до полного завершения (160 шагов · 16 фаз):** [docs/NK1_COMPLETE_MASTER_PLAN_16_PHASES_RU.md](docs/NK1_COMPLETE_MASTER_PLAN_16_PHASES_RU.md)
- **Единая архитектура мозга (Unified Brain Architecture):** [docs/NK1_UNIFIED_BRAIN_ARCHITECTURE_2026-11-03_RU.md](docs/NK1_UNIFIED_BRAIN_ARCHITECTURE_2026-11-03_RU.md) (нейроанатомическое картирование и 11-фазный цикл)
- **Мастер-план (10 жизненно важных этапов):** [docs/NK1_FINAL_MASTER_PLAN_2026-10-30_RU.md](docs/NK1_FINAL_MASTER_PLAN_2026-10-30_RU.md)
- **Реестр статусов и отслеживание прогресса:** [docs/PROJECT_PROGRESS_TRACKER_2026-11-11_RU.md](docs/PROJECT_PROGRESS_TRACKER_2026-11-11_RU.md) (актуальная взвешенная зрелость: **88.5%**)
- **Модуль Единого Мозга (Unified Bio-Inspired Brain):** `runtime/neuro-kurisu/src/organism/brain/UnifiedBrainSystem.ts`
- **Многопроходный план развития и бионическая интеграция:** [docs/NK1_MULTI_PASS_ADVANCEMENT_PLAN_2026-11-06_RU.md](docs/NK1_MULTI_PASS_ADVANCEMENT_PLAN_2026-11-06_RU.md)
- **Стратегическая программа развития (Roadmap 2→4→3→1):** [docs/NK1_STRATEGIC_DEVELOPMENT_ROADMAP_RU.md](docs/NK1_STRATEGIC_DEVELOPMENT_ROADMAP_RU.md)
- **Анализ экосистемы доноров и адаптеров:** [docs/NK1_ECOSYSTEM_ANALYSIS_AND_ADAPTATION_RU.md](docs/NK1_ECOSYSTEM_ANALYSIS_AND_ADAPTATION_RU.md)
- **Спецификация соматического воплощения (2D/2.5D/3D):** [docs/NK1_KURISU_EMBODIMENT_SPECIFICATION_RU.md](docs/NK1_KURISU_EMBODIMENT_SPECIFICATION_RU.md)
- **Протокол продвижения статусов:** `PLANNED` → `IMPLEMENTED` → `TESTED` → `INTEGRATED` → `MEASURED` → `RELEASED`
- **Проверка воспроизводимости релизов (Этап 1):** `bash scripts/verify-release-reproducibility.sh`
- **Проверка полноты мастер-плана (16 фаз · 160 шагов):** `bash scripts/verify-master-plan-completeness.sh`
- **Проверка готовности организма (Этапы 1–10):** `bash scripts/verify-organism-readiness.sh`

## Следующий этап

Следующий крупный проход должен сосредоточиться на независимой оценке retrieval/learning: paired seeds, неизменяемый holdout, task success, regret, calibration, forgetting, catastrophic failures и ресурсная стоимость. Ничего не продвигать автоматически без устойчивого улучшения на независимом наборе.
