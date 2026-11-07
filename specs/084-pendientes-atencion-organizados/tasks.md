# Tasks

- [x] Add `attentionReviewedMessageId` to the conversation schema and a
  nullable MariaDB migration; append journal entry `0018`.
- [x] Exclude a conversation only while its reviewed ID equals the latest
  inbound message; preserve tenant, date, group, test, reseller and personal
  exclusions.
- [x] Add server-side candidate recalculation and an authenticated POST for
  selected message snapshots or an authenticated all-pending snapshot; compare
  inbound IDs again during each update to protect arrivals during the operation.
- [x] Organize UI rows under reason headings, add page selection, selected-batch
  action and confirmed all-pages action with affected count.
- [x] Review migration, tenant-scoped query and UI/API behavior in code; type,
  lint and production build gates are run before deploy. No automated tests are
  added or run.
- [x] Bump release to `1.10.77`; commit `90052e9` published to `strbx/main` and
  `strbx/feat/daily-conversation-learning`. VPS health reports `1.10.77` with
  verified commit `90052e9`; migration `0018` applied at startup.
