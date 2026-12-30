# Changelog

All notable changes are recorded here. Versions follow [Semantic Versioning](https://semver.org): while the version is below 1.0.0, a minor release may include breaking changes.

## [0.13.1] - 2026-12-30

- Built against and checked on Paseo 0.23.2. Still runs on Paseo 0.21.1 or later.

## [0.13.0] - 2026-12-12

- When an agent leaves a Datawise request waiting for your approval, Paseo shows a notification ("Datawise request waiting") that opens that agent's chat, where the request footer leads to it. Nothing is shown while you are already looking at that chat.
- Agents whose provider cannot take plugin tools no longer get Datawise tools, and a tool your provider's Paseo tool policy blocks is left out of the agent's session.
- Datawise preferences show one muted line per provider whose tool policy blocks Datawise tools, such as "Blocked by tool policy for codex: datawise_query, datawise_read".
- Datawise text follows Paseo's text size setting: labels, buttons, tables, the SQL editor and the chat footer grow and shrink with it.
- The README explains how to mark Datawise as a required plugin on a shared daemon.

## [0.12.0] - 2026-12-12

- Requires Paseo 0.21.1 or later on the daemon and app, and builds against `@getpaseo/plugin` 0.21.1. Paseo 0.20 daemons and apps no longer load this version; update Paseo first.

## [0.11.0] - 2026-12-10

- The chat footer says what this chat's waiting request asks for ("change 12 rows in orders", or its own headline), how many more wait, and how long until it expires; under five minutes the time turns amber. Pressing it opens Datawise on that request instead of the home screen. A request that expires writes nothing, so the footer is the reminder.

## [0.10.3] - 2026-12-10

- The requests footer is drawn in the same box as the other review cards at the end of a chat: thin border, a monochrome database icon, the count, and a chevron at the right end; pressing it opens Datawise. It sits as far below the last chat row as a review card does.

## [0.10.2] - 2026-12-10

- The requests footer waits until the chat's turn finishes, so nothing sits inside a live reply. The sidebar count still shows waiting requests at any time.

## [0.10.1] - 2026-12-10

- The requests footer is a step-style line instead of a filled card. It still shows while the agent works, since the agent is waiting on that approval.
- Chat footer lines now share one layout with Paseo's own step rows: space above, so they never run into the row before them, the same left inset, an icon, muted text and no card.

## [0.10.0] - 2026-12-10
- Show a chat's waiting Datawise requests at the end of that chat, with a Review button, on Paseo 0.20.3 and later. Still requires Paseo 0.20.2; older apps keep the sidebar count only. The development SDK is now 0.20.3.
- Close an SSH tunnel when the database driver cannot start on it, and end the SSH session when no local port can be opened.
- Save the SSH server's key on first use before the connection is used; if it cannot be saved, the connection is closed with an error.
- Log driver connection errors for PostgreSQL, MySQL, SQL Server and Redis, without secrets, at the adapter instead of dropping them; the process-wide handlers stay only as a fallback.
- Log a query history entry that could not be saved.
- Forget a deleted or replaced connection secret, and never hide secrets shorter than 4 characters.
- Refuse a ninth running job on one connection, and forget old finished jobs when jobs are read.
- Stop polling a job when the view that started it closes.

## 0.9.0

- Retain structured import outcome receipts across restarts, with confirmed completion, rollback, partial progress and unknown outcomes kept distinct.
- Persist pending metadata before database admission; failed receipt admission starts no database work. A terminal receipt-storage failure does not rewrite a confirmed database result.
- Show recent target-scoped receipts in the import workflow. Store only bounded private outcome metadata, never imported rows, source paths, queries, credentials or driver errors. Unknown and unfinished receipts are protected from retention eviction.

## 0.8.2

- Require Paseo 0.20.2 or later on the daemon and app, pin the development SDK to 0.20.2, and align Zod with the SDK's 4.4.3 peer requirement. No stored-data or feature behavior changes.

## 0.8.1

- Keep a confirmed import successful when Stop races its completed commit, rather than claiming the rows were rolled back.
- Check cancellation before transactional import commit and distinguish confirmed rollback from unconfirmed commit or rollback.
- Preserve uncertain outcomes as failed even after cancellation, with guidance to check the database before importing again.
- Check the target table's rollback capability before opening a transactional import session.
- Drain accepted local persistence writes during plugin cleanup instead of leaving queued activity or view updates behind.

## 0.8.0

- Add “Open Datawise beside chat” to workspace commands. It reveals and arranges the browser tab without running queries or changing connection approvals.
- Require Paseo 0.19.1 or later and align the development SDK and lockfile.

## [0.7.0] - 2026-11-14

### Added

- An agent tool for every Datawise action, except those listed as never for agents in OVERVIEW. 15 new tools: propose a new connection or a change to one, propose closing a session or forgetting an SSH host key, test a connection, read one row, list databases and schemas, propose dropping or emptying a table, importing rows given as text, exporting to a file, or deleting a saved query, export as text, save a query, clear history, list, rename or close query tabs, and read or set how a table is shown.
- Agent-proposed connections are approved by saving the connection form, filled in, where you type the secret. A proposal never carries a password, a label, sharing or a write mode.

### Changed

- Agent requests and the activity log name what each action or connection request does, such as "add the connection Team PG", and what an agent changed at once, such as "cleared history". `agent-activity.json` gains an optional `change` field; an older Datawise ignores it.
- A change an agent proposes that moves where a connection points drops its saved secrets and its sharing when you save it.

## [0.6.1] - 2026-11-14

### Fixed

- A confirmation flashed "Confirm" and "Run" while it closed after you answered it, which could look like a second question. It now fades out showing the question you answered.

## [0.6.0] - 2026-11-14

### Added

- Agents can open a connection, a table, or query text in their workspace's Datawise tab with `datawise_open`, without any sharing. Every open Paseo window follows. A production connection moves no window: the question waits in that workspace's Datawise tab, and nothing opens unless you say yes. Leaving pending edits asks as it does when you move yourself.
- Agents can run read statements with `datawise_query`, count rows with `datawise_count`, see a plan with `datawise_explain`, and list recent and saved reads with `datawise_history`, on connections shared for reading rows. Only statements that class as reads run; a session that is read-only or rolled back is the second check where the engine has one.
- Agents can propose statements with `datawise_propose_query`. Nothing runs until you approve the exact statements in Agent requests. A run that fails partway says how many statements ran.

### Changed

- Requires Paseo 0.16.0-beta.2 or later.
- **Widens existing grants:** a connection already shared for reading rows now also lets every agent run read queries. A query reaches anything the database user can read, including other databases and system tables, unlike `datawise_read`. Check your shared connections' database users before updating.
- Names and rows can be shared on all 12 engines, not only those with a catalog or transactions. Production is still refused.
- Datawise's agent tools are offered to every agent all the time, so turning sharing on or off no longer makes open agent sessions reopen. A tool asked about a connection not shared at its level answers as if it did not exist.
- Agent activity counts statement proposals in statements. `agent-activity.json` gains an optional field; an older Datawise reading it ignores the field.
- Row counts on MongoDB, DynamoDB, Cassandra, Elasticsearch and Neo4j stop after 25 seconds, as SQL counts already did, instead of scanning on.

### Fixed

- A filtered Redis table's row count ignored the filter and showed every entry. It now counts the matching entries.

## [0.5.0] - 2026-11-07

### Added

- Settings: text size for tables and the SQL editor, value preview length, digit grouping in numbers, binary shown as hex, and reading a table again when you return to Paseo.
- Column widths: drag a header's edge on a wide screen, or use the Columns dialog on a phone. Widths are kept with the table's view. A double press on the edge goes back to automatic.
- The table footer shows when the page was read.

### Changed

- Datawise no longer reads tables, lists and structure again each time you return to Paseo on web or desktop. They are read when you open them, refresh, or change something here. The setting above brings the old behaviour back.
- Tables receive the first 1,024 characters of each value by default, instead of up to 16 KiB. Opening a row shows the whole value. Keys are always whole, except a Redis list value, which the row form reads whole before a change. Copy page as Markdown carries the shorter values, marked as cut.
- Tables draw only the rows and columns near the view. A 200-column table with 100 rows drew about 20,000 cells when opened, and now draws about 600.
- An approved agent request refreshes open tables when it finishes.
- `views.json` gains an optional field. An older Datawise saving any view drops column widths for every table.

### Fixed

- A binary value longer than the cut showed as a piece of JSON text. It now shows its size, or the first bytes in hex.
- A key value longer than 16 KiB arrived cut. On a Redis set, renaming such a member removed nothing and added the new member, with no error. On other engines, changing that row failed. Keys now always arrive whole.

## [0.4.0] - 2026-11-06

### Changed

- A calmer interface throughout. The green accent now marks only the main action of a view, buttons have no borders, and the grid has no vertical lines. No feature was removed, and nothing changed on the server or in saved files.
- Connection form: essentials first, with a picker for the database type. Security (encryption and SSH), Agents, and Color and group are sections that show their current value while closed. Test and Save stay in view. Environment, write mode and password storage stay in the first view.
- Data tab: the toolbar fits one row. Count, Import, Export and Copy as Markdown moved to the More menu. Row checkboxes appear after pressing Select or Edit cells.
- Query tab: the time and row limits moved to a Limits dialog. The note about how statements run shows only when the text runs past one line or one statement. Close is on the open tab.
- Production, Read-only and Not encrypted are now small labels beside the title, not full-width rows. Production still shows on every tab.
- Icon-only buttons now have plain names for screen readers.

### Fixed

- Choosing the database type a connection already has no longer clears its port.
- The object list no longer says nothing was found while it is still waiting for the database list.
- A connection switched from a session-only password to an engine with no password no longer asks for a password.

## [0.3.0] - 2026-11-06

### Added

- Agents can read rows, on a connection you open to them and label development or staging. PostgreSQL, MySQL, SQLite, SQL Server and Oracle only. Reads run in a read-only transaction that is always rolled back, at most 200 rows and 256 KiB per call.
- Agents can propose inserts, updates and deletes. Nothing is written until you approve the exact change in the new Agent requests view, in every agent mode. Off by default.
- A record of what agents read and asked to change, with no values, and a count on the Datawise sidebar row when requests are waiting.

### Fixed

- Every dialog crashed the whole app at phone width, with "Datawise UI used outside its provider". This has been there since 0.1.0.

### Changed

- `datawise_describe` now refuses system schemas and databases, and a database other than the one a connection names.
- Sorting a table now also orders by its key, so paging with a sort cannot skip or repeat rows.
- A failed connection close after a write no longer reports the write as failed.
- `connections.json` gains an optional field. An older Datawise saving that file drops it and falls back to names only.

## [0.2.0] - 2026-11-06

### Added

- Preferences: page size, query limits, density, how NULL is shown, history, drafts, export folder and format, and idle close.
- Connection labels: environment, color and group. A production connection cannot use No prompts and shows a banner.
- Saved views for each table: hidden columns, column order, sort, current and named filters. The screen returns to where you left it after a reload.
- A SQL editor on desktop and web with highlighting, Cmd or Ctrl+Enter, and completion of table and column names. Phones keep the plain box.
- Named query tabs with saved drafts, and running exactly the selected text.
- Foreign key jumps from a row to the row it points at, including composite keys.
- Pending edits on PostgreSQL, MySQL, SQLite, SQL Server and Oracle: reviewed, then committed together or not at all, with each value compared before writing.
- File panels: run a `.sql` file on a connection, and add a SQLite file as a connection.
- Attach a table's structure to a prompt, and Copy as Markdown for results and pages.
- An opt-in `datawise_describe` agent tool, names and types only, refused on production and on engines without a catalog.

### Fixed

- MySQL: Verified encryption accepted a certificate for the wrong host name. It now checks the name, and refuses an IP address it cannot check.
- Oracle: dates reached the grid as JavaScript date text, losing microseconds, and could not be written back. Table reads are now exact, and the query box shows them to the millisecond.
- SQLite: a read-only connection now opens read-only for grid reads, so it works on a file in a read-only folder, and routine closes no longer leave `-wal` and `-shm` files behind.
- SQL Server: `IF ... BEGIN ... END` is one statement instead of being split inside the block.

### Changed

- `connections.json` gains optional fields. An older Datawise saving that file drops them.

## [0.1.1] - 2026-11-06

### Changed

- No change in behavior. Adds screenshots for the plugin listing, corrects the update example in the README, and states in the overview what the plugin reads to find its own files and what installing it needs.

## [0.1.0] - 2026-11-06

First release.

### Added

- Connections to PostgreSQL, MySQL, SQLite, SQL Server, Oracle, ClickHouse, MongoDB, Redis, Elasticsearch, Cassandra, DynamoDB and Neo4j, from a URL or a form, with TLS and SSH tunnels.
- Browsing of databases, schemas and objects, with columns, indexes, foreign keys and definitions.
- Rows: page, sort, filter, insert, edit and delete. Editing needs a primary key or a non-null unique index.
- A query box in each engine's own language, with several statements at a time, a time limit, stop, explain, history and saved queries.
- Import of CSV, TSV, JSON and NDJSON, pasted or from a file on the daemon machine, with column mapping.
- Export to CSV, TSV, JSON, NDJSON and SQL inserts, to a new file on the daemon machine or the clipboard.
- Write modes for each connection: Ask first (the default), Read-only and No prompts.
- A database password can be kept for the session only, in memory.
