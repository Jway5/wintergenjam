# Winter GenJam 2026 entry

Jam: https://itch.io/jam/wintergenjam2026 — theme "snowball", must run in a browser.

## Version control: use pylon, not git, for add/commit/push

Prize eligibility requires commits made with `pylon`, so the AI session context is part of the entry.

- Use `pylon add`, `pylon commit -m "..."`, `pylon push` (same arguments as git).
- Other git commands (`init`, `show`, `tag`, `rm`, `mv`, ...) stay `git`.
- `pylon -C <dir> ...` does not work; `cd` into the repo first.
- `pylon add/commit/push` upload this repo's agent transcripts to git.hypolayer.com. Preview with `pylon session diff`.
