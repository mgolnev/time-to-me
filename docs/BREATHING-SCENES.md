# Дыхание: четыре крупные плитки

Обновлено локально 15 декабря 2026 года по последним замечаниям Михаила.

| Изменение | Результат |
| --- | --- |
| Отдельный раздел | В таббаре четыре пункта: «Сегодня», «Дыхание», «План», «Прогресс». Дыхательная карточка убрана с главной. |
| Изображения | Четыре новых пейзажа, свой для каждой практики. Они используются в каталоге и на всём фоне занятия. |
| Волна | Отрисовывается поверх пейзажа. Пройденная часть светлая, будущая приглушена; текущая точка подсвечена. |
| Текст | Убраны «В своём ритме», подпись под паузой и пояснение под волной. Управление паузой — круглая кнопка с доступным названием. |
| Каталог | Ровно четыре крупные плитки без отдельной выбранной карточки и без миниатюр. На широком экране две в ряд, до 700 px — одна в ряд. Запуск каждой практики расположен прямо внутри её плитки. |
| Управление | На плитке приостановленной практики — «Продолжить» и «Завершить». Продолжение запускается одним нажатием. Настройка ритма доступна через значок на плитке. |
| Длительность | Выбор 1/3/5/10 минут удалён. Общий обратный таймер остался: стандартные 5 минут для равновесия и расслабления, 3 минуты для сна и восстановления, с завершением полного последнего выдоха. |
| Завершение | «Завершить» сразу сохраняет фактическое активное время без подтверждения. Например, две минуты записываются как 120 секунд выполненной практики, без отметки о прерывании. Паузы в это время не входят. |
| Разделы | «Твои спокойные минуты» и «О практике» полностью удалены с экрана выбора. |
| Громкость | Выходной уровень дыхательного звука уменьшен на 70%: 30% прежнего усиления при том же положении ползунка. Это применяется и к ранее сохранённой громкости; повторный запуск не снижает её ещё раз. Звуковые сигналы других тренировок не менялись. |
| Переходы звука | Фэйд 240 мс в начале и конце каждой фазы сохранён. Он не добавляет задержек дыхания и не сдвигает таймер. |
| Офлайн | Новые изображения добавлены в service worker; версия кэша обновлена. |

## Локальный просмотр

[breathing-preview.html](sandbox:/Users/golnev/Downloads/времядлясебя/output/breathing-preview.html)

Предпросмотр открывается сразу на табе «Дыхание». Четыре новых фона и шрифты встроены в HTML. Настройки и история предпросмотра изолированы от общего журнала. Повторная сборка: `python3 scripts/preview-breathing.py`.

## Проверки

Прошли **57 связанных тестов**: модуль дыхания, его подключение к приложению, пауза и продолжение, звуковые огибающие, старые звуковые сигналы, главная, тренировки и обновление кэша. Проверены четыре плитки с четырьмя кнопками запуска, отсутствие удалённых разделов и выбора минут, снижение звука на 70%, продолжение одним нажатием и сохранение ровно 120 секунд при завершении через две минуты. Синтаксис JavaScript и `git diff --check` проходят.

Четыре исходных изображения просмотрены отдельно. Композицию готового интерфейса и субъективное звучание в браузере этой среды проверить не удалось из-за ранее установленных ограничений запуска локального сервера и доступа к `file:`. Просмотр и прослушивание на устройстве остаются необходимыми перед публикацией. Новых попыток обойти ограничения не было.

## Изображения

Созданы встроенным генератором изображений для этого проекта. Все четыре — 1024 × 1536; WebP занимают около 606 КБ суммарно. Оригиналы оставлены в `generated_images/`, приложение использует оптимизированные копии.

| Практика | Файл |
| --- | --- |
| Равновесие — утреннее озеро | [breath-balance-v1.webp](sandbox:/Users/golnev/Downloads/времядлясебя/app/dist/img/breath-balance-v1.webp) |
| Расслабление — бухта на закате | [breath-relax-v1.webp](sandbox:/Users/golnev/Downloads/времядлясебя/app/dist/img/breath-relax-v1.webp) |
| Перед сном — вечернее озеро | [breath-sleep-v1.webp](sandbox:/Users/golnev/Downloads/времядлясебя/app/dist/img/breath-sleep-v1.webp) |
| Восстановление — лесная заводь | [breath-recover-v1.webp](sandbox:/Users/golnev/Downloads/времядлясебя/app/dist/img/breath-recover-v1.webp) |

### Набор промптов

Общая часть:

> Use case: stylized-concept. Asset type: original full-screen background art for a personal breathing meditation app, NOT a UI mockup. Create a refined atmospheric painterly landscape with subtle paper texture, gently simplified natural shapes and lots of quiet spacious air, cohesive with a warm editorial wellness app using serif type.

Сцены:

- **balance:** A tranquil lake among distant hazy hills at early morning. Soft muted sage green, warm ivory, pale blue sky; a few fine reeds in the lower corners. Still reflective water and a low horizon; balance and spaciousness.
- **relax:** A quiet empty sea cove at golden hour, soft long ripples on the water, rounded pale rocks near the bottom corners, hazy coast. Dusty peach light, muted warm sand, soft sage shadows; deep relaxation.
- **sleep:** A tranquil lake at blue hour under an indigo sky, a small dim crescent moon high above, faintly misty silhouettes of mountains, soft reflections. Muted ink blue and lavender, subtle warm distant glow; quiet evening.
- **recover:** A calm wooded glade with a small still pond and soft ferns at the bottom, airy mist beyond, muted olive and sage trees receding into light. Late afternoon indirect light, soft warm ivory sky; rest and renewal.

Общие ограничения:

> Composition: portrait 2:3, immersive edge-to-edge landscape, generous uncluttered middle area and upper sky reserved for UI; clear scenic details in the lower third and edges. Soft low contrast, subtle depth, restrained saturation, sophisticated real natural beauty. No people, no text, no typography, no logos, no buttons, no wave line, no user interface. The landscape should still read well when center-cropped on a wide laptop screen.

На Amvera и другие внешние хостинги изменения не отправлялись.
