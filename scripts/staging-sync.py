#!/usr/bin/env python3
"""Pull a CI-approved CocinaCore release into the local staging stack only.

No automatic database migrations. New schema/Compose changes require a reviewed
cutover. Default mode is read-only planning; --apply is the explicit write mode.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

REPO = "yabreu65/cocinacore"
PROJECT = "cocinacore-staging"
URL = "http://127.0.0.1:4300/api/health"
HEX40 = re.compile(r"[0-9a-f]{40}\Z")
HEX64 = re.compile(r"[0-9a-f]{64}\Z")
DEPLOY_FILES = (
    "docker-compose.standalone.yml", "docker-compose.standalone.local.yml",
    "deploy/standalone/nginx.conf", "scripts/standalone-bootstrap-db.sh",
    "scripts/standalone-init-storage.sh", "scripts/standalone-storage-policy.json",
)
MANIFEST = "db/migrations/manifest.json"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(*args, env=None):
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    require(result.returncode == 0, f"{args[0]} {args[1]} failed ({result.returncode}); stop and inspect locally")
    return result.stdout


def git(repo, *args):
    return run("git", "-C", str(repo), *args)


def main_sha():
    value = run("gh", "api", f"repos/{REPO}/git/ref/heads/main", "--jq", ".object.sha").decode().strip()
    require(HEX40.fullmatch(value), "Invalid main SHA")
    return value


def validate_release(release, sha):
    require(isinstance(release, dict) and set(release) == {"sha", "tree", "schema_sha256", "runtime", "operations"}, "Invalid release descriptor")
    require(all(isinstance(v, str) for v in release.values()), "Invalid descriptor types")
    require(HEX40.fullmatch(sha) and release["sha"] == sha and HEX40.fullmatch(release["tree"]), "Release SHA/tree mismatch")
    require(HEX64.fullmatch(release["schema_sha256"]), "Invalid schema fingerprint")
    for target in ("runtime", "operations"):
        prefix = f"ghcr.io/{REPO}-{target}@sha256:"
        require(release[target].startswith(prefix) and HEX64.fullmatch(release[target][len(prefix):]), f"Invalid {target} digest reference")
    return release


def release_for(sha):
    runs = json.loads(run("gh", "run", "list", "--repo", REPO, "--workflow", "ci.yml", "--branch", "main", "--event", "push", "--status", "success", "--limit", "10", "--json", "databaseId,headSha,conclusion,status"))
    match = next((r for r in runs if r["headSha"] == sha and r["status"] == "completed" and r["conclusion"] == "success"), None)
    if not match:
        return None
    run_id = str(match["databaseId"])
    jobs = json.loads(run("gh", "run", "view", run_id, "--repo", REPO, "--json", "jobs"))["jobs"]
    successful = {j["name"] for j in jobs if j["status"] == "completed" and j["conclusion"] == "success"}
    require({"frontend-quality", "E2E Tests", "Publish staging images"} <= successful, "CI has no approved publication for current main")
    with tempfile.TemporaryDirectory(prefix="cc-release-") as temp:
        run("gh", "run", "download", run_id, "--repo", REPO, "--name", "staging-release", "--dir", temp)
        return validate_release(json.loads((Path(temp) / "release.json").read_text()), sha)


def replace_refs(text, runtime, operations):
    values = {"CC_APP_IMAGE": runtime, "CC_OPERATIONS_IMAGE": operations}
    lines = text.splitlines(keepends=True)
    for key in values:
        require(sum(line.startswith(key + "=") for line in lines) == 1, f"Missing or duplicated {key}")
    return "".join(f"{key}={values[key]}\n" if (key := line.split("=", 1)[0]) in values else line for line in lines)


def atomic_write(path, content):
    fd, name = tempfile.mkstemp(prefix=path.name + ".", dir=path.parent)
    try:
        with os.fdopen(fd, "w") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def health():
    data = json.loads(run("curl", "-fsS", "--noproxy", "*", "--max-time", "10", URL))
    require(data.get("status") == "ok" and all(data.get("dependencies", {}).get(k, {}).get("status") == "ok" for k in ("database", "redis", "storage")), "Staging health failed")


def validate_deployment(repo, active, release):
    sha = release["sha"]
    git(repo, "fetch", "origin", "main")
    require(git(repo, "rev-parse", "origin/main").decode().strip() == sha, "Main moved; retry planning later")
    require(git(repo, "rev-parse", sha + "^{tree}").decode().strip() == release["tree"], "Source tree mismatch")
    candidate = git(repo, "show", f"{sha}:{MANIFEST}")
    require(hashlib.sha256(candidate).hexdigest() == release["schema_sha256"], "Schema fingerprint mismatch")
    require(candidate == git(repo, "show", f"{active}:{MANIFEST}"), "New database schema requires a reviewed migration cutover; automatic update blocked")
    for path in DEPLOY_FILES:
        content = git(repo, "show", f"{sha}:{path}")
        require(content == git(repo, "show", f"{active}:{path}") and content == (repo / path).read_bytes(), f"Deployment configuration changed: {path}; manual cutover required")


def apply_release(args, active, release):
    stage, repo, backup = args.stage_dir, args.repo_dir, args.backup_dir
    config = stage / "compose.env"
    current = config.read_text()
    updated = replace_refs(current, release["runtime"], release["operations"])
    require(sum(line == "CC_LOCAL_PORT=4300" for line in current.splitlines()) == 1, "Only local port 4300 staging is supported")
    require(not (stage / "update-blocked.txt").exists(), "A previous failed cutover requires operator review")
    # Never use a remote Docker endpoint or compose overrides inherited from the shell.
    env = {k: v for k, v in os.environ.items() if not k.startswith(("CC_", "COMPOSE_", "DOCKER_HOST", "DOCKER_CONTEXT"))}
    context = run("docker", "context", "show", env=env).decode().strip()
    endpoint = run("docker", "context", "inspect", context, "--format", "{{.Endpoints.docker.Host}}", env=env).decode().strip()
    require(endpoint.startswith("unix://"), "Local Docker socket required")
    env["DOCKER_CONTEXT"] = context
    compose = ("docker", "compose", "--project-name", PROJECT, "--env-file", str(config), "-f", str(repo / DEPLOY_FILES[0]), "-f", str(repo / DEPLOY_FILES[1]))
    def cc(*commands, override=None):
        return run(*compose, *commands, env={**env, **(override or {})})
    def docker(*commands):
        return run("docker", *commands, env=env)
    resolved = json.loads(cc("config", "--format", "json"))
    require(resolved.get("name") == PROJECT, "Unexpected Compose project")
    require(all(not svc.get("ports") for name, svc in resolved["services"].items() if name != "nginx"), "Unexpected exposed service")
    ports = resolved["services"]["nginx"]["ports"]
    require(len(ports) == 1 and ports[0].get("host_ip") == "127.0.0.1" and str(ports[0].get("published")) == "4300", "Staging ingress must be loopback only")
    label = docker("inspect", "--format", '{{index .Config.Labels "com.docker.compose.project"}}', PROJECT + "-app-1").decode().strip()
    require(label == PROJECT, "Wrong running project")
    running = docker("inspect", "--format", "{{.Config.Image}}", PROJECT + "-app-1").decode().strip()
    require(running == resolved["services"]["app"]["image"], "Running image differs from configuration")
    health()
    update_lock = stage / "update.lock"
    backup_lock = backup / "lock"
    update_lock.mkdir()
    held = False
    started = False
    try:
        for target in ("runtime", "operations"):
            image = release[target]
            docker("pull", image)
            revision = docker("image", "inspect", "--format", '{{index .Config.Labels "org.opencontainers.image.revision"}}', image).decode().strip()
            require(revision == release["sha"], "Image revision mismatch")
        cc("--profile", "operations", "run", "--rm", "--no-deps", "-T", "operations", "npm", "run", "db:migrate:verify", override={"CC_OPERATIONS_IMAGE": release["operations"]})
        start = time.time()
        with (stage / "sync-backup.log").open("w") as log:
            result = subprocess.run(["bash", str(backup / "backup.sh")], stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, env=env)
        require(result.returncode == 0 and (backup / "last-success").stat().st_mtime >= start - 1, "Fresh backup did not complete")
        backup_lock.mkdir()
        held = True
        require(main_sha() == release["sha"], "Main moved after backup; replan")
        validate_deployment(repo, active, release)
        health()
        require(config.read_text() == current and (stage / "active-release.txt").read_text().strip() == active, "Staging configuration changed during backup")
        atomic_write(stage / "compose.env.previous", current)
        started = True
        cc("stop", "nginx", "app")
        atomic_write(config, updated)
        cc("up", "-d", "--no-deps", "--wait", "--wait-timeout", "120", "app", "nginx")
        health()
        expected = docker("image", "inspect", "--format", "{{.Id}}", release["runtime"]).decode().strip()
        actual = docker("inspect", "--format", "{{.Image}}", PROJECT + "-app-1").decode().strip()
        require(actual == expected, "Unexpected running image")
        atomic_write(stage / "active-release.txt", release["sha"] + "\n")
        print(f"PASS staging now running {release['sha']}")
    except (Exception, KeyboardInterrupt):
        if started:
            # Safe only because schema and deployment files were unchanged.
            atomic_write(stage / "update-blocked.txt", "Cutover failed; operator must review before retry.\n")
            atomic_write(config, current)
            cc("up", "-d", "--no-deps", "--wait", "--wait-timeout", "120", "app", "nginx")
            health()
            atomic_write(stage / "active-release.txt", active + "\n")
        raise
    finally:
        if held:
            backup_lock.rmdir()
        update_lock.rmdir()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-dir", type=Path, required=True)
    parser.add_argument("--stage-dir", type=Path, required=True)
    parser.add_argument("--backup-dir", type=Path, required=True)
    parser.add_argument("--apply", action="store_true", help="Apply an eligible same-schema release; otherwise only plan")
    args = parser.parse_args()
    for key in ("repo_dir", "stage_dir", "backup_dir"):
        setattr(args, key, getattr(args, key).expanduser().resolve())
    active = (args.stage_dir / "active-release.txt").read_text().strip()
    require(HEX40.fullmatch(active), "Unknown active staging release")
    sha = main_sha()
    if active == sha:
        health()
        print(f"PASS staging already current: {sha}")
        return
    release = release_for(sha)
    if release is None:
        print(f"No successful main CI for {sha}; staging unchanged")
        return
    validate_deployment(args.repo_dir, active, release)
    print(f"Eligible same-schema release: {active} -> {sha}")
    if args.apply:
        apply_release(args, active, release)
    else:
        print("PLAN ONLY; no images pulled or services changed")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, ValueError, KeyError) as error:
        # Do not dump subprocess output, environment values or connection URLs.
        print(f"STOP: {error}")
        raise SystemExit(1)
