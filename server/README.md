# Lampblack match server

Written in [Blood](https://github.com/anomalyco/blood) 0.0.23. It opens rooms, seats people and orders their moves. Outside daily play, it hands a dropped player's seat to a computer player after 30 seconds. Browsers run live matches. A separate native judge replays ranked disputes and daily runs off the socket loop.

- `rooms.blood` rooms, seats, moves and restarts, without sockets or files, so the tests can reach all of it.
- `ws.blood` the server side of one WebSocket connection, which Blood doesn't have yet.
- `main.blood` the loop that owns every socket, and the logs.

Private rooms need no account. Both Quick queues and daily matches need a guest or linked account. Keep the data folder private. `lampblack.db` uses Blood's `sql.sqlite` adapter over `bsqlite`, WAL and `synchronous=FULL`. `sql.migrate` records numbered, checksummed migrations. `players` holds case-folded unique names and recovery verifiers. Migration 6 moves existing key hashes into `devices`, one row per device, without changing browser keys. `auth_links` assigns each Better Auth subject to at most one player. `matches` holds one outcome per random match ID, not per reusable room code. `match_players` records sides, seats, players, computer seats and departures. `match_history` joins seats with current names and shows **Deleted player** after deletion.

A running match has a private recovery journal with seat verifiers, account IDs or private guest names, and ordered moves. On restart the server upgrades old seat keys in place, resumes active matches and retries any terminal result interrupted before commit. Replaying a committed result cannot replace or duplicate it. For regular matches it commits a match and all four seat rows together before retiring the journal and sending `done`. A disagreement in a private or unranked match stops the match and keeps the log as `*.split`. A draw is `-1`; `NULL` means no agreed winner.

### Ranked matches

Ranked Quick matches group by rules version and shown MMR. Both players' search windows must cover the gap: 100 points plus 50 per ten seconds waited. For four people the closest legal team totals win the split. A pair of rivals can play three rated matches per rolling 24 hours; open disputes reserve a meeting until voided or expired. A capped pair can still be teammates. After 15 seconds with no eligible rival (`ALONE` in `queue.blood`), an unranked search starts a match with computer players by itself. A ranked search only offers one, always **unranked**, and keeps looking. `alone` decides which.

Only original human seats count. `ratings.blood` uses OpenSkill Plackett–Luce with μ = 25, σ = 25/3, β = 25/6, τ = 25/300, κ = 0.0001 and default γ. Shown MMR is `round(1000 + 40 * (mu - 3 * sigma))`. Migration 4 adds `ratings` and `rating_changes`. The result, seats, skill updates and one change per player commit together. Account deletion removes the current rating. Migration 5 tracks `disputes`, `ranked_blocks` and invalidation of cached standings after administrative changes. Leaderboard ties break by player ID; placement requires ten rated matches.

A player who presses Leave or is disconnected at the end takes a loss regardless of the winner. Their losing teammate loses half the usual points, rounded toward zero; opponents get the full win. A side with no people left forfeits. On restart an absent seat is not a departure unless the log shows it was already away. Otherwise all remaining people must report the same winner and final fingerprint. A mismatch, or a missing final after reconnect grace plus 20 seconds from the first final, opens a dispute. No points move until settlement. Three open disputes pause ranked only. The server does not simulate play: unanimous false reports cannot be detected by agreement alone.

Keep `DIR/ranked` private (0700). Completed ranked logs there retain the rules version, anonymous start, moves, clock, seat reports and outcome, not credentials or names. Startup and hourly cleanup remove logs older than 90 days unless the dispute is still open. Keep the matching rules revision for review. From the project root run `node tests/replay.js /private/path/ENDED-MATCH_ID.jsonl`. Compare the simulated absolute winner and each seat's wrong, missing or unverifiable reports with the recorded outcome. A forfeit is not a simulated win. The script rejects other rules versions. Never publish logs.

Migration 7 queues each open dispute in `judge_jobs`. One worker checks the archived bytes, launches the matching native judge and returns its answer to the server. Only the server writes SQLite. It settles a proven win or draw through the normal rating rules, including leaver penalties. An intact match that ended before the outcome could be proved is void. Missing, corrupt or mismatched evidence leaves the dispute open. `wrong_reports` records the match and seat for proven wrong reports; join `match_players` to identify the player. Missing and unverifiable reports are not wrong reports. No automatic bans.

### Daily matches

Migration 8 adds boards, runs and anonymous result-card open totals. A board is keyed to a UTC day and rules version. Starting a run commits its account and board to SQLite before sending the match. The database admits one run per account per board and one active daily run per account. A restart can restore the run even if it stopped before the start reply. Midnight changes the current board without moving existing runs. A rule change during the day creates a fresh board, seed and attempt. The prior board appears as **before the update**. Existing runs need both the original browser rules and the matching native judge.

From 23:00 UTC the server draws five random seeds for the next day's Quick match. The judge plays each with a computer in seat 0. The server freezes the seed whose score is closest to 3,500, breaking ties by draw order. If the five trials aren't ready at opening, it uses the first seed without a benchmark. Keep all seeds and candidate evidence private; the chosen seed goes only to a player whose run has started. A completed run can show the benchmark. A day opens even when judging is unavailable.

The disconnected match clock stands still. A cumulative five minutes away ends the run; server downtime doesn't count. The player can authenticate from another tab or device to take back the seat, which never goes to a computer. Leave with confirmation and a 50-minute match clock also terminate play. Daily moves use ranked normalization. Unlike ranked disputes, every daily run is judged. A browser result is provisional, not evidence of the score. The judge's replay wins on a fingerprint mismatch; the mismatch is recorded and shown to the player. Failed jobs stay visible to administrators and off the board. Repeating a judgment does not add a result twice.

Scores use the judge's lamps and completed waves: 1,500 + (2,000 − rival lamp) + own lamp on a win; 1,500 + (2,000 − rival lamp) on a sudden-death loss or a draw; otherwise 100 per completed wave. The board sorts by score, then win, then fewer leaks on the player's own roof. Exact ties share a place. The board closes to new starts at midnight (or supersession) and is final once all its runs have been adjudicated. Only checked, eligible runs appear on it. Guests can link on the same UTC day to take their place. Blocked or deleted accounts are excluded from all daily boards. Daily scores do not affect MMR.

Keep `DIR/runs` private (0700). Daily replay files hold an anonymous start, moves, reports and the final clock for judgment, not names, account IDs or device or seat credentials. Replay logs expire after 30 days. Scores stay with account records. A result card is made on the device; no image is stored on the server. Only a daily total is kept for opens from its link, without account IDs.

**Limits:** The judge proves that a run followed the rules, not who made the moves. It cannot prevent a program from playing or advising, practice on a second account or with a local copy of the game, or friends telling each other what's coming.

### Changing the rules

1. Change `js/sim.js`, `js/ai.js` or `js/match.js` and the corresponding native logic in `server/`. Keep the order of floating-point operations, random draws, tie breaks and optional fields. `Match.VERSION` covers the simulation and AI source, not `match.js`; a replay-affecting protocol change must also change the rules version.
2. From the repository root run `node tests/tables.js --write` to regenerate `server/tables.blood` from the browser tables, then `node tests/judge.js --write-fixtures` for the Quick, Full and partial recordings and their expected answers. Review the changes. Never use private player logs as fixtures.
3. Run `npm test`, `node tests/replay-test.js` and `(cd server && blood test)`. Node checks the generated version and replays the recordings. Blood reads the same files without needing Node or the browser sources. Commit both ports, generated data and recordings together. These samples catch covered differences, not every possible rule divergence.
4. For a larger comparison, build `blood build lampblack.judge.main --release -o judge` in `server/`. From the root run `node tests/judge.js --record /tmp/lamp-corpus 2000` then `node tests/judge.js --compare /tmp/lamp-corpus "$PWD/server/judge"`. On mismatch the driver compares canonical state at each checkpoint to identify the first differing field. Keep this run off the deployment host.

To demonstrate drift rejection, run `sh tests/judge-drift.sh` from the root on Linux with Node and Blood. It checks clean copies first, then changes starting lamp health in each language separately. Each side must reject the inconsistent rules.

`judge PATH` accepts one sanitized JSONL recording. It returns one JSON answer, including clocks, score, lamp values and fingerprints, and each human seat’s wrong, missing or unverifiable reports. `--trace` after the path also writes the checkpoint states to stderr. A partial log only advances to a proven tick. A report or a wall-clock departure is not a simulation clock. For a synthetic match, mark seat 0 human in `start`, switch it to `bot` at tick 3 and supply a late `result.t` (at most 99997). No database or JS runtime is needed.

## Run it

```
blood pkg fetch
blood test
blood build -o lampblack
./lampblack 8123 data
```

For local adjudication, in a second terminal in `server/`:

```sh
blood build lampblack.worker_service.main --release -o worker
blood build lampblack.judge.main --release -o judge
version=$(./judge --version)
install -D -m 755 judge "data/judges/$version/judge"
nice -n 15 ./worker "$PWD/data" "$PWD/data/judges"
```

Without the worker, disputes and daily scores wait for checking and seed picking falls back to the first draw. Use the separate systemd service below in production for hard resource limits.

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
| `daily` | current board if `n` is omitted or 0, otherwise board `n`; authenticated requests include personal results |
| `dailyStart`, `dailyResume` | authenticated; include `v` and, for a start, current board `n`; starts are rate-limited |
| `cardOpen` | count an anonymous visit from a result-card link |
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
| `daily` | board, date, rules, people, top 100, and personal place or active run when authenticated; no seed |
| `checking` | daily run `game` on board `n` awaits judgment; poll `daily` no more than once every two seconds |

Sign `lampblack:ACTION:NONCE` as UTF-8 with Ed25519. Public keys and signatures use lowercase hex. The account seed is 256 random bits. The recovery seed is SHA-256 of `lampblack:recovery:` and 20 uppercase Crockford Base32 characters without separators (100 random bits). Only hashes of the hex public keys enter SQLite. A successful recovery invalidates both old credentials and sessions. Seat proofs use HMAC-SHA256 of `lampblack:back:NONCE` keyed by SHA-256 of the original seat token. Legacy running rooms accept old clients during upgrade. Do not log frames or publish the data folder.

The queue groups by rules version. Four connected clients start immediately, otherwise the first pair duels after three seconds. A disconnected queue place waits 30 seconds but cannot be matched. A second tab takes over the same place. In-memory per-address limits per minute: 10 guest registrations, 10 name submissions, 30 private rooms, 30 daily starts, 30 card opens, five recovery attempts and five combined sign-in or link attempts. Only loopback may supply `X-Real-IP`; Caddy replaces it with the peer address. No IPs go into SQLite.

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

For judge integration tests on Linux, first build all three executables as above. Use a disposable copy with a distinct version to test old-version routing, not a production alias. Run from the project root after recording the corpus:

```sh
old=$(mktemp -d)
cp server/*.blood server/package.lock "$old/"
sed -i 's/^const RULES_VERSION: str = .*/const RULES_VERSION: str = "historytest"/' "$old/tables.blood"
(cd "$old" && blood pkg fetch && blood build lampblack.judge.main --release -o judge)
node tests/judge-ranked.js "$PWD/server/lampblack" "$PWD/server/worker" "$PWD/server/judge" "$old/judge"
node tests/judge-bench.js "$PWD/server/lampblack" "$PWD/server/worker" "$PWD/server/judge" 200 server/recordings/quick.jsonl /tmp/lamp-corpus
```

The benchmark needs GNU `time`. It compares Quick with Node, selects the completed log with the most ticks, then processes 200 Quick disputes while a live ranked room exchanges moves. Check `lateMaxUS`, elapsed time, worker CPU and peak RSS. Use the lower of serial throughput and 540 divided by measured CPU-seconds per job as an hourly ceiling, not a guarantee. Replaying all ranked matches would add `(ranked matches - disputes) × CPU-seconds per job`. The deployment does not do this.

For daily tests use a private directory, the current worker and judge, and the `old` judge above. `daily-build.js` copies the server and builds a **test-only binary** with a file-controlled daily clock, version, absence budget, match limit and interrupted-start pause, a throwaway sign-in key and a higher daily-start allowance for loopback load. Never deploy this binary. The backlog test uses normal 50 ms ticks; let it finish a full Quick match.

```sh
tmp=$(mktemp -d)
pin=$(node tests/daily.js keygen "$tmp/signin.pem")
node tests/daily-build.js "$tmp" "$pin"
node tests/daily-browser.js
node tests/daily.js cases "$tmp/daily-test" "$PWD/server/worker" "$PWD/server/judge" "$old/judge" "$tmp/signin.pem"
node tests/daily.js matrix "$tmp/daily-test" "$PWD/server/worker" "$PWD/server/judge" 300 16
node tests/daily.js backlog "$tmp/daily-test" "$PWD/server/worker" "$PWD/server/judge" 100
```

Run `node tests/daily-picks.js /absolute/path/to/judge` off the deployment host to measure seed picking with the current rules. It runs five synthetic Quick trials for each of 100 days per people, with at most two native judges in flight. The fixed experiment stream is only for reproducibility; production draws are private random seeds. The output compares the nearest-to-3,500 pick against the first draw and all candidates, with win rates, sudden deaths, draws, score range, median and mean distance from 3,500. This measures computer play in seat 0, not expected player win rates.

`tests/signin.js` builds a private server copy with throwaway public keys. It copies a disposable Stage 3 database, checks migration, device login, signed tokens, conflicts, recovery and cleanup after restart. For screenshots, with `python3 serve.py`, the local auth server (three test providers enabled), landing fonts installed and a disposable game server on port 8123, run `node tests/browser-signin.js /tmp/lampblack-signin`. It stops before sending any request to Google.

The Linux durability test starts its own isolated server, checks confirmed accounts and results after SIGKILL, and scans logs, SQLite files and non-issuance frames. `interrupted.js` holds the SQLite writer lock during 50 account updates and 50 result saves, kills the process and checks replay, seat counts and integrity after restart. For real browser testing, install Playwright, Google Chrome, Playwright Firefox and `three@0.149.0` locally. Run `node tests/browser-queue.js ws://127.0.0.1:8123/ws` with a separate local server. Screenshots go to a private temporary folder.

`blood test` reads the numeric Python OpenSkill 6.2.0 reference vectors in `ratings_openskill.csv`; no Python package is needed. The ranked Linux tests create disposable identities, play through the real queue and compare archived reports and ledger sums. The fault run checks early, contradictory and missing results. The upgrade check needs an unmodified Stage 2 executable.

## Administration and backups

Use `lampblack admin DIR ranked-block ID` or `ranked-unblock ID` to change ranked access only. Use `lampblack admin DIR jobs [ID]` to see pending judgments and failures. The service tries a failed job up to three times, then leaves it open. `missing-judge` means the exact rules binary is absent. `invalid-evidence`, `missing-evidence` and `bad-output` require checking the evidence or judge; none changes ratings. For `timeout`, `child-failed`, `worker-crash` or `worker-io`, check `journalctl -u lampblack-judge` and the unit limits before retrying. After fixing the cause, run `lampblack admin DIR retry ID`.

To decide an open dispute yourself, run `lampblack admin DIR settle MATCH_ID 0` for seats 0–1, `1` for seats 2–3, `draw` for a rated draw, or `void` for no rating change. Use the match ID, not the room code. A second settlement is rejected. Settlement changes the database, not the original evidence.

Use `lampblack admin DIR daily-remove GAME_ID` to take one run off its board without erasing the attempt. Inspect daily and candidate jobs with `jobs` above. `lampblack admin DIR counts` prints 30 UTC start dates of distinct accounts, first-time accounts and how many of those return on the next day or within seven days; daily starts, finishes and board entries; ranked, unranked-with-people and unranked-with-computers match counts; and an anonymous daily total of result-card opens. A daily finish means the judge found a completed match; a daily start still counts if the run is unfinished or off the board. Counts exclude private rooms, tutorials and people who only look. Recent cohorts may not have had seven days to return yet.

To score a standalone replay, use `judge PATH` from `/opt/lampblack/judges/VERSION/`. It prints one JSON answer and does not open SQLite. To queue it instead, place the sanitized log in `DIR/runs/ID.jsonl`, owned by the service user (mode 0600), and run `lampblack admin DIR enqueue KIND ID GAME VERSION` with the metadata from the log and a non-dispute kind. `jobs ID` returns the completed answer as JSON text in `answer`; only dispute jobs can change ratings. The worker takes one job at a time, with disputes first among waiting jobs.

Run the binary as the service user with access to its state. On the deployed host, enter the match service's mount namespace and drop to its dynamic UID before running admin commands:

```sh
pid=$(systemctl show lampblack.service -p MainPID --value)
uid=$(id -u lampblack)
gid=$(id -g lampblack)
sudo nsenter --target "$pid" --mount --root --setuid "$uid" --setgid "$gid" -- \
  /opt/lampblack/lampblack admin /var/lib/lampblack jobs
```

Use `rename 42 NewName`, `block 42` or `unblock 42` in place of `jobs` for account administration. Blocking disconnects current sessions on the next heartbeat. No remote admin endpoint.

`lampblack-backup.timer` makes a daily online SQLite snapshot under `/var/backups/lampblack`, retained seven days. For a manual copy, run `sudo /opt/lampblack/sqlite-backup.sh backup`. Keep backups private: they contain account verifiers and may predate a deletion. To restore, stop both services, keep the original state separately and run `sudo /opt/lampblack/sqlite-backup.sh restore SNAPSHOT_DIR EMPTY_DATA_DIR` into a new physical directory, not a symlink. Verify the reported counts, restore service ownership, then start with that directory as state. Restore matching evidence separately when available; snapshots contain the database, not match or replay logs. Do not copy request and reply files across snapshots.

## Automatic deployment

Push to `main` or run **Deploy Lampblack** from GitHub Actions on `main`. The workflow runs the Node tests first. The production host fetches that exact revision from GitHub, builds and tests changed Blood sources in isolation, backs up SQLite before replacing the binaries, and checks `/ok`. Web-only changes do not restart the match server. The workflow verifies the public site and `/revision.txt`.

The `production` environment allows only `main`. `LAMPBLACK_DEPLOY_KEY` is a dedicated SSH secret, and `LAMPBLACK_KNOWN_HOSTS` pins the host key. The SSH account can only request deployment of current `main`; it cannot upload files or run shell commands. The root-owned `/opt/lampblack/deploy-main` is installed separately from `server/deploy/deploy-main.sh`. Review and install hook, service, proxy and toolchain changes manually. The workflow does not reinstall the host or change its firewall.

### One-time daily-match deployment on an existing judge host

From a reviewed copy of the approved release, replace the host hook **before** deploying the daily match. Keep a copy of the old hook and take a SQLite snapshot first:

```sh
sudo /opt/lampblack/sqlite-backup.sh backup
sudo cp -p /opt/lampblack/deploy-main /opt/lampblack/deploy-main.pre-daily
sudo install -o root -g root -m 0755 server/deploy/deploy-main.sh /opt/lampblack/deploy-main.next
sudo mv -T /opt/lampblack/deploy-main.next /opt/lampblack/deploy-main
```

No Caddy or service change is needed on a working judge host. The new hook publishes `sim.js`, `ai.js` and `match.js` under `/rules/VERSION/` and carries forward the old version directories. Fresh installs through `setup.sh` publish the same paths. Keep these files alongside the native [judge registry](#retain-old-judges). After the approved deployment, verify both services are up and that all three files are served under the deployed rules version:

```sh
sudo systemctl is-active lampblack.service lampblack-judge.service
version=$(sed -n 's/^const RULES_VERSION: str = "\([0-9a-z]\{1,64\}\)"$/\1/p' server/tables.blood)
for file in sim ai match; do
  curl -fsS "https://play.lampblack.web.id/rules/$version/$file.js" -o /dev/null || exit 1
done
```

Run these from the deployed release checkout. If rolling back or moving the site, preserve previously published `/rules/` directories as well as the private judge registry: an in-progress run may still need them.

### One-time judge cutover on an existing host

1. On the Ubuntu 24.04 host, check `systemd --version` (255), `stat -fc %T /sys/fs/cgroup` (`cgroup2fs`), and `cat /sys/fs/cgroup/cgroup.controllers` (must include `cpu`, `memory` and `pids`). The worker relies on mount namespaces, seccomp and these cgroup controllers. Keep `/var/lib/lampblack` under `DynamicUser=yes` and `StateDirectory=lampblack`; it resolves to `/var/lib/private/lampblack` on this host. Do not change either service to a different user or loosen permissions to share state.
2. From a reviewed copy of the approved release on the host, install the unit and deploy hook **before** approving the push to `main`. Save the old hook and take an online database snapshot first. Run as an administrator, not through the deployment SSH key:

   ```sh
   sudo /opt/lampblack/sqlite-backup.sh backup
   sudo cp -p /opt/lampblack/deploy-main /opt/lampblack/deploy-main.pre-judge
   sudo cp -p /opt/lampblack/lampblack /opt/lampblack/lampblack.pre-judge
   sudo cp -aT /srv/lampblack /srv/lampblack.pre-judge
   sudo install -o root -g root -m 0644 server/deploy/lampblack-judge.service /etc/systemd/system/
   sudo install -o root -g root -m 0755 server/deploy/deploy-main.sh /opt/lampblack/deploy-main.next
   sudo mv -T /opt/lampblack/deploy-main.next /opt/lampblack/deploy-main
   sudo systemctl daemon-reload
   sudo systemctl enable lampblack-judge.service
   ```

   Enable without `--now`: the new match server must create `judge`, `ranked` and `runs` (0700) before the worker can start.
3. After the approved push or workflow run, check both services and their resource limits:

   ```sh
   curl -fsS http://127.0.0.1:8123/ok
   sudo systemctl status lampblack.service lampblack-judge.service
   sudo systemctl show lampblack-judge -p User -p ControlGroup -p MemoryMax -p MemorySwapMax -p CPUQuotaPerSecUSec -p TasksMax
   cg=$(systemctl show lampblack-judge -p ControlGroup --value)
   sudo cat "/sys/fs/cgroup$cg/cpu.max" "/sys/fs/cgroup$cg/memory.max" "/sys/fs/cgroup$cg/memory.swap.max" "/sys/fs/cgroup$cg/memory.events"
   sudo journalctl -u lampblack-judge -n 50 --no-pager
   ```

   The worker shares only the match service's dynamic UID, not its cgroup. Its namespace mounts the spool read/write and evidence read-only; it has no SQLite access or networking. Limits cover the entire worker service, including its child: 192 MiB, no swap, 15% of one CPU, nice 15, 32 tasks, and 60 seconds wall time per judge. The 15% quota is at most 540 CPU-seconds/hour, leaving part of the two-core Lightsail baseline for live play and the OS. Keep the match server's 512 MiB cap unchanged.
4. To pause automatic judging, run `sudo systemctl stop lampblack-judge`. Live matches and SQLite stay up. Start the worker again after repair. Failed binary cutover restores prior executables before publishing the site. If you need to undo the completed first cutover, pause deployments and use the copies from step 2:

   ```sh
   sudo systemctl disable --now lampblack-judge
   sudo systemctl stop lampblack
   sudo install -m 0755 /opt/lampblack/lampblack.pre-judge /opt/lampblack/lampblack
   sudo install -m 0755 /opt/lampblack/deploy-main.pre-judge /opt/lampblack/deploy-main
   saved=$(sudo mktemp -d /srv/.lampblack-rollback.XXXXXX)
   sudo mv -T /srv/lampblack "$saved/site"
   sudo cp -aT /srv/lampblack.pre-judge /srv/lampblack
   sudo rm -f /opt/lampblack/server.inputs
   sudo systemctl start lampblack
   curl -fsS http://127.0.0.1:8123/ok
   ```

   Do not run the restored hook against judge-era `main`; re-enable deployments once `main` and the host's hook agree. Do not restore a SQLite snapshot merely to roll back a binary: it would discard newer results. Keep the database and evidence together and use [Administration and backups](#administration-and-backups) if a data restore is required.

### Retain old judges

The deploy hook installs each release judge once as root-owned `/opt/lampblack/judges/VERSION/judge` and never prunes this registry. Rolling back the match binary does not roll back the registry. Keep each version while any active match, retained evidence, open job, or saved replay still needs it; a deployment date alone is not enough. Ranked logs expire after 90 days except while their dispute is open. Daily logs expire after 30 days. Back up the registry separately from the SQLite snapshots. To recover a missing version, build `blood build lampblack.judge.main --release -o judge` from the exact reviewed rules revision in `server/`. Verify `./judge --version` equals the required version, then install and retry:

```sh
sudo install -o root -g root -d -m 0755 "/opt/lampblack/judges/$VERSION"
sudo install -o root -g root -m 0755 ./judge "/opt/lampblack/judges/$VERSION/judge.next"
sudo mv -Tn "/opt/lampblack/judges/$VERSION/judge.next" "/opt/lampblack/judges/$VERSION/judge"
```

Set `VERSION` to the verified rules version before running these commands. Never substitute a newer judge for an old log. Pre-judge evidence whose rules have no native judge stays for manual review.

## Put it online

`deploy/setup.sh` puts the server on a new Ubuntu 24.04 machine of its own, with 1 GB of memory or more. Point an address at the machine, let in ports 80 and 443, then run this there:

```
curl -fsSLO https://raw.githubusercontent.com/azmi2409/LampBlackTD/BRANCH/server/deploy/setup.sh
sudo sh setup.sh play.example.com BRANCH
```

It builds the server and judge on the machine, starts separate limited services (`lampblack.service` and `lampblack-judge.service`), and puts Caddy in front for encryption (`Caddyfile`). It also serves a copy of that branch's game at `https://play.example.com/`, with `HOME` filled in, so the page always plays on the server it came from. Set up the root-owned deployment hook separately if you want GitHub Actions deployments.

It stops before it changes anything if the machine already serves something else, or if the address doesn't point at it yet. Run it again to update; matches carry on. Pages that may connect are listed in `lampblack.service`: the game's own site, and the machine's address.

A copy of the page served from elsewhere, with `HOME` empty, plays on `wss://play.lampblack.web.id/ws`. Keep the line `const HOME = '';` as it is: the deployment looks for it.

An upgrade builds and tests before replacing the binary. It snapshots an existing database and leaves the state directory in place, including running stage 1 logs.
