"""Recolor only the GLB material table, preserving every mesh and 16s animation byte."""
import struct,json,hashlib
from pathlib import Path
p=Path(__file__).resolve().parent.parent/'public/visual/ratehunter-scenario-scan.glb';b=p.read_bytes();n=struct.unpack_from('<I',b,12)[0];doc=json.loads(b[20:20+n]);off=20+n;blen=struct.unpack_from('<I',b,off)[0];buf=b[off+8:off+8+blen];before=hashlib.sha256(buf).hexdigest()
colors={
'RateHunter | anodized midnight':([.018,.015,.038],None),
'RateHunter | warm metal highlight':([.25,.23,.70],[.15,.14,.42]),
'RateHunter | brushed teal bezel':([.10,.09,.28],[.025,.022,.072]),
'Signal cyan':([.23,.31,.92],[.24,.41,1.0]),
'Iris violet':([.42,.19,.90],[.48,.23,1.0]),
'Mint state':([.40,.51,.93],[.44,.62,1.0]),
'Lunar trace':([.70,.70,.90],[.47,.49,.69]),
'RateHunter | teal signal edge':([.29,.26,.81],[.32,.30,.95]),
'RateHunter | smoked glass':([.027,.020,.068],None),
'Tinted glass, web alpha':([.063,.047,.18],None)}
assert set(colors)=={m['name'] for m in doc['materials']}
for m in doc['materials']:
 c,e=colors[m['name']];old=m['pbrMetallicRoughness']['baseColorFactor'];m['pbrMetallicRoughness']['baseColorFactor']=[*c,old[3]]
 if e is not None:m['emissiveFactor']=e
d=json.dumps(doc,separators=(',',':')).encode();d+=b' '*((-len(d))%4);out=struct.pack('<4sII',b'glTF',2,12+8+len(d)+8+len(buf))+struct.pack('<I4s',len(d),b'JSON')+d+struct.pack('<I4s',len(buf),b'BIN\0')+buf;p.write_bytes(out)
assert hashlib.sha256(out[-len(buf):]).hexdigest()==before
print('Original animation and mesh binary SHA unchanged',before,'new GLB',hashlib.sha256(out).hexdigest())
