# MCP diagram visual review

Visual results were recorded on the development branch before porting the changes to main. The pull request reports separate validation against main.

**13 December 2026 · 960 × 480 inline widget · Studio Minimal**

Five hypothetical requests, repeated with identical graph inputs across three saved rounds. The visual average rose from **7.2 to 8.8 out of 10**. All five final screenshots show separate cards, intact group boundaries and readable node titles. Small edge text and the support loop remain the main weaknesses.

## Method

I translated each [request into Mermaid](cases.json), sent it through the compiled MCP HTTP handler with `tools/call`, `generate_diagram`, `compactResponse: true` and `publish: false`, then passed the returned tool result to the bundled widget in headless Chrome. Search requested DOWN. The other four allowed automatic layout. The screenshots are direct browser captures. This isolates the server and renderer. A live Claude session and the deployed endpoint were outside this test.

Each visual category earns up to two points. Two means clear at fit, one means usable with a visible weakness, zero means a substantial problem. Half points distinguish minor defects. **Bounds** checks overlap, clipping and group containment. **Size** checks small and oversized components, captions and label legibility. **Alignment** checks centers and spacing. **Structure** checks sequence and branching. **Layout** checks routing, whitespace and use of the viewport. Scores are reviewer judgments. The raw geometry counters are separate.

| Request | Initial | Bounds | Size | Alignment | Structure | Layout | Final |
|---|---:|---:|---:|---:|---:|---:|---:|
| Checkout | 7.5 | 2 | 1.5 | 2 | 2 | 1.5 | 9 |
| Telemetry | 6.5 | 2 | 1 | 2 | 2 | 1.5 | 8.5 |
| Release | 8.5 | 2 | 2 | 2 | 2 | 1.5 | 9.5 |
| Search | 9.5 | 2 | 2 | 2 | 2 | 1.5 | 9.5 |
| Support | 4 | 2 | 1 | 1.5 | 1.5 | 1.5 | 7.5 |

## Findings and retests

The first pass reported zero crossings and zero hard violations on every diagram. The support preview still needed zoom to read. The next pass improved orientation and chain order but left the support diagram too wide. The final pass tried additional spacing for mixed group directions, leveled folded lanes, enlarged group captions and increased widget fit padding. The graph inputs remained unchanged.

[Initial counters](initial/metrics.json) · [Intermediate counters](revised/metrics.json) · [Final counters](final/metrics.json)

### Checkout · 9/10

[Before](initial/0.png) · [Intermediate](revised/0.png). The horizontal layout left most of the vertical space empty. The new direction puts payment, storage and queue on one row. Increased padding clears the control bar, although the email worker still sits close to it.

![Checkout](final/0.png)

### Telemetry · 8.5/10

[Before](initial/1.png) · [Intermediate](revised/1.png). Devices now precede the MQTT broker and Kafka. Reordering equal-sized slots cut the bend count from six to four. Delivery has more empty space than the first two groups. Group titles and connection labels remain small.

![Telemetry](final/1.png)

### Release · 9.5/10

[Before](initial/2.png) · [Intermediate](revised/2.png). The taller integration-test card had shifted the middle lane. The final grid has four aligned rows and zero bends, down from two. The reader must follow the arrows upward in the middle lane.

![Release](final/2.png)

### Search · 9.5/10

[Before](initial/3.png) · [Intermediate](revised/3.png). The requested top-down orientation stayed intact. Parallel cards are equally spaced around a centered merge. The outer paths take more space but stay clear of the cards.

![Search](final/3.png)

### Support · 7.5/10

[Before](initial/4.png) · [Intermediate](revised/4.png). The initial layout compressed nine cards into a strip. The final layout uses two vertical groups. Bends fell from eleven to eight and unexplained shared routing fell from 36 canvas pixels to zero. The engine still reports one crossing and marks the diagram degraded. The long return path and small labels cost points. This is the weakest case.

![Support](final/4.png)

## Verification and reproduction

All five final responses reported zero hard violations, label collisions and disconnected critical paths. The MCP suite passed 129 tests. The focused frontend suite passed 21 tests, and a new folded-lane regression passed alongside the existing chain test. Frontend type checking passed. A separate design guard failed in the untouched landing page area with 57 raw colors against a baseline of 56.

Build with `npm run build` in `mcp-server`. From this folder run `node run.mjs repeat` to regenerate the measurements in a new directory and prepare five local HTML previews. For each index 0 through 4, run Chrome with `--headless --disable-gpu --window-size=960,480 --virtual-time-budget=3500 --screenshot=repeat/0.png file:///tmp/ad-view-0.html`, substituting the index in both paths. Use a fresh Chrome profile. The saved rounds record different builds. Running the current code reproduces the final behavior.

## Follow-up on wide grouped flows

[Reconstructed PDF retrieval diagram](retrieval/0.png) · [Mermaid input](retrieval.mmd) · [Geometry results](retrieval/metrics.json) · [Five-case rerun](spaced/metrics.json)

The reference had a roughly 12:1 canvas. The reconstructed 17-card graph now uses three stages across the page, with vertical chains and side-by-side branches inside them. Its group bounds span about 2.5:1. The smallest gap between sibling cards is 56 canvas pixels. All 19 edges remain. The routing check reports no hard violations, crossings, label collisions or disconnected main paths.

**Visual score 8.5/10.** Bounds 2, size 1.5, alignment 2, structure 1.5, layout 1.5. Secondary text is small at fit and the two outcome labels share a stem before the split. I inspected this larger example in the widget's fullscreen mode at 1600 × 840. Run `node run.mjs retrieval` to prepare it. The five earlier screenshots remain as historical comparisons. The updated widget captures are in [spaced](spaced/).
