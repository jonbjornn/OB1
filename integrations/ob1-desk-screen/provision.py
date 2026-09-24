#!/usr/bin/env python3
"""Create private device settings and print only the enrollment digest."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import secrets
from urllib.parse import urlparse

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output-dir',type=Path,required=True)
parser.add_argument('--feed-url',required=True)
parser.add_argument('--name',default='ob1-desk-01')
args=parser.parse_args()
target=args.output_dir.resolve()
repo=Path(__file__).resolve().parents[2]
if target==repo or repo in target.parents:
    parser.error('Output directory must be outside the checkout.')
url=urlparse(args.feed_url)
if url.scheme!='https' or url.query or url.username or not url.path.endswith('/device-feed'):
    parser.error('Use the HTTPS device-feed URL without credentials or query parameters.')
target.mkdir(parents=True,exist_ok=True,mode=0o700)
path=target/'device-settings.json'
settings={
    'device_name':args.name,
    'feed_url':args.feed_url,
    'device_token':'ob1d_'+secrets.token_urlsafe(32),
    'api_encryption_key':base64.b64encode(secrets.token_bytes(32)).decode(),
    'fallback_password':secrets.token_urlsafe(12),
}
fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'w') as file: json.dump(settings,file,indent=2); file.write('\n')
digest=hashlib.sha256(settings['device_token'].encode()).hexdigest()
(target/'device-token.sha256').write_text(digest+'\n')
print('Private settings created:',path)
print('Enrollment SHA-256 (not an authentication credential):',digest)
