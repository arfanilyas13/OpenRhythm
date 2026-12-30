"""Assemble the APK using only local sources. Keep the local preview signing key out of source archives."""
import io, zipfile, os, sys, base64, hashlib
from xml.etree import ElementTree as ET
from pathlib import Path
from struct import pack,unpack_from
from cryptography import x509
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives import serialization as ser, hashes
from cryptography.hazmat.primitives.serialization import pkcs7 as cms
from cryptography.hazmat.primitives.serialization import pkcs12
from dex import dex,u32,u16
root=Path(__file__).resolve().parents[1]
main=root/'app/src/main'
version='1.0.0'
package='io.github.arfanilyas13.openrhythm'
code='1'
def chunk(code,header,body=b''):
    return u16(code,len(header)+8)+u32(len(header)+len(body)+8)+header+body
def pool(strings):
    offsets=b'';st=b''
    for name in strings:
        offsets+=u32(len(st))
        data=name.encode()
        assert max(len(name),len(data))<128
        st+=bytes([len(name),len(data)])+data+b'\0'
    st+=bytes(-len(st)%4)
    return chunk(1,u32(len(strings),0,256,28+len(offsets),0),offsets+st)
# Single adaptive launcher and its two raster layers. Resource indices are
# stable across the compiled XML references and the two configurations.
paths=('res/drawable/launcher.xml','res/drawable-nodpi/note_bg.png','res/drawable-nodpi/note_fg.png')
refs={'@drawable/'+Path(p).stem:0x7f010000+i for i,p in enumerate(paths)}
def resources():
    names=pool(['drawable']);keys=pool([Path(p).stem for p in paths])
    n=len(paths)
    spec=chunk(0x202,u32(1,n),u32(*([0]*n)))
    def variant(density,indices):
        config=u32(64)+bytes(10)+u16(density)+bytes(48)
        entries=b'';offsets=[]
        for i in range(n):
            if i not in indices:
                offsets.append(0xffffffff)
                continue
            offsets.append(len(entries))
            entries+=u16(8,0)+u32(i)+u16(8,0x0300)+u32(i)
        return chunk(0x201,u32(1,n,20+len(config)+4*n)+config,u32(*offsets)+entries)
    res=variant(0,[0])+variant(65535,[1,2])
    name=package.encode('utf-16le').ljust(256,b'\0')
    pkg=chunk(0x200,u32(127)+name+u32(288,1,288+len(names),n,0),names+keys+spec+res)
    return chunk(2,u32(1),pool(paths)+pkg)
def compiled_xml(file, is_manifest=False):
    ns='http://schemas.android.com/apk/res/android'
    prefix='{'+ns+'}'
    ids={'label':1,'icon':2,'name':3,'exported':16,'screenOrientation':30,'configChanges':31,
         'minSdkVersion':0x20c,'versionCode':0x21b,'versionName':0x21c,'targetSdkVersion':0x270,'allowBackup':0x280}
    tree=ET.parse(main/file).getroot()
    if is_manifest:
        tree.set('package',package);tree.set(prefix+'versionCode',code);tree.set(prefix+'versionName',version)
        tree.insert(0,ET.Element('uses-sdk',{prefix+'minSdkVersion':'26',prefix+'targetSdkVersion':'34'}))
    else:
        ids={'drawable':0x199}
    strings=list(ids)
    def s(v):
        if v not in strings:strings.append(v)
        return strings.index(v)
    na=0xffffffff
    def node(t,data):return chunk(t,u32(1,na),data)
    def element(el):
        name=s(el.tag);attributes=b''
        for k,v in sorted(el.attrib.items(),key=lambda a:ids.get(a[0].replace(prefix,''),0x20000)):
            n=na
            if k.startswith(prefix):n=s(ns);k=k[len(prefix):]
            raw=na
            if k in ['versionCode','minSdkVersion','targetSdkVersion']:typ=16;val=int(v)
            elif k in ('icon','drawable'):typ=1;val=refs[v]
            elif k=='screenOrientation':typ=16;val=0xffffffff
            elif k=='configChanges':typ=17;val=0xff0
            elif v in ['true','false']:typ=18;val=na if v=='true' else 0
            else:typ=3;val=raw=s(v)
            attributes+=u32(n,s(k),raw)+u16(8,typ<<8)+u32(val)
        start=node(0x102,u32(na,name)+u16(20,20,len(el.attrib),0,0,0)+attributes)
        return start+b''.join(element(child) for child in el)+node(0x103,u32(na,name))
    space=u32(s('android'),s(ns))
    body=node(0x100,space)+element(tree)+node(0x101,space)
    mapping=chunk(0x180,b'',u32(*(0x01010000+v for v in ids.values())))
    return chunk(3,b'',pool(strings)+mapping+body)
