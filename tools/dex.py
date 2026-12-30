"""Assemble the two Android framework classes for OpenRhythm as a DEX 035 file."""
from struct import pack,pack_into
from hashlib import sha1
from zlib import adler32
from collections import defaultdict
def u32(*x):return pack('<%dI'%len(x),*x)
def u16(*x):return pack('<%dH'%len(x),*x)
def ule(x):
    return bytes([x]) if x<128 else bytes([128+(x&127)])+ule(x>>7)
def pad(b):b.extend(b'\0'*(-len(b)%4))
def desc(x):
    return x if len(x)==1 or x[0]=='[' else 'L'+x+';'
def short(t):return t if len(t)==1 else 'L'
strings=set()
types=set()
protos=set()
fields=set()
methods=set()
classes={}
bodies={}
def typ(t):
    types.add(t)
    strings.add(t)
    return t
def proto(res,*args):
    p=(typ(res),tuple(map(typ,args)))
    strings.add(short(res)+''.join(map(short,args)))
    protos.add(p)
    return p
def field(t,n,d,flags=0):
    f=typ(t),n,typ(d)
    fields.add(f);strings.add(n)
    classes[t]['fields'][f]=flags
    return f
def method(t,n,r,*args):
    m=typ(t),n,proto(r,*args)
    strings.add(n);methods.add(m)
    return m

class Body:
    def __init__(self,t,n,r,args=(),acc=1,locals=5):
        m=method(t,n,r,*args)
        self.m=m
        self.ins=len(args)+1
        self.regs=locals+self.ins
        self.outs=0
        self.r=[]
        self.fix=[]
        self.labels={}
        self.catch=None
        bodies[m]=self
        classes[t]['direct' if n=='<init>' else 'virtual'][m]=acc|(65536 if n=='<init>' else 0)
    def add(self,*words):self.r.extend(words)
    def idx(self,op,k,x):
        self.fix.append((len(self.r)+1,k,x))
        self.add(op,0)
    def c(self,i,v):self.add(0x13|(i<<8),v&65535)
    def s(self,i,v):
        strings.add(v)
        self.idx(0x1a|(i<<8),'s',v)
    def new(self,i,t):self.idx(0x22|(i<<8),'t',typ(t))
    def get(self,i,o,f):self.idx(0x54|(i<<8)|(o<<12),'f',f)
    def put(self,i,o,f):self.idx(0x5b|(i<<8)|(o<<12),'f',f)
    def call(self,how,t,name,result,args,registers,dst=None):
        n=len(registers);assert n==len(args)+(0 if how=='static' else 1)
        assert all(i<min(16,self.regs) for i in registers) and n<=5
        self.outs=max(n,self.outs)
        op={'virtual':110,'super':111,'direct':112,'static':113,'interface':114}[how]
        m=method(t,name,result,*args)
        bits=sum(reg<<(4*i) for i,reg in enumerate(registers))
        self.idx(op|(n<<12)|(((bits>>16)&15)<<8),'m',m)
        self.add(bits&65535)
        if dst!=None:
            assert result!='V' and dst<self.regs
            self.add((0xc if len(result)>1 else 0xa)|(dst<<8))
    def v(self,*a):self.call('virtual',*a)
    def init(self,t,args,regs):self.call('direct',t,'<init>',V,args,regs)
    def label(self,s):self.labels[s]=len(self.r)
    def branch(self,i,s,kind='z',j=0):
        op={'z':0x38,'nz':0x39,'ne':0x33}[kind]
        self.idx(op|(i<<8)|(j<<12),'b',s)
    def ret(self,i=None):self.add(14 if i==None else 15|(i<<8))
    def finish(self,ix):
        for pos,k,v in self.fix:
            if k=='b':
                diff=self.labels[v]-(pos-1);assert diff and -32768<=diff<32768 and pos-1+diff<len(self.r)
                self.r[pos]=diff&65535
            else:self.r[pos]=ix[k][v]
        data=u16(self.regs,self.ins,self.outs,int(bool(self.catch)))+u32(0,len(self.r))+u16(*self.r)
        if self.catch:
            start,stop,handler,kind=self.catch
            if len(self.r)%2:data+=u16(0)
            data+=u32(self.labels[start])+u16(self.labels[stop]-self.labels[start],1)
            data+=ule(1)+ule(1)+ule(ix['t'][kind])+ule(self.labels[handler])
        return data

