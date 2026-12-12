<img src="datawise.png" width="160" alt="Datawise logo">

Requires Paseo 0.21.1 or later. The workspace command “Open Datawise beside chat” reveals the browser tab beside the chat on wide layouts and uses the host's single-pane placement on compact screens. It does not run queries, choose connections or change approvals.

# Datawise

A database client for [Paseo](https://paseo.sh): browse, query, edit, import and export data from PostgreSQL, MySQL, SQLite, SQL Server, Oracle, ClickHouse, MongoDB, Redis, Elasticsearch, Cassandra, DynamoDB and Neo4j. See [OVERVIEW.md](OVERVIEW.md) for what it does and its limits.

Current release: **v0.13.0**. Datawise follows [Semantic Versioning](https://semver.org/); while it is below 1.0.0, a minor release may include breaking changes. See [CHANGELOG.md](CHANGELOG.md).

Requires Paseo 0.21.1 or later, and `npm` on the daemon machine's `PATH`.

![The data view, showing a table of sample customers](assets/data.jpg)

![The query view, showing a SQL query and its results](assets/query.jpg)

## Install

```bash
paseo plugin install git:https://github.com/monarchmaisuriya/datawise-paseo-plugin.git --ref v0.13.0
```

To move to a later release, pick a tag from the [releases page](https://github.com/monarchmaisuriya/datawise/releases) and put it in place of `<tag>`:

```bash
paseo plugin update datawise --ref <tag>
```

To run from a working copy instead, install its dependencies first. Paseo then runs that folder directly, and `paseo plugin reload datawise` picks up edits.

```bash
npm ci --omit=dev --ignore-scripts
paseo plugin install /path/to/datawise
```

On a shared daemon where agents depend on Datawise, you can mark it required (Paseo 0.21): toggle **Required** in its menu under **Settings → Plugins**, run `paseo plugin require datawise`, or add `"required": true` to its entry under `plugins` in the daemon's `config.json`. The daemon then refuses to start without it.

Saved connections live in Paseo's `plugin-data/datawise` folder, so they stay in place across updates and reinstalls.

### Import outcomes

The import modal shows **Recent imports for this target**, scoped to the connection, database, schema and object. Receipts retain only bounded target identity, times, outcome and safe counts in the private local `import-receipts.json` file. They never retain source rows, source paths, mapping values, query text, driver errors or credentials. Existing jobs without receipts remain readable.

A pending receipt must be durably saved before an import can reach the database. Completed and confirmed rolled-back imports report their known committed counts. Progress is not a committed count: partial imports give only a lower bound, and unknown outcomes require checking the target database before importing again. Interrupted pending receipts remain unknown across plugin restarts. Imports are never replayed automatically.

The versioned receipt file retains up to 100 records, evicting only settled known outcomes. If unfinished or unknown outcomes fill the file, new imports are refused rather than losing that evidence. Invalid, oversized or unsupported-version files are left intact and reported. A failure to save a final receipt never changes the actual database result: the current job shows its known outcome and a storage warning, while the previously saved pending record remains unknown after restart. Check data-folder permissions and disk space before another import. Receipts use saved connection identity, not a historical server-address snapshot; connection settings may have changed.

## Agent tools

Paseo agents get these tools while Paseo's "Enable Paseo tools" host setting is on. Each connection is shared with agents only if you choose, and never if it is labelled production. [OVERVIEW.md](OVERVIEW.md) has the full rules.

| Tool | Needs | Does |
| --- | --- | --- |
| `datawise_open` | Nothing shared | Opens a connection, table or query text in the agent's workspace tab; for production, asks you there first |
| `datawise_describe` | Names | Lists shared connections, their tables, and a table's columns |
| `datawise_read` | Rows | Reads rows of a table |
| `datawise_query` | Rows | Runs read statements |
| `datawise_count` | Rows | Counts a table's rows |
| `datawise_explain` | Rows | Shows the plan of one read |
| `datawise_history` | Rows | Lists recent and saved reads |
| `datawise_propose_write` | Proposals | Proposes row inserts, updates and deletes for your approval |
| `datawise_propose_query` | Proposals | Proposes statements for your approval |
| `datawise_write_status` | Nothing shared | Says what became of a proposal |
| `datawise_read_row` | Rows | Reads one row by its key |
| `datawise_export_text` | Rows | Returns a table or read statements as text |
| `datawise_propose_destroy` | Proposals | Proposes deleting a table or all its rows; you type its name to approve |
| `datawise_propose_import` | Proposals | Proposes importing rows given as text |
| `datawise_propose_export` | Rows | Proposes exporting to a new file in your export folder |
| `datawise_propose_connection` | Nothing shared | Proposes a new connection without secrets; you review, type the secret and save |
| `datawise_propose_connection_change` | Any but production | Proposes new settings for a connection; you review and save |
| `datawise_propose_disconnect` | Any but production | Proposes closing a connection's session |
| `datawise_propose_reset_ssh_key` | Any but production | Proposes forgetting a pinned SSH host key |
| `datawise_test_connection` | Any but production | Says whether a connection connects |
| `datawise_save_query` | Names | Saves query text under a new name |
| `datawise_propose_delete_saved_query` | Names | Proposes deleting a saved query |
| `datawise_clear_history` | Names | Clears query history |
| `datawise_query_tabs` | Names | Lists, renames or closes query tabs |
| `datawise_table_view` | Names | Reads or sets hidden columns, order and sort |

Deleting a connection, unlocking one with its password, and approving requests stay yours; [OVERVIEW.md](OVERVIEW.md) lists everything agents never get, and why.

## Develop

```bash
npm install
npm run typecheck
npm test
paseo plugin reload datawise
```

Drivers are not bundled. Paseo's compiler breaks some of them, so `server/drivers.ts` loads each from the plugin's own `node_modules` on first use.

## Conformance tests

`scripts/conformance.ts` runs the plugin's real RPC handlers against real servers, on Electron's Node, the runtime the plugin gets inside Paseo. It includes attempts to write through read-only connections and values that lose precision if handled carelessly.

```bash
docker compose -f test/compose.yaml up -d
./scripts/conformance.sh sqlite postgres mysql mariadb redis mongodb clickhouse dynamodb
```

Heavy engines have a profile and limited memory. Start them one at a time.

```bash
docker compose -f test/compose.yaml --profile heavy up -d oracle
./scripts/conformance.sh oracle
```

Heavy spec names: `oracle`, `mssql`, `elasticsearch`, `opensearch`, `cassandra`, `neo4j`.

Other specs: `settings` (preferences, labels, views and saved state), `features-<sqlite|postgres|mysql|mariadb|mssql|oracle>` (foreign keys, pending edits, agent tools, approval, attachments), `agent-clickhouse`, `agent-cassandra`, `readonly-folder`, `ssh-keys` and `tls`. Run `./scripts/make-test-certs.sh` before starting the `tls` profile.

Remove everything with:

```bash
docker compose -f test/compose.yaml --profile heavy down -v
```

## Adding an engine

Add a row to `shared/engines.ts`, an adapter implementing `server/adapters/types.ts`, an entry in `server/adapters/index.ts`, and a spec in `scripts/conformance.ts`. The client reads the engine table and needs no change.
