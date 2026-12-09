#!/bin/bash

target_dir=/tools/devel/linux/DTI/DTIPlayground/dtiplayground/api/static/spa
# Command Builder forms come from the installed DTIPlayground's own argparse definitions:
# regenerate them with the server's Python so they match the backend being deployed to.
if python -c "import dtiplayground" 2>/dev/null; then
  python scripts/generate_command_schemas.py || { echo "Command schema generation failed" >&2; exit 1; }
else
  echo "WARNING: dtiplayground not importable by $(command -v python); keeping src/data/command-schemas.json as committed" >&2
fi
npm run build
cd dist
# zip -r appends to an existing archive, so start fresh to avoid accumulating stale build files
rm -f $target_dir/spa.zip
zip -r $target_dir/spa.zip ./spa
cd ..