def cls(t,p):
    classes[typ(t)]=dict(parent=typ(p),fields={},direct={},virtual={})
def dex():
    si=sorted(strings)
    ti=sorted(types)
    pi=sorted(protos)
    fi=sorted(fields)
    mi=sorted(methods)
    ci=sorted(classes)
    index=lambda l:{x:i for i,x in enumerate(l)}
    ix={k:index(x) for k,x in zip('stpfm',[si,ti,pi,fi,mi])}
    s,t,p,f,m=[ix[k] for k in 'stpfm']
    rows=[(1,si,4),(2,ti,4),(3,pi,12),(4,fi,8),(5,mi,8),(6,ci,32)]
    b=bytearray(112);mp=[(0,1,0)];sections=[]
    for tag,l,size in rows:
        sections.extend([len(l),len(b)])
        mp.append((tag,len(l),len(b)))
        b.extend(bytes(len(l)*size))
    data_start=len(b)
    params=sorted({a for r,a in pi if a} | {v["interfaces"] for v in classes.values() if v.get("interfaces")})
    mp.append((0x1001,len(params),len(b)))
    lists={():0}
    for a in params:
        lists[a]=len(b)
        b+=u32(len(a))+u16(*map(t.get,a));pad(b)
    mp.append((0x2001,len(bodies),len(b)))
    codes={}
    for member,body in sorted(bodies.items()):
        pad(b);codes[member]=len(b)
        b+=body.finish(ix)
    mp.append((0x2000,len(ci),len(b)))
    class_data={}
    for cl in ci:
        class_data[cl]=len(b)
        d=classes[cl]
        b+=ule(0)+ule(len(d['fields']))+ule(len(d['direct']))+ule(len(d['virtual']))
        for kind in ['fields','direct','virtual']:
            prev=0
            for item,acc in sorted(d[kind].items()):
                idx=(f if kind=='fields' else m)[item]
                b+=ule(idx-prev)+ule(acc)
                if kind!='fields':b+=ule(codes[item])
                prev=idx
    mp.append((0x2002,len(si),len(b)))
    table=bytearray()
    for string in si:
        table+=u32(len(b));b+=ule(len(string))+string.encode('ascii')+b'\0'
    for a in ti:table+=u32(s[a])
    for r,a in pi:table+=u32(s[short(r)+''.join(map(short,a))],t[r],lists[a])
    for cl,n,d in fi:table+=u16(t[cl],t[d])+u32(s[n])
    for cl,n,pr in mi:table+=u16(t[cl],p[pr])+u32(s[n])
    for cl in ci:table+=u32(t[cl],classes[cl].get('flags',17),t[classes[cl]['parent']],lists[classes[cl].get('interfaces',())],0xffffffff,0,class_data[cl],0)
    assert len(table)==data_start-112
    b[112:data_start]=table
    pad(b);off=len(b);mp.append((0x1000,1,off))
    b+=u32(len(mp))+b''.join(u32(*entry) for entry in mp)
    b[:8]=b'dex\n035\0'
    b[32:112]=u32(len(b),112,0x12345678,0,0,off,*sections,len(b)-data_start,data_start)
    b[12:32]=sha1(b[32:]).digest()
    b[8:12]=u32(adler32(b[12:]))
    return bytes(b)

V,I,Z='VIZ'
M,P,A,U,B,C,W,S,H,F,CB,VIEW,KEY,INTENT,URI,STRING,BUILDER,OBJ=map(desc,[
'io/github/arfanilyas13/openrhythm/MainActivity','io/github/arfanilyas13/openrhythm/MusicPicker','android/app/Activity',
'android/view/Window','android/os/Bundle','android/content/Context','android/webkit/WebView',
'android/webkit/WebSettings','android/webkit/WebChromeClient','android/webkit/WebChromeClient$FileChooserParams',
'android/webkit/ValueCallback','android/view/View','android/view/KeyEvent','android/content/Intent',
'android/net/Uri','java/lang/String','java/lang/StringBuilder','java/lang/Object'])
cls(M,A);cls(P,H)
web=field(M,'web',W)
file=field(M,'file',CB)
export=field(M,'exportData',STRING)
owner=field(P,'owner',M,16)

