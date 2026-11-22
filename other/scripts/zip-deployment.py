"""Zip a curated deployment folder, never a repository checkout."""
import pathlib, sys, zipfile
source, target = (pathlib.Path(value).resolve() for value in sys.argv[1:])
if not (source / 'manifest.json').is_file():
    raise SystemExit('Deployment manifest is missing. Run stage-deployment.cjs first.')
if target.is_relative_to(source):
    raise SystemExit('ZIP output must be outside the staged directory.')
with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as archive:
    for file in sorted(source.rglob('*')):
        if file.is_file():
            if file.is_symlink() or 'node_modules' in file.relative_to(source).parts:
                raise SystemExit('Unexpected dependency tree or link in deployment package.')
            archive.write(file, file.relative_to(source).as_posix())
print(f'Deployment ZIP created: {target.name}')
