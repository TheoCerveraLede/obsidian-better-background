#!/usr/bin/env python3
"""
Zero-dependency bundler & vault installer for Better Live Background.
Bundles src/*.js into CommonJS main.js for Obsidian (when Node/esbuild isn't installed),
and optionally copies manifest.json, main.js, and styles.css into an Obsidian vault.

Usage:
  python3 build.py
  python3 build.py --install /home/publico/Documentos/gitproyects/obsidian-facultad
"""

import argparse
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent

MODULE_ORDER = [
    "src/constants.js",
    "src/mediaUtils.js",
    "src/scheduler.js",
    "src/wallpaperDom.js",
    "src/settingsTab.js",
    "src/main.js",
]

IMPORT_RE = re.compile(
    r"^\s*import\s+(?:[\s\S]*?)\s+from\s+['\"]([^'\"]+)['\"];?\s*$",
    re.MULTILINE,
)


def extract_obsidian_imports(source: str) -> set[str]:
    names: set[str] = set()
    for match in re.finditer(
        r"^\s*import\s*\{([^}]+)\}\s*from\s*['\"]obsidian['\"];?\s*$",
        source,
        re.MULTILINE,
    ):
        for token in match.group(1).split(","):
            clean = token.strip()
            if clean:
                names.add(clean)
    return names


def transform_module(rel_path: str, source: str) -> str:
    # Remove all ES import statements
    code = IMPORT_RE.sub("", source)
    # Transform `export default class Foo` -> `class Foo`
    code = re.sub(r"\bexport\s+default\s+class\s+", "class ", code)
    # Transform `export class / export async function / export function / export const / export let`
    code = re.sub(
        r"\bexport\s+(?=(?:async\s+)?function\b|class\b|const\b|let\b|var\b)",
        "",
        code,
    )
    return f"// ============================================================================\n// Module: {rel_path}\n// ============================================================================\n{code.strip()}\n"


def build_bundle() -> Path:
    obsidian_symbols: set[str] = set()
    chunks: list[str] = []

    for rel_path in MODULE_ORDER:
        full_path = ROOT / rel_path
        src = full_path.read_text(encoding="utf-8")
        obsidian_symbols |= extract_obsidian_imports(src)
        chunks.append(transform_module(rel_path, src))

    sorted_symbols = ", ".join(sorted(obsidian_symbols))
    header = (
        '"use strict";\n'
        "// Auto-generated bundle from src/*.js — run `python3 build.py` or `npm run build` to rebuild.\n"
        f'const {{ {sorted_symbols} }} = require("obsidian");\n\n'
    )
    footer = (
        "\nBetterLiveBackgroundPlugin.default = BetterLiveBackgroundPlugin;\n"
        "module.exports = BetterLiveBackgroundPlugin;\n"
    )

    out_path = ROOT / "main.js"
    out_path.write_text(header + "\n".join(chunks) + footer, encoding="utf-8")
    print(f"[build.py] Built {out_path} ({out_path.stat().st_size} bytes)")
    return out_path


def install_to_vault(vault_dir: Path) -> None:
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    plugin_id = manifest["id"]
    target_dir = vault_dir / ".obsidian" / "plugins" / plugin_id
    target_dir.mkdir(parents=True, exist_ok=True)

    for filename in ("manifest.json", "main.js", "styles.css"):
        shutil.copy2(ROOT / filename, target_dir / filename)
    print(f"[build.py] Installed {plugin_id} -> {target_dir}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Better Live Background plugin.")
    parser.add_argument(
        "--install",
        type=Path,
        default=None,
        help="Path to target Obsidian vault root to install built files.",
    )
    args = parser.parse_args()
    build_bundle()
    if args.install:
        install_to_vault(args.install.resolve())


if __name__ == "__main__":
    main()