filename=field(M,'titleForSave',STRING)
c=Body(M,'<init>',V,locals=0)
c.init(A,[],[0]);c.ret()
c=Body(M,'onCreate',V,[B],4)
c.call('super',A,'onCreate',V,[B],[5,6])
c.c(0,1);c.v(A,'requestWindowFeature',Z,[I],[5,0])
c.new(1,W);c.init(W,[C],[1,5]);c.put(1,5,web)
c.v(W,'getSettings',S,[],[1],2)
for name in ['setJavaScriptEnabled','setDomStorageEnabled']:c.v(S,name,V,[Z],[2,0])
c.c(0,0)
for name in ['setMediaPlaybackRequiresUserGesture','setAllowFileAccess']:c.v(S,name,V,[Z],[2,0])
c.new(3,P);c.init(P,[M],[3,5]);c.v(W,'setWebChromeClient',V,[H],[1,3])

c.v(A,'setContentView',V,[VIEW],[5,1])
c.v(VIEW,'requestFocus',Z,[],[1])
c.s(4,'file:///android_asset/index.html?android');c.v(W,'loadUrl',V,[STRING],[1,4]);c.ret()
c=Body(M,'onPause',V,[],4)
c.get(0,5,web);c.branch(0,'base');c.s(1,'window.rvPause&&rvPause()');c.c(2,0)
c.v(W,'evaluateJavascript',V,[STRING,CB],[0,1,2])
c.label('base');c.call('super',A,'onPause',V,[],[5]);c.ret()
c=Body(M,'onBackPressed',V)
c.get(0,5,web);c.branch(0,'base');c.s(1,'OpenRhythm / Home');c.v(W,'getTitle',STRING,[],[0],2);c.branch(2,'base')
c.v(STRING,'startsWith',Z,[STRING],[2,1],2);c.branch(2,'base','nz')
c.s(1,'window.rvBack&&rvBack()');c.c(2,0);c.v(W,'evaluateJavascript',V,[STRING,CB],[0,1,2]);c.ret()
c.label('base');c.call('super',A,'onBackPressed',V,[],[5]);c.ret()

c=Body(M,'onActivityResult',V,[I,I,INTENT],4)
c.call('super',A,'onActivityResult',V,[I,I,INTENT],[5,6,7,8])
c.c(0,43);c.branch(6,'import','ne',0)
c.c(0,-1);c.branch(7,'cancel','ne',0);c.branch(8,'clear');c.get(0,5,export);c.branch(0,'clear')
c.v(M,'writeBackup',V,[INTENT],[5,8])
c.label('clear');c.c(0,0);c.put(0,5,export);c.ret()

c.label('cancel');c.c(0,0);c.put(0,5,export);c.get(2,5,web);c.s(1,'rvExported(null)');c.v(W,'evaluateJavascript',V,[STRING,CB],[2,1,0]);c.ret()
c.label('import');c.c(0,42);c.branch(6,'done','ne',0);c.get(0,5,file);c.branch(0,'done')
c.c(1,0);c.c(2,-1);c.branch(7,'reply','ne',2);c.branch(8,'reply')
c.v(INTENT,'getData',URI,[],[8],2);c.branch(2,'reply')
c.s(3,'content');c.v(URI,'getScheme',STRING,[],[2],4)
c.v(STRING,'equals',Z,[OBJ],[3,4],4);c.branch(4,'reply')
c.c(3,1);c.idx(0x23|(1<<8)|(3<<12),'t',typ('['+URI))
c.c(3,0);c.add(0x4d|(2<<8),1|(3<<8))
c.label('reply');c.c(3,0);c.put(3,5,file)
c.call('interface',CB,'onReceiveValue',V,[OBJ],[0,1])
c.label('done');c.ret()

