# Lampblack match server

Written in [Blood](https://github.com/anomalyco/blood) 0.0.23. It opens rooms, seats people, orders their moves, and hands a dropped player's seat to a computer player after 30 seconds. It never runs the game's rules: the browsers do.

- `rooms.blood` rooms, seats, moves and restarts, without sockets or files, so the tests can reach all of it.
- `ws.blood` the server side of one WebSocket connection, which Blood doesn't have yet.
- `main.blood` the loop that owns every socket, and the logs.

There are no accounts and no database yet. Each running match has one log file with the names players typed, a secret key for each seat, and the moves. It is deleted when the match ends. If browsers ever work out different matches, that match stops and its log is kept as `*.split`, to find out why.

## Run it

```
blood test
blood build -o lampblack
./lampblack 8123 data
```

In another terminal, run `python3 -m http.server 8000` in the game's folder and open http://localhost:8000 in two tabs. For other devices on your network, start the server with `./lampblack 8123 data "*" 30000 any` and open the game by your computer's address.

`./lampblack PORT DIR SITES GRACE_MS any TICK_MS`: `SITES` are the pages that may connect, `GRACE_MS` is how long a dropped player has, and `TICK_MS` is only for tests. `GET /ok` answers with a few counts.

## Messages

Text in JSON, at most 4,096 bytes and 40 a second for each connection.

| From the browser | |
|---|---|
| `new`, `join` | open a room, or enter one with its code, with a name, a people and the version of the rules |
| `back` | return to a seat with its key, and get every line since number `n` |
| `sit`, `kin`, `len`, `go`, `out` | change seat, people or length, start, leave |
| `cmd` | a move, passed on as it is |
| `fp`, `end` | a fingerprint of the match after a wave, or at the end |

| From the server | |
|---|---|
| `room` | the room as you see it, with your seat's key |
| `start`, `cmd`, `bot`, `back` | the numbered lines of the match, the same for everyone |
| `t` | the match's clock, four times a second |
| `now`, `who` | you have every line; who is connected |
| `done`, `split`, `no` | the match ended, the browsers disagreed, or the answer is no and why |

## Put it online

`deploy/setup.sh` sets up a new Ubuntu 24.04 machine: it builds the server there, runs it as a service with few rights (`lampblack.service`), and puts Caddy in front for encryption (`Caddyfile`). Point the address at the machine first, then run `sh setup.sh play.example.com` there as root, and set `HOME` in `js/online.js` to `wss://play.example.com/ws`. It hasn't been run on a real machine yet.