def keypair():
    from datetime import datetime,timezone,timedelta
    from cryptography.hazmat.primitives.asymmetric import rsa
    folder=Path(os.environ['OR_SIGNING_DIR']).resolve()
    assert not folder.is_relative_to(root)
    path=folder/'openrhythm-dev.p12'
    if not path.exists():
        if (root/'tools/certificate.sha256').exists():raise RuntimeError('Original editor signer missing. Use another app ID for a local derivative.')
        key=rsa.generate_private_key(public_exponent=65537,key_size=3072)
        name=x509.Name([x509.NameAttribute(x509.oid.NameOID.COMMON_NAME,'OpenRhythm Development')])
        now=datetime.now(timezone.utc)
        cert=x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(days=730)).not_valid_after(now+timedelta(days=11500)).sign(key,hashes.SHA256())
        with path.open('xb') as f:f.write(pkcs12.serialize_key_and_certificates(b'voltnotes',key,cert,None,ser.NoEncryption()))
        path.chmod(0o600)
        (root/'tools/certificate.sha256').write_text(cert.fingerprint(hashes.SHA256()).hex())
    key,cert,_=pkcs12.load_key_and_certificates(path.read_bytes(),None)
    assert cert.fingerprint(hashes.SHA256()).hex()==(root/'tools/certificate.sha256').read_text()
    return key,cert
def h(b):return hashlib.sha256(b).digest()
def jar(entries,key,cert):
    dig=lambda b:base64.b64encode(h(b))
    section=lambda name,b:b'Name: '+name.encode()+b'\r\nSHA-256-Digest: '+dig(b)+b'\r\n\r\n'
    m={k:section(k,v) for k,v in entries.items()}
    mf=b'Manifest-Version: 1.0\r\nCreated-By: OpenRhythm\r\n\r\n'+b''.join(m.values())
    sf=b'Signature-Version: 1.0\r\nCreated-By: OpenRhythm\r\nX-Android-APK-Signed: 2\r\nSHA-256-Digest-Manifest: '+dig(mf)+b'\r\n\r\n'+b''.join(section(k,v) for k,v in m.items())
    sign=cms.PKCS7SignatureBuilder().set_data(sf).add_signer(cert,key,hashes.SHA256())
    blob=sign.sign(ser.Encoding.DER,[cms.PKCS7Options.Binary,cms.PKCS7Options.DetachedSignature,cms.PKCS7Options.NoAttributes])
    return {'META-INF/MANIFEST.MF':mf,'META-INF/VOLT.SF':sf,'META-INF/VOLT.RSA':blob}
def lp(x):return u32(len(x))+x
def q(n):return pack('<Q',n)
def v2(pre,central,tail,key,cert):
    parts=[h(b'\xa5'+lp(data[i:i+2**20])) for data in [pre,central,tail] for i in range(0,len(data),2**20)]
    digest=h(b'\x5a'+u32(len(parts))+b''.join(parts))
    algo=u32(0x103)
    data=lp(lp(algo+lp(digest)))+lp(lp(cert.public_bytes(ser.Encoding.DER)))+lp(b'')
    sig=key.sign(data,padding.PKCS1v15(),hashes.SHA256())
    pub=key.public_key().public_bytes(ser.Encoding.DER,ser.PublicFormat.SubjectPublicKeyInfo)
    signer=lp(data)+lp(lp(algo+lp(sig)))+lp(pub)
    pair=u32(0x7109871a)+lp(lp(signer))
    block=q(len(pair))+pair
    size=q(len(block)+24)
    block=size+block+size+b'APK Sig Block 42'
    return pre+block+central+tail[:16]+u32(len(pre)+len(block))+tail[20:]
def build(unsigned=False):
    (root/'build').mkdir(exist_ok=True)
    entries={'AndroidManifest.xml':compiled_xml('AndroidManifest.xml', True),'resources.arsc':resources(),'classes.dex':dex()}
    for f in sorted(main.rglob('*')):
        if f.is_file() and f.relative_to(main).parts[0] in ('res','assets'):
            path=f.relative_to(main).as_posix()
            entries[path]=compiled_xml(path) if path.startswith('res/') and f.suffix=='.xml' else f.read_bytes()
    assert set(paths)=={p for p in entries if p.startswith('res/')}
    if not unsigned:
        key,cert=keypair()
        entries.update(jar(entries,key,cert))
    f=io.BytesIO()
    with zipfile.ZipFile(f,'w') as z:
        for name,data in entries.items():
            info=zipfile.ZipInfo(name,(2026,12,20,0,0,0))
            if name.endswith(('.arsc','.mp3','.png','.dex','.webp','.jpg','.vbo','.ibo')):
                n=-(f.tell()+30+len(name)+6)%4
                info.extra=u16(0xd935,n+2,4)+bytes(n)
            else:info.compress_type=zipfile.ZIP_DEFLATED
            z.writestr(info,data)
    b=f.getvalue();assert b[-22:-18]==b'PK\5\6'
    cd=unpack_from('<I',b,len(b)-6)[0]
    if unsigned:
        target=root/'build'/'candidate'
        target.mkdir(exist_ok=True,parents=True)
        (target/('OpenRhythm-'+version+'.apk')).write_bytes(b)
        print('Unsigned candidate only',len(b),'bytes',h(b).hex())
        return
    apk=v2(b[:cd],b[cd:-22],b[-22:],key,cert)
    (root/'build'/('OpenRhythm-'+version+'.apk')).write_bytes(apk)
    print(len(apk),'bytes',h(apk).hex())
if __name__=='__main__':build(sys.argv[1:]==['--unsigned'])
