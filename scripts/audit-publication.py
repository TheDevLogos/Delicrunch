#!/usr/bin/env python3
"""Audit tracked and proposed Git files without printing matched secret values."""
import json
from pathlib import Path
import re
import subprocess
import sys

paths = set(subprocess.check_output(['git', 'ls-files'], text=True).splitlines())
paths.update(subprocess.check_output(['git', 'ls-files', '--others', '--exclude-standard'], text=True).splitlines())
secrets = re.compile(r'(?:sk_(?:live|test)_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9]{16,}|APP_USR-[A-Za-z0-9-]{16,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{15,})')
contact = re.compile(r'alonsovl\.logos(?:88)?@gmail\.com|639[ -]?148[ -]?0499|Circuito Valle|VILA880704')
findings = []
for name in sorted(paths):
    path = Path(name)
    if not path.is_file():
        continue
    if re.search(r'(^|/)\.env(?:\..*)?$', name) and path.name != '.env.example':
        findings.append({'path': name, 'kind': 'environment_file'})
    if name.endswith(('.log', '.pem', '.p12', '.jks', '.keystore', '.dump')):
        findings.append({'path': name, 'kind': 'private_or_generated_artifact'})
    try:
        content = path.read_text()
    except (UnicodeError, OSError):
        continue
    for number, line in enumerate(content.splitlines(), 1):
        if secrets.search(line):
            findings.append({'path': name, 'line': number, 'kind': 'credential_pattern'})
        if contact.search(line) and path.name not in {'privacy-policy.html', 'terms.html', 'delete-account.html', 'audit-publication.py'}:
            findings.append({'path': name, 'line': number, 'kind': 'contact_outside_legal'})
print(json.dumps({'files_checked': len(paths), 'findings': findings}, indent=2))
sys.exit(bool(findings))
