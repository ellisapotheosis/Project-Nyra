"""Shared UTF-8 canonical request-size and shape contract for the narrow Horde lane."""
import json
from pathlib import Path
# Never let a missing, malformed or changed mounted contract widen this pilot.
_EXPECTED={'model':'aihorde/koboldcpp/Llama-3.2-3B-Instruct','alias':'nyra-free-horde','max_request_bytes':4096,'max_transport_bytes':16384,'max_lease_bytes':8192,'max_output_tokens':256}
try:
    _C=json.loads(Path(__file__).with_name('horde_request_contract.json').read_text(encoding='utf-8'))
    if type(_C) is not dict or set(_C)!=set(_EXPECTED) or any(type(_C[k]) is not type(v) or _C[k]!=v for k,v in _EXPECTED.items()):
        raise ValueError('contract differs')
except (OSError,ValueError):raise RuntimeError('invalid pinned Horde contract') from None
MODEL=_C['model'];ALIAS=_C['alias'];MAX_REQUEST_BYTES=_C['max_request_bytes'];MAX_TRANSPORT_BYTES=_C['max_transport_bytes'];MAX_LEASE_BYTES=_C['max_lease_bytes'];MAX_OUTPUT_TOKENS=_C['max_output_tokens']
class Denied(Exception):pass
def wire_bytes(body):
    try:return json.dumps(body,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode('utf-8')
    except (UnicodeError,ValueError,TypeError):raise Denied('invalid UTF-8 request') from None
def request_body(x,model=MODEL):
    if type(x) is not dict or set(x)!={'model','messages','max_tokens','stream'} or x.get('model')!=model or x.get('stream') is not False:raise Denied('request keys')
    m=x.get('messages');n=x.get('max_tokens')
    if type(n) is not int or not 1<=n<=MAX_OUTPUT_TOKENS or not isinstance(m,list) or len(m)!=1 or type(m[0]) is not dict or set(m[0])!={'role','content'} or m[0].get('role')!='user' or type(m[0].get('content')) is not str or not m[0]['content']:raise Denied('request body')
    body={'model':MODEL,'messages':[{'role':'user','content':m[0]['content']}],'max_tokens':n,'stream':False}
    if len(wire_bytes(body))>MAX_REQUEST_BYTES:raise Denied('serialized request size')
    return body