c=Body(P,'<init>',V,[M],locals=0);c.init(H,[],[0]);c.put(1,0,owner);c.ret()
c=Body(P,'onShowFileChooser',Z,[W,CB,F])
c.get(0,5,owner);c.get(1,0,file);c.branch(1,'next');c.c(2,0)
c.call('interface',CB,'onReceiveValue',V,[OBJ],[1,2])
c.label('next');c.put(7,0,file)
c.new(1,INTENT);c.s(2,'android.intent.action.OPEN_DOCUMENT');c.init(INTENT,[STRING],[1,2])
c.s(2,'android.intent.category.OPENABLE');c.v(INTENT,'addCategory',INTENT,[STRING],[1,2])
c.s(2,'*/*');c.v(INTENT,'setType',INTENT,[STRING],[1,2])
c.c(2,42);c.v(A,'startActivityForResult',V,[INTENT,I],[0,1,2]);c.c(0,1);c.ret(0)

PROMPT=desc('android/webkit/JsPromptResult')
c=Body(P,'onJsPrompt',Z,[W,STRING,STRING,STRING,PROMPT])
c.s(0,'file:///android_asset/index.html?android');c.v(STRING,'equals',Z,[OBJ],[0,7],1);c.branch(1,'base')
c.get(0,5,owner)
def test(msg,next_label):
 c.s(1,msg);c.v(STRING,'equals',Z,[OBJ],[1,8],2);c.branch(2,next_label)
def ack():
 c.s(1,'OK');c.v(PROMPT,'confirm',V,[STRING],[10,1]);c.c(0,1);c.ret(0)
test('VN_START','chunk')
c.put(9,0,filename);c.s(2,'');c.put(2,0,export);ack()
c.label('chunk');c.get(3,0,export);c.branch(3,'base')
test('VN_DATA','save')
c.v(STRING,'concat',STRING,[STRING],[3,9],3);c.put(3,0,export);ack()
c.label('save');test('VN_SAVE','base')
c.new(1,INTENT);c.s(2,'android.intent.action.CREATE_DOCUMENT');c.init(INTENT,[STRING],[1,2])
c.s(2,'android.intent.category.OPENABLE');c.v(INTENT,'addCategory',INTENT,[STRING],[1,2])
c.s(2,'application/json');c.v(INTENT,'setType',INTENT,[STRING],[1,2])
c.s(2,'android.intent.extra.TITLE');c.get(3,0,filename);c.v(INTENT,'putExtra',INTENT,[STRING,STRING],[1,2,3])
c.s(2,'OK');c.v(PROMPT,'confirm',V,[STRING],[10,2])
c.c(2,43);c.v(A,'startActivityForResult',V,[INTENT,I],[0,1,2]);c.c(1,1);c.ret(1)
c.label('base');c.c(1,0);c.ret(1)
CR=desc('android/content/ContentResolver');OUT=desc('java/io/OutputStream')
c=Body(M,'writeBackup',V,[INTENT])
c.catch=('try','done','error',typ(desc('java/lang/Exception')))
c.label('try');c.v(INTENT,'getData',URI,[],[6],0);c.branch(0,'done')
c.s(1,'content');c.v(URI,'getScheme',STRING,[],[0],2);c.v(STRING,'equals',Z,[OBJ],[1,2],3);c.branch(3,'done')
c.v(C,'getContentResolver',CR,[],[5],1);c.v(CR,'openOutputStream',OUT,[URI],[1,0],2)
c.get(3,5,export);c.s(1,'UTF-8');c.v(STRING,'getBytes','[B',[STRING],[3,1],3)
c.v(OUT,'write',V,['[B'],[2,3]);c.v(OUT,'close',V,[],[2])
c.get(2,5,web);c.s(1,'rvExported(true)');c.c(0,0);c.v(W,'evaluateJavascript',V,[STRING,CB],[2,1,0])
c.label('done');c.ret()
c.label('error');c.add(0x0d);c.get(2,5,web);c.s(1,'rvExported(false)');c.c(0,0);c.v(W,'evaluateJavascript',V,[STRING,CB],[2,1,0]);c.ret()
c=Body(M,'onDestroy',V,[],4)

c.get(0,5,web);c.branch(0,'clean');c.v(W,'destroy',V,[],[0])
c.label('clean');c.call('super',A,'onDestroy',V,[],[5]);c.ret()
