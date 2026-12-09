# GitHub → CI → Amvera

## Публикация

Push в `main` автоматически запускает `.github/workflows/ci.yml`: тесты на Node 24 и сборку Docker. После успешного CI событие `workflow_run` отправляется webhook в Amvera. Amvera получает `main`, собирает и запускает приложение.

Ветки разработки можно отправлять без публикации. Перед агентским push в main необходимо отдельное согласие Михаила согласно AGENTS.md.

Репозиторий: https://github.com/mgolnev/time-to-me. Приложение: https://vremya-dlya-sebya-golnev.msk1.amvera.tech/.

## Хранение данных

- Постоянный том Amvera подключён через `run.persistenceMount: /data`.
- Сервер хранит SQLite в `/data/time-to-me/journals.sqlite`.
- Данные журнала, личные ссылки и файлы SQLite не входят в Git и Docker-образ.
- При обновлении контейнера постоянный том должен сохраняться. Локально используется именованный Docker volume.
- Синхронизация и миграция: [CLOUD-JOURNAL.md](CLOUD-JOURNAL.md), [SYNC-OPTIMIZATION.md](SYNC-OPTIMIZATION.md).

После публикации проверяются CI, webhook delivery, /healthz, совпадение публичных ресурсов с коммитом и API синхронизации на отдельном тестовом журнале.
