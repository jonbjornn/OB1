#!/usr/bin/env python3
"""Build from private settings outside the checkout; never print credentials."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import urllib.request

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--settings', required=True, type=Path)
parser.add_argument('--validate-only', action='store_true')
args = parser.parse_args()
settings_path = args.settings.resolve()
settings = json.loads(settings_path.read_text())
root = Path(__file__).resolve().parent
if root.parent.parent in settings_path.parents:
    parser.error('Keep private settings outside the repository.')
# Pin and verify the font, keeping this build dependency beside private settings.
font = settings_path.parent / 'DejaVuSans.ttf'
font_url = 'https://raw.githubusercontent.com/matplotlib/matplotlib/v3.10.6/lib/matplotlib/mpl-data/fonts/ttf/DejaVuSans.ttf'
font_sha = '3fdf69cabf06049ea70a00b5919340e2ce1e6d02b0cc3c4b44fb6801bd1e0d22'
if not font.exists():
    with urllib.request.urlopen(font_url, timeout=30) as response:
        data = response.read(2 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != font_sha:
        parser.error('Downloaded font failed SHA-256 verification.')
    font.write_bytes(data)
if hashlib.sha256(font.read_bytes()).hexdigest() != font_sha:
    parser.error('Cached font failed SHA-256 verification.')
env = dict(os.environ)
env['OB1_FONT_PATH'] = str(font)
for field in ['device_name','device_token','feed_url','api_encryption_key','fallback_password']:
    value = settings.get(field)
    if not isinstance(value,str) or not value:
        parser.error(f'Missing settings field: {field}')
    env['OB1_'+field.upper()] = value
env['OB1_BUILD_PATH'] = str(settings_path.parent / 'build')
env['ESPHOME_DATA_DIR'] = str(settings_path.parent / 'esphome-data')
log_path = settings_path.parent / 'build.log'
command = [sys.executable, '-m', 'esphome', 'config' if args.validate_only else 'compile', str(root/'ob1-screen.yaml')]
with log_path.open('w') as log:
    os.chmod(log_path,0o600)
    process = subprocess.run(command,env=env,stdout=log,stderr=subprocess.STDOUT)
output = log_path.read_text(errors='replace')
for key in ['device_token','api_encryption_key','fallback_password']:
    output = output.replace(settings[key], '[REDACTED]')
if process.returncode:
    print('\n'.join(output.splitlines()[-75:]))
    raise SystemExit(process.returncode)
print('Configuration validated.' if args.validate_only else 'Firmware compiled.')
if not args.validate_only:
    print('\n'.join(output.splitlines()[-12:]))
    for path in sorted((settings_path.parent/'build').rglob('firmware*.bin')):
        print(path)
