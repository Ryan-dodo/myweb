"""Versioned photo storage. No comparison between different photos."""
import filecmp
import hashlib
import json
import os
import re
import shutil
import tempfile
from pathlib import Path

ROOT = Path.cwd()
WALL = ROOT / "wall-uploads"
ORIGINALS = WALL / "originals"
META = WALL / "metadata"
PREVIEWS = WALL / "previews"
LEGACY = ROOT.parent / "frontend" / "src" / "photos"
BACKUP = ROOT / ".photo-backup-v1"
PLAN = BACKUP / "migration.json"
DONE = WALL / ".layout-v2"
MIME = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
        ".gif": "image/gif", ".webp": "image/webp"}


def images(folder):
    for path in folder.glob("*"):
        if (path.suffix.lower() in MIME and not path.name.startswith(".")
                and not path.is_symlink() and path.is_file()):
            yield path


def identifier(name, runtime):
    return hashlib.sha256((("upload/" if runtime else "") + name).encode()).hexdigest()


def copy_checked(src, dst):
    if src.is_symlink() or dst.is_symlink() or not src.is_file():
        raise ValueError("Invalid photo path")
    if not dst.exists():
        with tempfile.NamedTemporaryFile(dir=dst.parent, delete=False) as tmp:
            stage = Path(tmp.name)
        try:
            shutil.copy2(src, stage)
            if not filecmp.cmp(src, stage, shallow=False):
                raise OSError("Photo verification failed")
            os.link(stage, dst)
        finally:
            stage.unlink(missing_ok=True)
    if not filecmp.cmp(src, dst, shallow=False):
        raise FileExistsError("Refusing to overwrite an existing file")


def migrate():
    for folder in (ORIGINALS, META, PREVIEWS, WALL / "trash"):
        folder.mkdir(parents=True, exist_ok=True)
    if DONE.exists():
        return
    BACKUP.mkdir(mode=0o700, exist_ok=True)
    if not PLAN.exists():
        # Every entry is copied into a private backup before changing the live paths.
        assets = LEGACY.parents[1] / "dist" / "assets"
        # Vite can share one asset between multiple distinct gallery entries.
        aliases = {}
        for bundle in assets.glob("index-*.js"):
            aliases.update(re.findall(
                r'([0-9a-f]{64})\.webp".{1,5}/assets/([a-f0-9]{64}-[\w-]+\.webp)',
                bundle.read_text()))
        moves = []
        rows = []
        for folder, label in ((LEGACY, "legacy"), (WALL, "uploads")):
            for path in images(folder):
                runtime = folder == WALL
                key = identifier(path.name, runtime)
                if runtime:
                    choices = list(PREVIEWS.glob(path.stem + ".*"))
                else:
                    choices = [assets / aliases[key]] if key in aliases else list(assets.glob(key + "-*.webp"))
                if len(choices) != 1 or choices[0].suffix not in (".webp", ".jpg"):
                    raise ValueError("Missing or ambiguous preview for " + key)
                preview = choices[0]
                stem = path.stem if runtime else key
                dst = ORIGINALS / (stem + path.suffix)
                metadata = META / (stem + ".json")
                old_meta = path.with_suffix(".json")
                saved = BACKUP / label
                saved.mkdir(exist_ok=True)
                copy_checked(path, saved / path.name)
                copy_checked(path, dst)
                moves.append([label, path.name])
                if runtime and old_meta.exists():
                    copy_checked(old_meta, saved / old_meta.name)
                    copy_checked(old_meta, metadata)
                    moves.append([label, old_meta.name])
                else:
                    value = {"name": path.name}
                    if metadata.exists() and json.loads(metadata.read_text()) != value:
                        raise FileExistsError("Metadata conflict")
                    metadata.write_text(json.dumps(value))
                thumb = PREVIEWS / (stem + preview.suffix)
                if not runtime:
                    copy_checked(preview, thumb)
                copy_checked(thumb, BACKUP / thumb.name)
                rows.append(key)
        if len(rows) != len(list(images(ORIGINALS))) or len(set(rows)) != len(rows):
            raise ValueError("Photo inventory mismatch")
        pending = BACKUP / "migration.tmp"
        pending.write_text(json.dumps(dict(moves=moves, ids=rows)))
        pending.replace(PLAN)
    plan = json.loads(PLAN.read_text())
    # Resume an interrupted cleanup without touching the trash or any new uploads.
    for label, name in plan["moves"]:
        if Path(name).name != name or label not in ("legacy", "uploads"):
            raise ValueError("Unexpected backup entry")
        source = (LEGACY if label == "legacy" else WALL) / name
        if source.exists():
            if source.is_symlink() or not filecmp.cmp(source, BACKUP / label / name, shallow=False):
                raise ValueError("Source changed since backup")
            os.replace(source, BACKUP / label / name)
    DONE.write_text("2\n")
