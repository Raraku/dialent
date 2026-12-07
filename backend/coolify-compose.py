#!/usr/bin/env python3
"""Render the Dialent stack for Coolify's Docker Compose Empty resource."""

import argparse
import base64
import io
import json
from pathlib import Path
import tarfile
import textwrap


def dockerfile(backend: Path) -> str:
    files = [backend / name for name in ("go.mod", "go.sum", "schema.sql")]
    files.extend(sorted(path for path in backend.glob("*.go") if not path.name.endswith("_test.go")))
    archive = io.BytesIO()
    with tarfile.open(fileobj=archive, mode="w:gz") as tar:
        for path in files:
            contents = path.read_bytes()
            entry = tarfile.TarInfo(path.name)
            entry.size = len(contents)
            entry.mode = 0o644
            tar.addfile(entry, io.BytesIO(contents))
    encoded = base64.b64encode(archive.getvalue()).decode("ascii")
    source_layer = f"RUN base64 -d <<'DIALENT_SOURCE' | tar -xz\n{encoded}\nDIALENT_SOURCE"
    template = (backend / "Dockerfile").read_text()
    template = template.replace("COPY go.mod go.sum ./", source_layer)
    return template.replace("COPY *.go schema.sql ./\n", "")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("environment", choices=("sandbox", "production"))
    parser.add_argument("--revenuecat-app-id", help="Enable the existing Dialent Apple product catalog")
    args = parser.parse_args()
    backend = Path(__file__).resolve().parent
    compose = (backend.parent / "compose.yaml").read_text()
    compose = compose.replace("${DIALENT_IMAGE_TAG:-local}", args.environment)
    inline = "    build:\n      context: .\n      dockerfile_inline: |\n"
    compose = compose.replace("    build: ./backend\n", inline + textwrap.indent(dockerfile(backend), "        "))
    compose = compose.replace("${POSTGRES_PASSWORD:?}", "${SERVICE_PASSWORD_64_POSTGRES}")
    compose = compose.replace("${AUTH_SECRET:?}", "${SERVICE_PASSWORD_64_API}")
    compose = compose.replace("${REVENUECAT_WEBHOOK_SECRET:-}", "${SERVICE_PASSWORD_64_WEBHOOK}")
    compose = compose.replace("${REVENUECAT_ENVIRONMENT:-SANDBOX}", args.environment.upper())
    if args.environment == "sandbox":
        compose = compose.replace("${STARTER_CREDITS:-0}", "${STARTER_CREDITS:-20}")
    if args.revenuecat_app_id:
        products = [
            {"id": "app.repartee.credits.100", "kind": "refill", "credits": 100},
            {"id": "app.repartee.credits.monthly", "kind": "subscription", "credits": 500},
        ]
        compose = compose.replace("${REVENUECAT_APP_ID:-}", json.dumps(args.revenuecat_app_id))
        compose = compose.replace("${REVENUECAT_PRODUCTS:-[]}", json.dumps(json.dumps(products)))
    print(compose, end="")


if __name__ == "__main__":
    main()
