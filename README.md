# 🦎 Iguana Patrol

**Eric's Florida Jobs #3.** Green iguanas are an invasive species overrunning
South Florida, and this Broward backyard is crawling with them — lounging on
the roof, the golf cart, the seawall, the pool deck. Eric's the trapper on
call: net them humanely and crate them up. Pest-control comedy, no gore —
just a man, a net, and twelve very smug lizards.

One self-contained `index.html` — no external assets, everything drawn and
sounded procedurally in the browser.

## How to play

- Crate **12 iguanas** before the **2:30** clock runs out.
- Iguanas bask at spots around the yard: the roof, the golf cart, the planter,
  the lounge chair, the pool deck, the poolside, and the seawall.
- A netted iguana is worth **100 points** — chain quick catches to build a
  combo worth **+15 per step**.
- Iguanas are skittish:
  - **Crowd one** (stand close on the ground) and it bolts.
  - **Miss a net** near one and it spooks.
  - Leave one basking too long and it may wander off on its own.
- A spooked iguana **darts** to a new spot — but the poolside ones **dive
  into the pool and escape**. An escape breaks your combo *and* costs
  **3 seconds**.
- Every 4 catches the yard levels up: iguanas get faster and spookier.
- Clear the quota for a time bonus. Run out of clock and the shift ends.

## Controls

### Desktop

| Action | Keys |
| --- | --- |
| Move Eric | ◀ ▶ or A / D |
| Aim the throw | ▲ ▼ or W / S (25°–80°) |
| Throw the net | Hold SPACE to charge power, release to throw |
| Net a specific iguana | Click directly on it |
| Pause | P or Esc (also auto-pauses when the tab loses focus) |
| Sound on/off | M |

### Mobile

On-screen touch buttons: **◀ ▶** move, **▲ ▼** aim, hold **NET** to charge
and release to throw — or simply **tap an iguana** to net it where it sits.
The ⏸ and 🔊 buttons in the top bar pause and mute. Help text stays on one
compact line at the bottom of the screen.

## Sound

Fully synthesized WebAudio — no audio files: the net *whoosh*, the cartoon
catch *squeak*, the escape *splash*, the miss *thud*, and win/game-over
jingles.

## Files

- `index.html` — the whole game (~37 KB)
- `test-headless.js` — headless test suite (Node vm + DOM/canvas stubs)

## Tests

```sh
node test-headless.js
```

43 checks: clean boot, a catch that scores and crates, combo chaining with
the +15 bonus, charged-throw flight, miss-spooking, the dive escape (combo
reset + 3-second cost), darting to a new spot, crowding, pause freeze/resume,
the 12-iguana quota win, the timer game over, and two negative controls
(idle hands catch nothing; a mutated build with catches disabled → a
dead-on net catches nothing). Suite is stable across repeated runs despite
randomized spawns.

## License

MIT — see [LICENSE](LICENSE).
