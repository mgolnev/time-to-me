"""Prepare a flat upload bundle for Amvera, without credentials or personal data."""
from pathlib import Path
import argparse
import shutil
import tarfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, default=root / 'amvera-upload')
target = parser.parse_args().output.resolve()
target.mkdir(exist_ok=True)
for name in ('server.mjs', 'amvera.yml'):
    shutil.copy2(root / 'app' / name, target / name)
(target / 'Dockerfile').write_text(
    'FROM node:24-alpine\nRUN apk add --no-cache su-exec\nWORKDIR /app\n'
    'COPY --chown=node:node server.mjs ./\n'
    'ADD --chown=node:node dist.tar.gz ./\n'
    'ENV DATA_DIR=/data/time-to-me\nEXPOSE 8080\n'
    'ENTRYPOINT ["/bin/sh", "/app/entrypoint.sh"]\n'
    'CMD ["node", "server.mjs"]\n'
)
with tarfile.open(target / 'dist.tar.gz', 'w:gz') as archive:
    archive.add(root / 'app' / 'dist', arcname='dist')
    for name in ('cloud-store.mjs', 'cloud-api.mjs', 'entrypoint.sh'):
        archive.add(root / 'app' / name, arcname=name)
print(target)
