# AETHEON

AETHEON is a persistent artificial-life ocean. Visitors share one simulated world, follow individual cells and lineages, and dive into the ocean in 3D. Cells inherit traits, compete for food, hunt and form branching colonies. Plants grow individual shoots that can be grazed and regrow. The browser renders the ocean and the server advances and saves it.

This is release **3.4, Branching Colonies**. Energy transfers between connected cells appear as directional flashes. Use **Living habitats → Find a colony** to follow a colony. English and Russian are available in the interface.

## Run locally

Use Node.js 22 or later.

```sh
npm ci --omit=dev
HOST=127.0.0.1 PORT=3000 VENICE_API_KEY='' npm start
```

Open [http://127.0.0.1:3000/aetheon/](http://127.0.0.1:3000/aetheon/). The simulator can run without a Venice key. The first run creates a world under `data/`.

## Restore a saved ocean

Before the first start, copy a verified checkpoint to `data/aetheon_world.json`. Keep the matching `.previous` file and any referenced morphology archives in the same directory. Use a copy for trial runs, since the server saves to the checkpoint path. To select another path, set `SNAPSHOT_FILE`. To reproduce the last hosted population cap and tick rate, set `MAX_ORGANISMS=280` and `TICK_RATE_HZ=10`.

Check `/aetheon/health` for the version, world creation time and advancing ticks. A public deployment needs an HTTP reverse proxy with WebSocket upgrades under the same URL prefix.

## Project notes

- [Development history and deployment checks](DEVELOPMENT.md)
- [Resource competition and its limits](COMPETITION-REPORT-RU.md)
- [Persistent seabed and server load measurements](SEABED-REPORT-RU.md)

The final ecological experiments still showed a strong dominant lineage. Branching colonies increased the visible variety of bodies while long-term coexistence remained an open problem.

To run the automated tests locally, install the full dependencies and use this bounded, sequential command.

```sh
npm ci
node --max-old-space-size=256 --test --test-concurrency=1 test/*.test.mjs
```
