# ArchDraw capture checklist

Use a fresh guest profile with a 1440×810 CSS viewport at 2× scale. Include two seconds before and after the action. Keep account details and unrelated tabs out of the frame.

## Captured for this cut

- [x] Prompt → diagram. On an empty editor canvas, type `Design a microservices backend with API gateway, auth, queue and Postgres.` Click **Generate diagram**, wait for the result, then switch to **In-depth**.
- [x] GitHub → architecture. On an empty canvas paste `https://github.com/hiabhee/ArchDraw`. Submit and capture the completed repository graph.
- [x] Style. Open **Microservices** and switch **Drawing style** from **Studio Minimal** to **Sketch**. Return to **Studio Minimal** and enable **Node icons**.
- [x] Refinement. On **Microservices**, double-click a label, enter `Identity Service`, commit, then circle the edited node with the pen.
- [x] Layout and Mermaid. On **Food Delivery Marketplace**, switch layouts and open **Code**.

## Footage to record for the remaining storyboard beats

- [ ] **Claude Desktop and MCP.** Open a clean conversation with the ArchDraw connector enabled. Send `Use ArchDraw to draw Web App → API Gateway → Orders Service → Postgres. Show the diagram.` Record the expanded ArchDraw tool call and resulting canvas. Verify the exact connector’s tool count before putting a count on screen. The current repo registers seven.
- [ ] **AWS and Azure icon swap.** Use a canvas containing `API Gateway`, `Object Storage`, and `Queue`. Show the provider setting in the build that exposes it, switch **AWS** to **Azure**, and capture the same nodes after each change.
- [ ] **Node insertion on an edge.** Start with `Client → API Gateway`. If the build offers drop-to-insert, drag an `Auth Service` node onto the connection and show the resulting `Client → Auth Service → API Gateway` edges.
- [ ] **Obstacle rerouting in motion.** Open **Microservices**, then drag `Auth Service` between `API Gateway` and `Order Service`. Record the original route, the drag, and the settled route in one take. Use a take where the resulting route clears the moved node.
