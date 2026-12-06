#!/usr/bin/env python3
"""Fail when a feature reaches into another feature's internals, or `shared/` imports a feature."""

import ast
import re
import sys
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = ROOT / "api"
APP = API / "app"
WEB_SRC = ROOT / "web" / "src"
SHARED = "shared"
API_PUBLIC = "service"
WEB_PUBLIC = "index"
API_FIX = "Import `app.{feature}.service` instead, or move the code both features need into `app/shared/`."
WEB_FIX = "Import `{feature}/index.ts` instead, or move the code both features need into `src/shared/`."
TS_IMPORT = re.compile(
    r"""(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\bvi\.mock\s*\(\s*)["']([^"']+)["']"""
)


@dataclass(frozen=True)
class Import:
    source: Path
    line: int
    target: str
    owner: str | None
    feature: str
    inside: tuple[str, ...]


def feature_folders(base: Path) -> set[str]:
    return {
        p.name
        for p in base.iterdir()
        if p.is_dir() and not p.name.startswith(("_", "."))
    }


def python_imports(source: Path) -> Iterator[tuple[int, str]]:
    package = list(source.relative_to(API).with_suffix("").parts[:-1])
    for node in ast.walk(ast.parse(source.read_text(), filename=str(source))):
        if isinstance(node, ast.Import):
            yield from ((node.lineno, alias.name) for alias in node.names)
        if isinstance(node, ast.ImportFrom):
            base = package[: len(package) - node.level + 1] if node.level else []
            module = ".".join(base + (node.module.split(".") if node.module else []))
            yield from ((node.lineno, f"{module}.{alias.name}") for alias in node.names)


def api_imports() -> Iterator[Import]:
    known = feature_folders(APP)
    for source in sorted(APP.rglob("*.py")):
        owner = source.relative_to(APP).parts[0]
        if owner not in known:
            continue
        for line, module in python_imports(source):
            parts = module.split(".")
            if parts[0] == APP.name and len(parts) > 1 and parts[1] in known:
                yield Import(source, line, module, owner, parts[1], tuple(parts[2:]))


def resolved(source: Path, specifier: str) -> Path | None:
    if specifier.startswith("."):
        target = (source.parent / specifier).resolve()
    elif specifier.startswith("@/"):
        target = (WEB_SRC / specifier[2:]).resolve()
    else:
        return None
    return target if target.is_relative_to(WEB_SRC) else None


def web_imports() -> Iterator[Import]:
    known = feature_folders(WEB_SRC)
    for source in sorted(p for p in WEB_SRC.rglob("*") if p.suffix in (".ts", ".tsx")):
        first = source.relative_to(WEB_SRC).parts[0]
        owner = first if first in known else None
        for line, text in enumerate(source.read_text().splitlines(), start=1):
            for specifier in TS_IMPORT.findall(text):
                target = resolved(source, specifier)
                if target is None:
                    continue
                parts = target.relative_to(WEB_SRC).with_suffix("").parts
                if parts and parts[0] in known:
                    yield Import(
                        source,
                        line,
                        specifier,
                        owner,
                        parts[0],
                        parts[1:] or (WEB_PUBLIC,),
                    )


def fix_for(found: Import, public: str, fix: str) -> str | None:
    if found.feature in (found.owner, SHARED):
        return None
    if found.owner == SHARED:
        return f"`{SHARED}/` imports no feature. Move the code into `{found.feature}/`, or pass the value in."
    if found.inside[:1] == (public,):
        return None
    return fix.format(feature=found.feature)


def main() -> int:
    failures = []
    for imports, public, fix in (
        (api_imports, API_PUBLIC, API_FIX),
        (web_imports, WEB_PUBLIC, WEB_FIX),
    ):
        for found in imports():
            problem = fix_for(found, public, fix)
            if problem:
                failures.append(
                    f"{found.source.relative_to(ROOT)}:{found.line} imports {found.target}. {problem}"
                )
    print("\n".join(failures) or "boundaries ok")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
