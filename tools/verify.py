from zipfile import ZipFile
from pathlib import Path
from struct import unpack_from,pack
from hashlib import sha1,sha256
from zlib import adler32
from cryptography import x509
from cryptography.hazmat.primitives import serialization,hashes
from cryptography.hazmat.primitives.asymmetric import padding
version='1.0.0'
expected_code=current_code=1
apk=Path('build/OpenRhythm-1.0.0.apk')
z=ZipFile(apk);assert not z.testzip()
data=apk.read_bytes()
def unpack(s,b,i):return unpack_from('<'+s,b,i)
def ui(b,i):return unpack('I',b,i)[0]
def length(b,i=0):return b[i+4:i+4+ui(b,i)]
def parts(buf):
    while buf:
        assert len(buf)>=4 and ui(buf,0)<=len(buf)-4
        n=ui(buf,0)
        yield buf[4:4+n]
        buf=buf[n+4:]
def one(b):
    q,=parts(b)
    return q
off=data.rindex(b'PK\x05\x06')
cd=ui(data,off+16)
assert data[cd:cd+4]==b'PK\1\2' and cd+ui(data,off+12)==off
assert data[cd-16:cd]==b'APK Sig Block 42'
size=unpack('Q',data,cd-24)[0]
base=cd-size-8
assert unpack('Q',data,base)[0]==size and unpack('Q',data,base+8)[0]==size-32
assert ui(data,base+16)==0x7109871a
signer=one(one(data[base+20:cd-24]))
signed,sigs,pub=parts(signer)
digests,certs,attrs=parts(signed)
cert=x509.load_der_x509_certificate(one(certs))
assert cert.fingerprint(hashes.SHA256()).hex()==Path('tools/certificate.sha256').read_text()
assert pub==cert.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)
sig=one(sigs);digest=one(digests)
assert ui(sig,0)==ui(digest,0)==0x103
cert.public_key().verify(one(sig[4:]),signed,padding.PKCS1v15(),hashes.SHA256())
chunks=[]
for b in [data[:base],data[cd:off],data[off:off+16]+base.to_bytes(4,'little')+data[off+20:]]:
    for offset in range(0,len(b),1048576):
        a=b[offset:offset+1048576]
        chunks.append(sha256(b'\xa5'+len(a).to_bytes(4,'little')+a).digest())
assert one(digest[4:])==sha256(b'\x5a'+len(chunks).to_bytes(4,'little')+b''.join(chunks)).digest()
for info in z.infolist():
    if info.compress_type:continue
    n=info.header_offset;assert (n+30+sum(unpack('HH',data,n+26)))%4==0
print('APK signing block v2, RSA signature, certificate, '+str(len(chunks))+' digests, ZIP alignment OK')
def parseChunk(buf,i=0):
    typ,head,n=unpack('HHI',buf,i)
    assert n%4==0 and n<=len(buf)-i and n>=head
    return typ,buf[i+8:i+head],buf[i+head:i+n],i+n
def parseStr(buf,i):
    code,h,raw,end=parseChunk(buf,i)
    assert code==1
    count,styles,flags,start,s=unpack('5I',h,0)
    a=[]
    for j in range(count):
        k=i+start+ui(raw,j*4)
        assert flags==256 and buf[k+2+buf[k+1]]==0
        a.append(buf[k+2:k+2+buf[k+1]].decode('utf8'))
    return a,end
