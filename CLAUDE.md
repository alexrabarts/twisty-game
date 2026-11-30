# CLAUDE.md

Project notes for agents are in `AGENTS.md` and `.agent/`. This file holds the rules that are only for this machine's tooling.

## heavy: keep this repo's jobs off Koho's machines

This is not Koho work, so its jobs must never run on Koho's servers (the Mac Studio runs Koho CI). Always name the hosts:

- jest and other node work: `heavy -c node --hosts laptop,mini,mbp,alexci -- <cmd>`
- browser probes (`tools/terrain-check.mjs`, `tools/modal-check.mjs`, `tools/model-look.mjs`): `heavy -c browser --hosts laptop,mini,mbp -- env TWISTY_CHROME=... <cmd>`
- jobs that run `git show` (they need `.git`, so they stay local): `heavy -c default --hosts laptop -- <cmd>`

Never leave `--hosts` out: without it heavy may pick the studio.
