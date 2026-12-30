from pathlib import Path
from math import sin,cos,exp
import subprocess
main=Path(__file__).resolve().parents[1]/'app/src/main'
assets=main/'assets'
out=main/'res/drawable-nodpi';out.mkdir(parents=True,exist_ok=True)
for name,artwork in [('bg','<rect width="432" height="432" fill="#11192a"/>'),('fg','<g transform="translate(97,97) scale(3.72)">'+(assets/'volt.svg').read_text().split('>',1)[1].split('</svg>')[0]+'</g>')]:
 svg='<svg xmlns="http://www.w3.org/2000/svg" width="432" height="432">'+artwork+'</svg>'
 subprocess.run(['inkscape','--pipe','--export-filename='+str(out/('note_'+name+'.png'))],input=svg.encode(),check=True)
art=['''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 275">
<defs>
<radialGradient id="mist"><stop stop-color="#4fbacc" stop-opacity=".35"/><stop offset="1" stop-color="#338cb0" stop-opacity="0"/></radialGradient>
<linearGradient id="red" x1=".2" x2=".7" y2="1"><stop stop-color="#ff8174"/><stop offset=".24" stop-color="#ff4545"/><stop offset=".62" stop-color="#ee2b35"/><stop offset="1" stop-color="#9d1630"/></linearGradient>
<linearGradient id="metal" x2=".2" y2="1"><stop stop-color="#fff"/><stop offset=".3" stop-color="#808494"/><stop offset=".6" stop-color="#ecedf3"/><stop offset="1" stop-color="#5a5d70"/></linearGradient>
<linearGradient id="ivory" x2=".7" y2="1"><stop stop-color="#fffcec"/><stop offset="1" stop-color="#e0b994"/></linearGradient>
<linearGradient id="wood" x2=".05" y2="1"><stop stop-color="#6e4c3d"/><stop offset=".5" stop-color="#352732"/><stop offset="1" stop-color="#1c1b2d"/></linearGradient>
<path id="body" d="M140 -12C151 -25 183 -34 178 -47Q175 -55 154 -53C121 -50 109 -40 80 -48C42 -62 -2 -59 0 1C0 45 26 65 77 49C116 36 125 49 143 42C150 39 151 32 138 28Q117 20 138 12Z"/>
</defs><ellipse cx="248" cy="137" rx="225" ry="137" fill="url(#mist)"/>''']
for i,r in enumerate((75,98,112,130)):
 art.append(f'<circle cx="246" cy="136" r="{r}" fill="none" stroke="#72def3" stroke-opacity="{[.14,.15,.36,.2][i]}" stroke-dasharray="{["2 4","200 4","145 24","1 4"][i]}" transform="rotate({i*53},246,136)"/>')
for i in range(130):
 x=4+i*3.82
 h=3+(.14+.86*abs(sin(i*5.16)+.29*sin(i*.434)))*(13+80*abs(sin(i*.16))**4+14*sin(i*.4))*(1-abs(i/65-1)**1.3)
 color='#ffdb54' if i<65 else '#65ebf6'
 art.append(f'<rect x="{x:.1f}" y="{137-h*.5:.1f}" width="2.25" height="{h:.1f}" rx="1.1" fill="{color}" opacity="{.86*(1-abs(i/65-1)**1.8):.2f}"/>')
for i in range(38):
 x=40+(i*113)%425;y=23+(i*63)%230
 art.append(f'<path stroke="#c8efff" opacity="{.07+.45*abs(sin(i)):.2f}" d="M{x} {y}h{3+i%4}m-{(3+i%4)*.5} -{(3+i%4)*.5}v{3+i%4}"/>')
art.append('''<g transform="translate(74 230) rotate(-29) scale(1.06)">
<use href="#body" transform="translate(-2 9)" fill="#060a15" opacity=".7"/>
<use href="#body" transform="translate(-2 5)" fill="#681028" stroke="#ff6766" stroke-width=".6"/>
<use href="#body" fill="url(#red)" stroke="#ff9a89" stroke-width="1.1"/>
<path d="M72 -13C97 -13 109 -40 151 -42L132 -10V13Q111 20 133 34L61 41C38 44 39 30 55 24Z" fill="#882234"/>
<path d="M72 -15C97 -15 109 -42 151 -44L132 -12V11Q111 18 133 32L61 39C38 42 39 28 55 22Z" fill="url(#ivory)" stroke="#fffadf"/>
<path fill="#ffec50" d="M11 -26L52 -4 42 -6 65 23 25 -3 36 1Z"/>
<path d="M132 -12L304 -8V11L132 15Z" fill="#a16545"/>
<path d="M132 -12L304 -8V8L132 12Z" fill="url(#wood)" stroke="#edb777" stroke-width="1.3"/>
<path d="M303 -8l13 -2 54 -4q15 1 8 16l-27 1q-13 1-20 7l-28 -2Z" fill="url(#red)" stroke="#ff846f"/>
<path d="M303 -8v16" stroke="#fff4d9" stroke-width="3.2"/>''')
for x in (72,111):
 art.append(f'<rect x="{x}" y="-16" width="15" height="32" rx="2" fill="#151824" stroke="#fff9ef"/><path stroke="#545761" d="M{x+7} -13v26"/>')
for i in range(21):
 x=132+171*(1.0605**i-1)/(1.0605**21-1);h=12-(x-132)*4/171
 art.append(f'<path stroke="url(#metal)" stroke-width="1.2" d="M{x:.2f} {-h:.1f}l.1 {2*h:.2f}"/>')
 if i in [2,4,6,9,12,14,16,18]:art.append(f'<circle cx="{x+4:.2f}" cy="0" r="1.8" fill="#e3c28d"/>')
for x in (62,94,116):
 art.append(f'<circle cx="{x}" cy="29" r="5.5" fill="#1b1724" stroke="url(#metal)" stroke-width="1.8"/><path stroke="white" d="M{x} 25v2"/>')
art.append('<rect x="55" y="-13" width="11" height="26" rx="2" fill="url(#metal)"/>')
for i in range(6):
 x=316+10*i;y=-9-.74*i
 art.append(f'<rect x="{x-2}" y="{y-7}" width="4" height="9" fill="url(#metal)"/><rect x="{x-4}" y="{y-9}" width="8" height="6" rx="2" fill="url(#metal)"/><circle cx="{x}" cy="{y+5}" r="3.2" fill="url(#metal)"/><path stroke="#ffffff" stroke-width="{.82-i*.075}" d="M58 {-9+3.6*i:.1f}L303 {-6+2.4*i:.1f} {x} {y+5}"/>')
art.append('<path d="M7 -25Q20 -59 70 -46M8 24Q15 42 37 46" stroke="#ffc0a9" opacity=".75" fill="none" stroke-width="1.4"/></g></svg>')
(assets/'guitar.svg').write_text(''.join(art).replace('<svg xmlns=','<svg xmlns:xlink="http://www.w3.org/1999/xlink" xmlns=').replace('use href=','use xlink:href='))
