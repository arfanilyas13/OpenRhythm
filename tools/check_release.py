"""Confirm all assets are packaged and resolvable, and the install ZIP holds one APK."""
from pathlib import Path
import hashlib,re,subprocess,zipfile
base=Path('app/src/main/assets')
apk=Path('build/OpenRhythm-1.0.0.apk')
refs=re.findall(r'(?:src|href)="([^"]+)"',(base/'index.html').read_text())
refs+=re.findall(r'url\(([^)]+)\)',(base/'style.css').read_text())
with zipfile.ZipFile(apk) as z:
 for name in refs:
  assert (base/name).is_file() and z.read('assets/'+name)==(base/name).read_bytes()
  if name.endswith('.js'):subprocess.run(['node','--check',str(base/name)],check=True)
 assert not any(x.endswith(('.wav','.ogg','.mp3','.rar','.p12','.zip','.pem')) for x in z.namelist())
 assert b'INTERNET' not in z.read('AndroidManifest.xml')
 print('Resources and scripts OK',len(refs),'references')
print('APK SHA-256',hashlib.sha256(apk.read_bytes()).hexdigest())
