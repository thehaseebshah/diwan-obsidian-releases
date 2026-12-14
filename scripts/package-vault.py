"""Package only the three published plug-in files, never a user's vault."""
import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

PLUGIN = "diwan-livesync-r2"
ROOT = "Knowledge/.obsidian/"


def package(tag, assets, output):
    files = {}
    for name in ("manifest.json", "main.js", "styles.css"):
        path = assets / name
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            raise ValueError(f"Missing or invalid release asset: {name}")
        files[name] = path.read_bytes()
    manifest = json.loads(files["manifest.json"])
    if manifest["id"] != PLUGIN or manifest["version"] != tag:
        raise ValueError("Unexpected plug-in ID or release version")

    entries = {ROOT + "community-plugins.json": (json.dumps([PLUGIN]) + "\n").encode()}
    for name, data in files.items():
        entries[f"{ROOT}plugins/{PLUGIN}/{name}"] = data

    with ZipFile(output, "x") as archive:
        for name, data in entries.items():
            entry = ZipInfo(name)
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED)
    with ZipFile(output) as archive:
        if archive.namelist() != list(entries) or any(archive.read(k) != v for k, v in entries.items()):
            raise ValueError("Archive verification failed")


if __name__ == "__main__":
    package(sys.argv[1], Path(sys.argv[2]), Path("Knowledge.zip"))
