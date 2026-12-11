import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch
import hashlib
import tempfile
import json
from types import SimpleNamespace

spec = importlib.util.spec_from_file_location('staging_sync', Path(__file__).parents[1] / 'staging-sync.py')
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


class StagingSyncContract(unittest.TestCase):
    def setUp(self):
        self.sha = 'a' * 40
        self.release = {'sha': self.sha, 'tree': 'b' * 40, 'schema_sha256': 'c' * 64,
                        'runtime': 'ghcr.io/yabreu65/cocinacore-runtime@sha256:' + 'd' * 64,
                        'operations': 'ghcr.io/yabreu65/cocinacore-operations@sha256:' + 'e' * 64}

    def test_accept_exact_release(self):
        self.assertEqual(sync.validate_release(self.release, self.sha), self.release)

    def test_reject_wrong_release_or_mutable_tag(self):
        for key, value in [('sha', 'f' * 40), ('tree', 'bad'), ('schema_sha256', 'bad'),
                           ('runtime', 'ghcr.io/yabreu65/cocinacore-runtime:latest'),
                           ('operations', 'ghcr.io/other/ops@sha256:' + 'f' * 64)]:
            with self.subTest(key=key), self.assertRaises(RuntimeError):
                sync.validate_release({**self.release, key: value}, self.sha)

    def test_replace_only_image_references(self):
        source = 'CC_APP_IMAGE=old\nCC_OPERATIONS_IMAGE=ops\nCC_LOCAL_PORT=4300\n# preserve me\n'
        out = sync.replace_refs(source, self.release['runtime'], self.release['operations'])
        self.assertEqual(out, f"CC_APP_IMAGE={self.release['runtime']}\nCC_OPERATIONS_IMAGE={self.release['operations']}\nCC_LOCAL_PORT=4300\n# preserve me\n")

    def test_refuse_missing_or_duplicate_keys(self):
        for value in ('CC_APP_IMAGE=old\n', 'CC_APP_IMAGE=x\nCC_APP_IMAGE=y\nCC_OPERATIONS_IMAGE=z\n'):
            with self.assertRaises(RuntimeError):
                sync.replace_refs(value, 'a', 'b')

    def test_block_new_schema_and_changed_deployment_files(self):
        old = 'f' * 40
        candidate = b'current manifest'
        release = {**self.release, 'schema_sha256': hashlib.sha256(candidate).hexdigest()}
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            for file in sync.DEPLOY_FILES:
                path = repo / file
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b'unchanged')
            def fake_git(_repo, *args):
                if args[0] == 'fetch':
                    return b''
                if args[0] == 'rev-parse':
                    return (self.sha if args[1] == 'origin/main' else release['tree']).encode()
                if args[1].endswith(':' + sync.MANIFEST):
                    return candidate if args[1].startswith(self.sha) else b'old schema'
                return b'unchanged'
            with patch.object(sync, 'git', side_effect=fake_git):
                with self.assertRaisesRegex(RuntimeError, 'reviewed migration'):
                    sync.validate_deployment(repo, old, release)
            def unchanged_git(_repo, *args):
                if args[0] == 'show' and args[1].endswith(':' + sync.MANIFEST):
                    return candidate
                return fake_git(_repo, *args)
            with patch.object(sync, 'git', side_effect=unchanged_git):
                sync.validate_deployment(repo, old, release)
                (repo / sync.DEPLOY_FILES[0]).write_bytes(b'local drift')
                with self.assertRaisesRegex(RuntimeError, 'Deployment configuration changed'):
                    sync.validate_deployment(repo, old, release)

    def test_successful_cutover_and_app_only_rollback(self):
        old = 'f' * 40
        original = 'CC_APP_IMAGE=old\nCC_OPERATIONS_IMAGE=ops\nCC_LOCAL_PORT=4300\n'
        for fail in (False, True):
            with self.subTest(fail=fail), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                stage, backup = root / 'stage', root / 'backup'
                stage.mkdir(); backup.mkdir()
                config = stage / 'compose.env'
                config.write_text(original)
                (stage / 'active-release.txt').write_text(old + '\n')
                args = SimpleNamespace(stage_dir=stage, repo_dir=root, backup_dir=backup)
                starts = []
                def fake_run(*command, env=None):
                    if command[:3] == ('docker', 'context', 'show'):
                        return b'default'
                    if command[:3] == ('docker', 'context', 'inspect'):
                        return b'unix:///tmp/synthetic.sock'
                    if command[:2] == ('docker', 'compose'):
                        action = command[10:]
                        if action[0] == 'config':
                            return json.dumps({'name': sync.PROJECT, 'services': {'app': {'image': 'old'}, 'nginx': {'ports': [{'host_ip': '127.0.0.1', 'published': '4300'}]}}}).encode()
                        if action[0] == 'up':
                            starts.append(config.read_text())
                            if fail and len(starts) == 1:
                                raise RuntimeError('Synthetic startup failure')
                        return b''
                    if command[:2] == ('docker', 'inspect'):
                        return (sync.PROJECT if 'Labels' in command[3] else 'old' if 'Config.Image' in command[3] else 'sha256:synthetic').encode()
                    if command[:3] == ('docker', 'image', 'inspect'):
                        return (self.sha if 'Labels' in command[4] else 'sha256:synthetic').encode()
                    if command[:2] == ('docker', 'pull'):
                        return b''
                    raise AssertionError(f'Unexpected synthetic command: {command}')
                def fake_backup(*args, **kwargs):
                    (backup / 'last-success').touch()
                    return SimpleNamespace(returncode=0)
                with patch.object(sync, 'run', side_effect=fake_run), patch.object(sync, 'health'), patch.object(sync, 'main_sha', return_value=self.sha), patch.object(sync, 'validate_deployment'), patch.object(sync.subprocess, 'run', side_effect=fake_backup):
                    if fail:
                        with self.assertRaisesRegex(RuntimeError, 'Synthetic startup failure'):
                            sync.apply_release(args, old, self.release)
                        self.assertEqual(config.read_text(), original)
                        self.assertEqual((stage / 'active-release.txt').read_text().strip(), old)
                        self.assertTrue((stage / 'update-blocked.txt').exists())
                        self.assertEqual(len(starts), 2)
                    else:
                        sync.apply_release(args, old, self.release)
                        self.assertEqual((stage / 'active-release.txt').read_text().strip(), self.sha)
                        self.assertIn(self.release['runtime'], config.read_text())
                        self.assertEqual(len(starts), 1)
                    self.assertFalse((stage / 'update.lock').exists())
                    self.assertFalse((backup / 'lock').exists())


if __name__ == '__main__':
    unittest.main()
