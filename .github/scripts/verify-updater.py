import base64
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


def verify(tag, repo):
    config_path = Path(__file__).resolve().parents[2] / "src-tauri" / "tauri.conf.json"
    config = json.loads(config_path.read_text())
    if tag != f"v{config['version']}":
        raise ValueError("Release tag does not match the checkout version")

    release = json.loads(subprocess.check_output([
        "gh", "release", "view", tag, "--repo", repo, "--json", "assets",
    ]))
    assets_by_url = {
        asset[url]: asset["name"]
        for asset in release["assets"]
        for url in ("url", "apiUrl")
    }

    with TemporaryDirectory() as temp:
        directory = Path(temp)

        def fetch(name):
            path = directory / name
            if not path.exists():
                subprocess.run([
                    "gh", "release", "download", tag, "--repo", repo,
                    "--pattern", name, "--output", str(path),
                ], check=True)
            return path

        manifest = json.loads(fetch("latest.json").read_text())
        if manifest["version"] != config["version"]:
            raise ValueError("Updater manifest does not match the release version")

        platforms = manifest["platforms"]
        required = {
            "darwin-aarch64": ".app.tar.gz",
            "darwin-x86_64": ".app.tar.gz",
            "darwin-aarch64-app": ".app.tar.gz",
            "darwin-x86_64-app": ".app.tar.gz",
            "windows-x86_64": (".msi", ".exe"),
            "windows-x86_64-msi": ".msi",
            "windows-x86_64-nsis": ".exe",
            "linux-x86_64": ".AppImage",
            "linux-x86_64-appimage": ".AppImage",
            "linux-x86_64-deb": ".deb",
            "linux-x86_64-rpm": ".rpm",
        }
        missing = required.keys() - platforms.keys()
        if missing:
            raise ValueError(f"Missing updater platforms: {sorted(missing)}")

        public_key = directory / "updater.pub"
        public_key.write_bytes(base64.b64decode(config["plugins"]["updater"]["pubkey"], validate=True))
        verified = set()

        for platform, entry in platforms.items():
            suffix = required.get(platform)
            if platform.startswith("darwin-"):
                suffix = ".app.tar.gz"
            if not suffix:
                raise ValueError(f"Unsupported updater platform: {platform}")

            name = assets_by_url.get(entry["url"], "")
            if not name.endswith(suffix) or not all(
                char.isascii() and (char.isalnum() or char in "-_.") for char in name
            ):
                raise ValueError(f"Unexpected updater asset URL for {platform}: {entry['url']}")

            published = fetch(f"{name}.sig").read_text().strip()
            if entry["signature"].strip() != published:
                raise ValueError(f"Manifest signature differs from the release signature for {platform}")

            if name not in verified:
                signature = directory / f"{name}.minisig"
                signature.write_bytes(base64.b64decode(published, validate=True))
                subprocess.run([
                    "minisign", "-Vm", str(fetch(name)), "-p", str(public_key),
                    "-x", str(signature),
                ], check=True)
                verified.add(name)
            print(f"Verified {platform}: {name}", flush=True)


if __name__ == "__main__":
    verify(*sys.argv[1:])
