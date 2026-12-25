# Публикация на GitHub Pages и Firebase

GitHub Pages отдаёт три страницы и их ресурсы. В Firestore хранятся каталог и бюллетени, а в Firebase Authentication — сессии голосующих и аккаунт организатора. Публичные итоги не создаются.

## Firebase

1. Создайте отдельный проект Firebase на тарифе Spark. Зарегистрируйте в нём веб-приложение «Комса Awards 2026». Firebase Hosting и Analytics для работы сайта не нужны.
2. Создайте базу Cloud Firestore `(default)` в режиме Native, редакция Standard. Выберите ближайший доступный регион: изменить его после создания базы нельзя. Используйте производственный режим с закрытым доступом по умолчанию.
3. Опубликуйте правила и индексы и включите способы входа командой `npm exec -- firebase deploy --only "firestore,auth" --project <ID-проекта> --non-interactive`. Укажите реальный ID явно: проект по умолчанию в репозитории предназначен для локального эмулятора.
4. Проверьте, что в Authentication включены Anonymous и Email/Password. В Authorized domains добавьте домен Pages, например `owner.github.io`, без `https://` и пути репозитория.
5. Создайте пользователя `<login>@organizer.komsa.invalid` в Authentication с новым паролем для облачного кабинета. Вход на сайте принимает только часть до `@` и пароль. Сохраните пароль в своём менеджере паролей или локально в `.local/`; используйте UID созданного аккаунта в таблице ниже.
6. Создайте начальные документы через Firestore Console. Значения `{}` — пустые поля типа map. Если документы уже есть, проверьте их содержимое перед изменениями.

| Документ | Поля |
| --- | --- |
| `admins/<UID>` | `role`: строка `organizer` |
| `settings/event` | `open`: `false`; `closedAt`: `null` |
| `catalog/private` | `revision`: целое число `1`; `nominations`: `{}` |
| `catalog/public` | `revision`: целое число `1`; `nominations`: `{}` |
| `adminReveals/settings` | `overrides`: `{}` |

`npm run seed` предназначен для эмулятора и не инициализирует облачный проект. Локальные снимки, бюллетени и пароли не нужны для публикации.

## GitHub Pages

1. Загрузите исходники в ветку `main` нового репозитория. На GitHub Free для Pages нужен публичный репозиторий. Проверьте список файлов: `.local/`, `.tools/`, `.env*` с реальными настройками и артефакты тестов не должны попасть в Git.
2. В Settings → Secrets and variables → Actions → Variables создайте переменные из конфигурации веб-приложения Firebase.

   | Переменная GitHub | Поле Web App |
   | --- | --- |
   | `VITE_FIREBASE_API_KEY` | `apiKey` |
   | `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
   | `VITE_FIREBASE_PROJECT_ID` | `projectId` |
   | `VITE_FIREBASE_APP_ID` | `appId` |

   Эти четыре значения входят в публичную сборку. Пароли, ключи сервисных аккаунтов и токены для этой сборки не нужны.

3. В Settings → Pages → Source выберите GitHub Actions. Запустите сборку **GitHub Pages** во вкладке Actions. Дальше изменения в `main` публикуются автоматически. Путь до сайта берётся из настроек Pages; задавать `VITE_BASE_PATH` вручную для Actions не нужно.
4. Откройте главную и страницы `vote/` и `admin/` по прямым ссылкам. Пока голосование ещё не открыто, в публичной части видно сообщение об ожидании. Войдите в кабинет и проверьте пустой каталог и нулевой счётчик бюллетеней.
5. Убедитесь, что у клиента без роли организатора нет доступа к списку чужих бюллетеней. Добавьте реальные номинации в кабинете. Когда всё готово, организатор открывает голосование сам.

Документация: [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), [тарифы Firebase](https://firebase.google.com/pricing), [правила Firestore](https://firebase.google.com/docs/firestore/security/get-started).