def manifest():
    _,_,b,_=parseChunk(z.read('AndroidManifest.xml'))
    names,pos=parseStr(b,0)
    active=[];tags={}
    while pos<len(b):
        typ,h,d,pos=parseChunk(b,pos)
        if typ==0x180:attrs=unpack(str(len(d)//4)+'I',d,0)
        if typ==0x102:
            name=names[ui(d,4)]
            active.append(name);tags[name]={}
            s,stride,n=unpack('3H',d,8)
            for j in range(n):
                ns,key,r,size,pad,t,v=unpack('IIIHBBI',d,s+stride*j)
                assert size==8 and (ns==0xffffffff or attrs[key]>0x1010000)
                tags[name][names[key]]=names[v] if t==3 else v
        if typ==0x103:assert active.pop()==names[ui(d,4)]
    assert not active and 'uses-permission' not in tags
    assert tags['manifest']['versionCode']==expected_code and tags['manifest']['versionName']==version
    assert tags['application']['label']=='OpenRhythm'
    assert tags['activity']['name']=='io.github.arfanilyas13.openrhythm.MainActivity'
    assert tags['manifest']['package']=='io.github.arfanilyas13.openrhythm' and tags['activity']['exported']
    assert tags['application']['icon']==0x7f010000 and tags['uses-sdk']=={'minSdkVersion':26,'targetSdkVersion':34}
    assert tags['action']['name']=='android.intent.action.MAIN' and tags['category']['name']=='android.intent.category.LAUNCHER'
    print('AXML',tags)
    print('Certificate SHA-256',cert.fingerprint(hashes.SHA256()).hex())
    return 'L'+tags['activity']['name'].replace('.','/')+';'
entry=manifest()
_,_,table,_=parseChunk(z.read('resources.arsc'));globs,pos=parseStr(table,0)
typ,h,sub,end=parseChunk(table,pos)
assert typ==512 and ui(h,0)==127 and h[4:260].decode('utf-16-le').rstrip('\0')=='io.github.arfanilyas13.openrhythm'
tn,pos=parseStr(sub,0);keys,pos=parseStr(sub,pos)
assert tn==['drawable']
assert keys==(['launcher','note_bg','note_fg'] if True else ['volt'])
typ,h,spec,pos=parseChunk(sub,pos)
assert typ==0x202 and ui(h,0)==1 and ui(h,4)==len(keys)
resolved={}
while pos<len(sub):
    typ,h,b,pos=parseChunk(sub,pos)
    count=ui(h,4)
    assert typ==0x201 and ui(h,0)==1 and count==len(keys)
    assert ui(h,8)==8+len(h)+4*count
    density,=unpack('H',h,26)
    for i in range(count):
        offset=ui(b,i*4)
        if offset==0xffffffff:continue
        size,flags,key,sz,tag,index=unpack('HHIHHI',b,4*count+offset)
        assert (size,flags,key,sz,tag)==(8,0,i,8,0x300)
        assert i not in resolved
        path=globs[index]
        assert density==(65535 if path.endswith('.png') else 0)
        resolved[i]=path
assert set(resolved)==set(range(len(keys)))
assert {p for p in z.namelist() if p.startswith('res/')}==set(resolved.values())
for i,path in resolved.items():
    assert Path(path).stem==keys[i]
    if path.endswith('.png'):
        data_png=z.read(path)
        assert data_png.startswith(b'\x89PNG')
        if True:
            assert unpack_from('>II',data_png,16)==(432,432)
            if expected_code==current_code:
                assert data_png==(Path(__file__).resolve().parents[1]/'app/src/main'/path).read_bytes()
if True:
    typ,_,xml,_=parseChunk(z.read(resolved[0]))
    assert typ==3 and resolved[0]=='res/drawable/launcher.xml'
    names,pos=parseStr(xml,0)
    stack=[];layers=[]
    while pos<len(xml):
        typ,h,b,pos=parseChunk(xml,pos)
        if typ==0x180:
            assert len(b)==4 and ui(b,0)==0x01010199
        if typ==0x102:
            name=names[ui(b,4)]
            at,stride,n=unpack('3H',b,8)
            if not stack:
                assert name=='adaptive-icon' and n==0
            else:
                assert stack==['adaptive-icon'] and (at,stride,n)==(20,20,1)
                ns,k,raw,size,pad,t,value=unpack('IIIHBBI',b,at)
                assert names[ns]=='http://schemas.android.com/apk/res/android'
                assert k==0 and names[k]=='drawable' and (raw,size,pad,t)==(0xffffffff,8,0,1)
                layers.append((name,value))
            stack.append(name)
        elif typ==0x103:assert stack.pop()==names[ui(b,4)]
    assert not stack and layers==[('background',0x7f010001),('foreground',0x7f010002),('monochrome',0x7f010002)]
print('Resource table resolved',resolved)
dex=z.read('classes.dex')
assert dex[:8]==b'dex\n035\0' and adler32(dex[12:])==ui(dex,8) and sha1(dex[32:]).digest()==dex[12:32]
def leb(i):
    n=0;shift=0
    while True:
        u=dex[i];i+=1;n|=(u&127)<<shift;shift+=7
        if u<128:return n,i
def tableAt(off,s):
    from struct import calcsize
    count,addr=unpack('2I',dex,off)
    return [unpack(s,dex,addr+calcsize('<'+s)*j) for j in range(count)]
def string(i):
    n,p=leb(i);assert dex[p+n]==0
    return dex[p:p+n].decode()
strings=[string(a) for a, in tableAt(56,'I')];assert strings==sorted(set(strings))
assert {'VN_SAVE','VN_START','VN_DATA','android.intent.action.OPEN_DOCUMENT','android.intent.action.CREATE_DOCUMENT'}<=set(strings)
types=[strings[i] for i, in tableAt(64,'I')];assert types==sorted(set(types))
proto=[]
for si,ret,params in tableAt(72,'3I'):
    a=unpack(str(ui(dex,params))+'H',dex,params+4) if params else ()
    short=lambda i:types[i][0] if types[i][0]!='[' else 'L'
    assert strings[si]==short(ret)+''.join(map(short,a))
    proto.append((ret,a))
assert proto==sorted(set(proto))
fields=tableAt(80,'HHI');methods=tableAt(88,'HHI')
for item in [fields,methods]:assert item==sorted(item,key=lambda k:(k[0],k[2],k[1]))
classdefs=tableAt(96,'8I')
assert entry in [types[d[0]] for d in classdefs]
assert ui(dex,32)==len(dex) and sum(unpack('II',dex,104))==len(dex)
pos=ui(dex,52);sections=[unpack('HHII',dex,pos+4+i*12) for i in range(ui(dex,pos))]
assert all(a[3]<b[3] for a,b in zip(sections,sections[1:]))
verify=0
for ci,flags,par,interfaces,sfi,anno,pos,statics in classdefs:
    native='game/gl/' in types[ci]
    if interfaces:
        nint=ui(dex,interfaces)
        refs=unpack(str(nint)+'H',dex,interfaces+4)
        assert list(refs)==sorted(set(refs)) and all(v<len(types) for v in refs)
    counts=[]
    for k in range(4):
        n,pos=leb(pos);counts.append(n)
    for k,n in enumerate(counts):
        idx=0
        for j in range(n):
            d,pos=leb(pos);idx+=d;acc,pos=leb(pos)
            if k<2:
                assert fields[idx][0]==ci
                continue
            code,pos=leb(pos)
            assert methods[idx][0]==ci and code%4==0
            regs,ins,outs,tries,debug,units=unpack('4HII',dex,code)
            assert ins==len(proto[methods[idx][1]][1])+1 and regs>=ins
            if not native:assert tries==int(strings[methods[idx][2]]=="writeBackup")
            else:assert tries in (0,1)
            a=unpack(str(units)+'H',dex,code+16)
            ip=0;targets=set();boundaries=set();invoked=[]
            while ip<units:
                boundaries.add(ip)
                op=a[ip]&255;arg=a[ip]>>8
                if op in [10,12,13,14,15,17,0x27]:assert arg<regs;step=1
                elif op==0x0b and expected_code>=23:
                    assert arg+1<regs and (invoked[-1]=='uptimeMillis' or (expected_code>=46 and invoked[-1] in ('getEventTime','currentTimeMillis')))
                    step=1
                elif op==0x84 and expected_code>=23:
                    assert (arg>>4)+1<regs and (arg&15)<regs and a[ip-1]&255==0x0b
                    step=1
                elif op in [0x21,0x87]:
                    assert arg>>4<regs and (arg&15)<regs
                    step=1
                elif op in (2,8):
                    assert arg<regs and a[ip+1]<regs
                    step=2
                elif op==0x14:
                    assert arg<regs
                    step=3
                elif op==0x29 or 0x32<=op<=0x3d:
                    offset=unpack('h',dex,code+18+2*ip)[0]
                    assert offset!=0
                    targets.add(ip+offset)
                    if op>=0x38:assert arg<regs
                    elif op!=0x29:assert (arg&15)<regs and arg>>4<regs
                    step=2
                elif 0x52<=op<=0x66:
                    assert a[ip+1]<len(fields)
                    if op<0x60:assert (arg&15)<regs and arg>>4<regs
                    else:assert arg<regs
                    step=2
                elif 0x74<=op<=0x78:
                    target=methods[a[ip+1]];invoked.append(strings[target[2]])
                    assert len(proto[target[1]][1])+(op!=0x77)==arg<=outs
                    assert a[ip+2]+arg<=regs
                    step=3
                elif (0x44<=op<=0x51 or 0x90<=op<=0x9a or 0xa6<=op<=0xa9 or op in (0x2d,0x2e,0xd8)):
                    assert arg<regs and (a[ip+1]&255)<regs and (op==0xd8 or a[ip+1]>>8<regs)
                    step=2
                elif op==0x1f:
                    assert arg<regs and a[ip+1]<len(types)
                    step=2
                elif op in [0x13,0x1a,0x22,0x23,0x33,0x38,0x39,0x54,0x5b]:
                    step=2
                    if op in [0x33,0x38,0x39]:targets.add(ip+a[ip+1])
                    if op==0x1a:assert a[ip+1]<len(strings)
                    if op in [0x22,0x23]:assert a[ip+1]<len(types)
                    if op in [0x54,0x5b]:assert a[ip+1]<len(fields)
                elif op==0x4d:step=2
                else:
                    assert 0x6e<=op<=0x72
                    target=methods[a[ip+1]]
                    invoked.append(strings[target[2]])
                    assert len(proto[target[1]][1])+(op!=0x71)==arg>>4 and arg>>4<=outs
                    assert all(((a[ip+2]>>(4*q))&15)<regs for q in range(arg>>4))
                    step=3
                ip+=step
            assert targets<=boundaries and ip==units and a[max(boundaries)]&255 in (14,15,17,0x27,0x29)
            if tries:
                at=code+16+units*2+units%2*2
                first,size,h=unpack("IHH",dex,at)
                count,ptr=leb(at+8);assert count==1 and h==ptr-at-8
                length1,ptr=leb(ptr);kind,ptr=leb(ptr);dest,ptr=leb(ptr)
                assert length1==1 and first in boundaries and first+size in boundaries
                assert types[kind] in ("Ljava/lang/Exception;","Ljava/lang/OutOfMemoryError;") and dest in boundaries and a[dest]&255==13
            verify+=1
assert verify==10
print('DEX structure, indices, checksums, word counts and branches for',verify,'functions OK')
assert not any(k.endswith(('.pem','.jks','.p12','.keystore')) for k in z.namelist())
for p in Path('app/src/main/assets').rglob('*'):
    if p.is_file():assert p.read_bytes()==z.read(str(p.relative_to('app/src/main')))
