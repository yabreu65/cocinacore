# CocinaCore — staging release sync (Mac → Linux)

Scope: automatic publication after the two CI jobs succeed on a **push to main**; a portable, explicitly invoked local updater for same-schema, same-infrastructure releases. The owner has selected on-demand updates only, with no polling or scheduler. Production and PawTech workflows are not involved. Base: baf3461171d26b65206a33d63900a55987baf9ae. No changes to application code, SQL, or permissions.

## Release contract

The `Publish staging images` job uses the workflow token with `packages: write`, builds standalone runtime/operations for linux/amd64 and linux/arm64, and verifies the published manifests and image contents. It publishes SHA tags, not `latest`. The `staging-release` artifact contains exact source SHA/tree, manifest SHA-256 and both immutable registry digests. The updater accepts only an artifact belonging to a successful main push with all three jobs approved. It never installs PR builds. Package visibility is unchanged; if GHCR requires authentication, the owner must authorize a read-only package credential on the host via `docker login ghcr.io`. Never place tokens in repository files, Compose env or logs.

## Host contract

Existing project `cocinacore-staging`, local-only port 4300, Docker local socket, private `compose.env`, existing daily backup adapter (`backup.sh`, `last-success`, shared `lock`). Keep `active-release.txt` in the staging directory; record the actual running source SHA, not the tip of origin/main. Maintain a trusted copy of the updater outside the development tree. The configured repository provides matching Compose files/mounts. Changes to these files or the migration manifest stop automatic rollout: use an explicitly reviewed backup/migration procedure instead. Do not share staging credentials, database or backup prefix with production.

Initial Mac values (no secret contents):

```sh
REPO_DIR="$HOME/proyectos/cocinacore-worktrees/cc-home-usability-20261201"
STAGE_DIR="$HOME/.local/share/cocinacore/staging-20261205"
BACKUP_DIR="$HOME/.local/share/cocinacore/staging-backup"
python3 "$REPO_DIR/scripts/staging-sync.py" --repo-dir "$REPO_DIR" --stage-dir "$STAGE_DIR" --backup-dir "$BACKUP_DIR"
```

Default mode is plan-only. First publication must be inspected and pulled successfully on the host; check its digests and revision. Rehearse `--apply` with an eligible same-schema version, confirm actual image, health, previous config and backup, and complete authenticated staging acceptance before adopting the command as the normal on-demand workflow. `--apply` pulls both images by digest, verifies the actual ledger with the candidate operations image, runs the existing backup adapter, checks main again, takes the shared lock, then updates only app and ingress. A startup failure restores the previous app/Compose refs (no SQL changes); a failed cutover creates `update-blocked.txt` for operator review. Never delete locks or that marker without checking the interrupted process and service health. No automatic SQL restore, volume reset or prune.

## On-demand operation and moving to Linux

After successful first real rollout, install a reviewed updater copy in a private, stable host location. Invoke the command above with `--apply` only when the operator requests a staging update after a new main release has passed CI and publication. Do not install a launchd LaunchAgent, systemd timer, cron job or polling loop for release updates. Existing daily backups remain independent and unchanged. Use absolute paths, an explicit PATH, private log files and read-only registry access. The Docker daemon must be running. Do not expose an inbound webhook or use a public/self-hosted PR runner on the staging host. On Linux prepare matching Docker Compose and GitHub CLI/Python3/Restic, adapt the backup adapter's absolute paths, restore staging's own R2 snapshot, validate the existing port/project, and set the active SHA from actual deployed release. Retire the Mac staging update command when switching authoritative staging to Linux. Only one host updates the shared staging environment/backup prefix. Keep production manual.

## Evidence and limitations

Synthetic tests cover exact descriptor acceptance, mutable/foreign reference rejection, narrow image reference changes, schema and deployment drift rejection, simulated successful cutover and application-only rollback. The original Mac cutover was manually verified from main baf3461 with 29 migrations. A GHCR publication and real automated rollout are new acceptance gates; static/synthetic tests do not prove them. No release-update scheduler will be installed. Real publication and the first on-demand rollout remain acceptance gates.
