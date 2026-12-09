"""Prepare a flat upload bundle for Amvera, without credentials or personal data."""
from pathlib import Path
import shutil
import tarfile

root = Path(__file__).resolve().parents[1]
target = root / 'amvera-upload'
target.mkdir(exist_ok=True)
for name in ('server.mjs', 'amvera.yml'):
    shutil.copy2(root / 'app' / name, target / name)
(target / 'Dockerfile').write_text(
    'FROM node:24-alpine\nWORKDIR /app\n'
    'COPY --chown=node:node server.mjs ./\n'
    'ADD --chown=node:node dist.tar.gz ./dist/\n'
    'USER node\nEXPOSE 8080\nCMD ["node", "server.mjs"]\n'
)
with tarfile.open(target / 'dist.tar.gz', 'w:gz') as archive:
    for path in sorted((root / 'app' / 'dist').iterdir()):
        archive.add(path, arcname=path.name)
print(target)
