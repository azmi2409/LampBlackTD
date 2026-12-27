# Lampblack match server

Written in [Blood](https://github.com/anomalyco/blood) 0.0.23. It opens rooms, seats people, orders their moves, and hands a dropped player's seat to a computer player after 30 seconds. It never runs the game's rules: the browsers do.

- `rooms.blood` rooms, seats, moves and restarts, without sockets or files, so the tests can reach all of it.
- `ws.blood` the server side of one WebSocket connection, which Blood doesn't have yet.
- `main.blood` the loop that owns every socket, and the logs.

Private rooms need no account. Both Quick queues need a guest or linked account. Keep the data folder private. `lampblack.db` uses Blood's `sql.sqlite` adapter over `bsqlite`, WAL and `synchronous=FULL`. `sql.migrate` records numbered, checksummed migrations. `players` holds case-folded unique names and recovery verifiers. Migration 6 moves existing key hashes into `devices`, one row per device, without changing browser keys. `auth_links` assigns each Better Auth subject to at most one player. `matches` holds one outcome per random match ID, not per reusable room code. `match_players` records sides, seats, players, computer seats and departures. `match_history` joins seats with current names and shows **Deleted player** after deletion.

A running match has a log with seat verifiers, account IDs or private guest names, and ordered moves. On restart the server upgrades old seat keys in place, resumes active matches and retries any terminal result interrupted before commit. Replaying a committed result cannot replace or duplicate it. It commits a match and all four seat rows together before retiring the log and sending `done`. Outside ranked play, a disagreement stops the match and keeps the log as `*.split`. A draw is `-1`; `NULL` means no agreed winner.

### Ranked matches

Ranked Quick matches group by rules version and shown MMR. Both players' search windows must cover the gap: 100 points plus 50 per ten seconds waited. For four people the closest legal team totals win the split. A pair of rivals can play three rated matches per rolling 24 hours; open disputes reserve a meeting until voided or expired. A capped pair can still be teammates. After 15 seconds with no eligible rival (`ALONE` in `queue.blood`), an unranked search starts a match with computer players by itself. A ranked search only offers one, always **unranked**, and keeps looking. `alone` decides which.

Only original human seats count. `ratings.blood` uses OpenSkill Plackett–Luce with μ = 25, σ = 25/3, β = 25/6, τ = 25/300, κ = 0.0001 and default γ. Shown MMR is `round(1000 + 40 * (mu - 3 * sigma))`. Migration 4 adds `ratings` and `rating_changes`. The result, seats, skill updates and one change per player commit together. Account deletion removes the current rating. Migration 5 tracks `disputes`, `ranked_blocks` and invalidation of cached standings after administrative changes. Leaderboard ties break by player ID; placement requires ten rated matches.

A player who presses Leave or is disconnected at the end takes a loss regardless of the winner. Their losing teammate loses half the usual points, rounded toward zero; opponents get the full win. A side with no people left forfeits. On restart an absent seat is not a departure unless the log shows it was already away. Otherwise all remaining people must report the same winner and final fingerprint. A mismatch, or a missing final after reconnect grace plus 20 seconds from the first final, opens a dispute. No points move until settlement. Three open disputes pause ranked only. The server does not simulate play: unanimous false reports cannot be detected by agreement alone.

Keep `DIR/ranked` private (0700). Completed ranked logs there retain the rules version, anonymous start, moves, clock, seat reports and outcome, not credentials or names. Startup and hourly cleanup remove logs older than 90 days. Keep the matching rules revision for review. From the project root run `node tests/replay.js /private/path/ENDED-MATCH_ID.jsonl`. Compare the simulated absolute winner and each seat's wrong, missing or unverifiable reports with the recorded outcome. A forfeit is not a simulated win. The script rejects other rules versions. Never publish logs.

## Run it

```
blood pkg fetch
blood test
blood build -o lampblack
./lampblack 8123 data
```

In another terminal, run `python3 serve.py` in the game's folder and open http://localhost:8000 in two tabs. Never serve the whole checkout: it can contain credentials and player data.

`./lampblack PORT DIR SITES GRACE_MS any TICK_MS`: `SITES` are the pages that may connect, `GRACE_MS` is how long a dropped player has, and `TICK_MS` is only for tests. `GET /ok` answers with a few counts.

## Social sign-in

[Configure the separate Neon Function](../auth/README.md) before enabling providers. The game server only needs the raw Ed25519 **public** keys in `signin_settings.blood`: lowercase hex `JWT_PIN_1`, optional `JWT_PIN_2`, and a different `CLEANUP_PIN`. Empty settings disable social sign-in. Never put a private key, Neon connection string, OAuth secret or a test pin in the deployed game. Use a disposable copy with localhost issuer and fresh keys for development.

The client submits a one-use, 60-second JWT. Blood 0.0.23 `pkg/jwt` and its crypto are **unaudited**. Only EdDSA is accepted; issuer `https://auth.lampblack.web.id`, audience `lampblack-game`. Blood never fetches keys or queries Neon. For manual rotation deploy both public pins first, change the signer, wait for the old deployment to drain and all 60-second tokens to expire, then remove the old pin. A provider outage does not affect existing device keys.

Account deletion revokes all keys and links locally and queues the subjects durably. A separately authenticated worker pulls one subject at a time, deletes its sign-in records, then acknowledges it. Pending subjects cannot sign in. The worker can repeat a deletion after a lost reply. Keep the queue when restoring SQLite; reconcile deletions newer than either backup before reopening sign-in.

## Messages

Text in JSON, at most 4,096 bytes and 40 a second for each connection.

| From the browser | |
|---|---|
| `new`, `join` | open a room, or enter one with its code, with a name, a people and the version of the rules |
| `register`, `auth`, `recover`, `delete` | register with `name`; otherwise send `publicKey`, `proof` and (except recovery) `id` |
| `signin`, `name` | `token` on a fresh socket; on `choose`, submit `name` on that socket within five minutes |
| `link` | authenticated device only: `id`, `publicKey`, fresh `proof` and `token`; conflicts never merge players |
| `cleanup`, `ack` | worker only: `publicKey`, `proof`; `ack` also signs and sends the delivered `subject` on the same socket |
| `queue`, `cancel`, `acceptBots`, `wait` | queue with `v`, `people`, `mode` (`queue` by default or `ranked`), leave, accept a ranked search's computer offer or keep waiting |
| `leaderboard` | authenticated; at most once every two seconds per connection |
| `back` | send `room`, `v`, `n` and a challenge proof to receive missed lines; queue seats also authenticate the account; ranked seats include `game` to recover committed results |
| `sit`, `kin`, `len`, `go`, `out` | change seat, people or length, start, leave |
| `cmd` | a move; ranked rooms relay only recognized command fields |
| `fp`, `end` | wave or final fingerprint `h`; `end` includes absolute winning side `win`, not the player's mirrored view |

| From the server | |
|---|---|
| `challenge` | fresh 32-byte `nonce` in lowercase hex |
| `credentials` | private delivery of `id`, `name`, `key`; `recovery` only on first registration or recovery, never on additional devices |
| `choose`, `linked` | choose a game name, or confirmation of linking to the current player |
| `purge`, `acked` | next pending subject (empty if none), or confirmed deletion |
| `account`, `deleted` | authenticated identity or confirmed deletion |
| `rating` | after sign-in: `mmr`, `played`, `paused`, `blocked` |
| `leaderboard` | `top` (up to 100) and `me` with `place` (0 if unplaced), `name`, `mmr`, `played` |
| `waiting`, `cancelled` | `mode`, elapsed `seconds`, `fill` (when an unranked search fills up with computers), `range`, `offer`, `why` (`rivalLimit` when capped), or search cancellation |
| `room` | room, `mode` and seat, including the secret only when issuing it |
| `start`, `cmd`, `bot`, `back` | the numbered lines of the match, the same for everyone |
| `t` | the match's clock, four times a second |
| `now`, `who` | you have every line; who is connected |
| `done`, `split`, `no` | the match ended, the browsers disagreed, or the answer is no and why |
| ranked `done` | `match`, `win`, `before`, `after`, `delta`, `played`, `reason` from the committed ledger |
| `disputed` | `match` and `reason` (`missing` or `mismatch`); no immediate rating change |

Sign `lampblack:ACTION:NONCE` as UTF-8 with Ed25519. Public keys and signatures use lowercase hex. The account seed is 256 random bits. The recovery seed is SHA-256 of `lampblack:recovery:` and 20 uppercase Crockford Base32 characters without separators (100 random bits). Only hashes of the hex public keys enter SQLite. A successful recovery invalidates both old credentials and sessions. Seat proofs use HMAC-SHA256 of `lampblack:back:NONCE` keyed by SHA-256 of the original seat token. Legacy running rooms accept old clients during upgrade. Do not log frames or publish the data folder.

The queue groups by rules version. Four connected clients start immediately, otherwise the first pair duels after three seconds. A disconnected queue place waits 30 seconds but cannot be matched. A second tab takes over the same place. In-memory per-address limits per minute: 10 guest registrations, 10 name submissions, 30 private rooms, five recovery attempts and five combined sign-in or link attempts. Only loopback may supply `X-Real-IP`; Caddy replaces it with the peer address. No IPs go into SQLite.

## Tests

Run `blood test` in `server/`, `npm test` from the project root. For stress runs, use a disposable server and Node 24. `TICK_MS=1` accelerates the server clock without changing game rules. Never expose a test server publicly.

```
server/lampblack 8123 /tmp/lampblack-test '*' 30000 own 1
# In a second terminal, from the project root:
node tests/online.js --queue ws://127.0.0.1:8123/ws 200 2
node tests/durability.js "$PWD/server/lampblack" 50 1
node tests/interrupted.js "$PWD/server/lampblack"
node tests/online.js --ranked "$PWD/server/lampblack" 200 12 1
node tests/online.js --ranked-faults "$PWD/server/lampblack" 1
node tests/interrupted.js --ranked "$PWD/server/lampblack" 50
node tests/upgrade.js /absolute/path/to/stage2 "$PWD/server/lampblack"
node tests/signin.js /absolute/path/to/stage3
node tests/replay-test.js
node tests/browser-queue.js ws://127.0.0.1:8123/ws 1 1 /tmp/lampblack-browser --ranked
sh server/deploy/backup_test.sh
```

`tests/signin.js` builds a private server copy with throwaway public keys. It copies a disposable Stage 3 database, checks migration, device login, signed tokens, conflicts, recovery and cleanup after restart. For screenshots, with `python3 serve.py`, the local auth server (three test providers enabled), landing fonts installed and a disposable game server on port 8123, run `node tests/browser-signin.js /tmp/lampblack-signin`. It stops before sending any request to Google.

The Linux durability test starts its own isolated server, checks confirmed accounts and results after SIGKILL, and scans logs, SQLite files and non-issuance frames. `interrupted.js` holds the SQLite writer lock during 50 account updates and 50 result saves, kills the process and checks replay, seat counts and integrity after restart. For real browser testing, install Playwright, Google Chrome, Playwright Firefox and `three@0.149.0` locally. Run `node tests/browser-queue.js ws://127.0.0.1:8123/ws` with a separate local server. Screenshots go to a private temporary folder.

`blood test` reads the numeric Python OpenSkill 6.2.0 reference vectors in `ratings_openskill.csv`; no Python package is needed. The ranked Linux tests create disposable identities, play through the real queue and compare archived reports and ledger sums. The fault run checks early, contradictory and missing results. The upgrade check needs an unmodified Stage 2 executable.

## Administration and backups

Use `lampblack admin DIR ranked-block ID` or `ranked-unblock ID` to change ranked access only. After reviewing a dispute, run `lampblack admin DIR settle MATCH_ID 0` for seats 0–1, `1` for seats 2–3, or `void` for no rating change. Use the match ID, not the room code. A second settlement is rejected. Settlement changes the database, not the original evidence.

Run the binary as the service user with access to its state, for example `lampblack admin /var/lib/lampblack rename 42 NewName`, `lampblack admin /var/lib/lampblack block 42` or `lampblack admin /var/lib/lampblack unblock 42`. Blocking also disconnects current sessions on the next heartbeat. No remote admin endpoint.

`lampblack-backup.timer` makes a daily online SQLite snapshot under `/var/backups/lampblack`, retained seven days. For a manual copy, run `sudo /opt/lampblack/sqlite-backup.sh backup`. Keep backups private: they contain account verifiers and may predate a deletion. To restore, stop the service, keep the original state separately and run `sudo /opt/lampblack/sqlite-backup.sh restore SNAPSHOT_DIR EMPTY_DATA_DIR` into a new physical directory, not a symlink. Verify the reported counts, restore service ownership, then start with that directory as state. Snapshots contain the database, not in-progress match logs.

## Automatic deployment

Push to `main` or run **Deploy Lampblack** from GitHub Actions on `main`. The workflow runs the Node tests first. The production host fetches that exact revision from GitHub, builds and tests changed Blood sources in isolation, backs up SQLite before replacing the binary, and checks `/ok`. Web-only changes do not restart the match server. The workflow verifies the public site and `/revision.txt`.

The `production` environment allows only `main`. `LAMPBLACK_DEPLOY_KEY` is a dedicated SSH secret, and `LAMPBLACK_KNOWN_HOSTS` pins the host key. The SSH account can only request deployment of current `main`; it cannot upload files or run shell commands. The root-owned `/opt/lampblack/deploy-main` is installed separately from `server/deploy/deploy-main.sh`. Review and install hook, service, proxy and toolchain changes manually. The workflow does not reinstall the host or change its firewall.

## Put it online

`deploy/setup.sh` puts the server on a new Ubuntu 24.04 machine of its own, with 1 GB of memory or more. Point an address at the machine, let in ports 80 and 443, then run this there:

```
curl -fsSLO https://raw.githubusercontent.com/azmi2409/LampBlackTD/BRANCH/server/deploy/setup.sh
sudo sh setup.sh play.example.com BRANCH
```

It builds the server on the machine, runs it as a service with few rights (`lampblack.service`), and puts Caddy in front for encryption (`Caddyfile`). It also serves a copy of that branch's game at `https://play.example.com/`, with `HOME` filled in, so the page always plays on the server it came from.

It stops before it changes anything if the machine already serves something else, or if the address doesn't point at it yet. Run it again to update; matches carry on. Pages that may connect are listed in `lampblack.service`: the game's own site, and the machine's address.

A copy of the page served from elsewhere, with `HOME` empty, plays on `wss://play.lampblack.web.id/ws`. Keep the line `const HOME = '';` as it is: the deployment looks for it.

An upgrade builds and tests before replacing the binary. It snapshots an existing database and leaves the state directory in place, including running stage 1 logs.
