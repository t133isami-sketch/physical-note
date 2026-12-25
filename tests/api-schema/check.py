# アプリが送った通信を、Googleが公開している定義（discovery）と照らす。シートには触れない
# python3 tests/api-schema/check.py 通信の記録 sheets.json drive.json
import json,re,collections,sys
from urllib.parse import urlparse,parse_qs,unquote
D={'sheets':json.load(open(sys.argv[2])),'drive':json.load(open(sys.argv[3]))};err=collections.Counter();kinds=collections.Counter();n=0
def chk(S,ref,v,p):
    sc=S[ref] if isinstance(ref,str) else ref
    if '$ref' in sc: return chk(S,sc['$ref'],v,p)
    t=sc.get('type')
    if t=='object':
        if not isinstance(v,dict): err[p+' objectでない']+=1;return
        if 'properties' in sc:
            for k,x in v.items():
                if k not in sc['properties']: err[p+'.'+k+' 仕様にない項目']+=1
                else: chk(S,sc['properties'][k],x,p+'.'+k)
        elif 'additionalProperties' in sc:
            for k,x in v.items(): chk(S,sc['additionalProperties'],x,p+'.*')
    elif t=='array':
        if not isinstance(v,list): err[p+' arrayでない']+=1
        else: [chk(S,sc['items'],x,p+'[]') for x in v]
    elif t=='string':
        if not isinstance(v,str): err[p+' stringでない']+=1
        elif 'enum' in sc and v not in sc['enum']: err[p+' enum外 '+v]+=1
    elif t=='integer':
        if not isinstance(v,int) or isinstance(v,bool): err[p+' integerでない '+repr(v)]+=1
        elif sc.get('format')=='int32' and not -2**31<=v<2**31: err[p+' int32範囲外']+=1
    elif t=='number':
        if isinstance(v,bool) or not isinstance(v,(int,float)): err[p+' numberでない']+=1
    elif t=='boolean' and not isinstance(v,bool): err[p+' booleanでない']+=1
def mask(S,ref,m,p):  # fields=a(b,c/d),e.f
    def split(s):
        o=[];d=0;c=''
        for ch in s:
            d+=ch=='(';d-=ch==')'
            if ch==','and d==0:o.append(c);c=''
            else:c+=ch
        return o+[c]
    for it in split(m):
        cur=ref
        mm=re.match(r'^([\w./]+)(?:\((.*)\))?$',it)
        if not mm: err[p+' mask '+it]+=1;continue
        for k in re.split(r'[./]',mm[1]):
            sc=S[cur]
            if k not in sc.get('properties',{}): err[p+' fields '+cur+'.'+k]+=1;cur=None;break
            q=sc['properties'][k];q=q.get('items',q);cur=q.get('$ref')
        if mm[2] and cur: mask(S,cur,mm[2],p)
def methods(r):
    for m in r.get('methods',{}).values(): yield m
    for x in r.get('resources',{}).values(): yield from methods(x)
for l in open(sys.argv[1]):
    o=json.loads(l);u=urlparse(o['u']);path=unquote(u.path);q=parse_qs(u.query);svc='sheets' if 'sheets' in u.hostname else 'drive' if '/drive/' in path else None
    if not svc: kinds[o['m']+' '+u.hostname]+=1;continue
    d=D[svc];base=urlparse(d['baseUrl']).path;hit=None
    for m in methods(d):
        rx='^'+re.sub(r"\\\{(?:\\\+)?(\w+)\\\}",r'[^/]+' if svc=='drive' else r'[^/:]+(?:![^/]*)?',re.escape(base+(m.get('flatPath')or m['path'])))+'$'
        if m['httpMethod']==o['m'] and re.match(rx,path): hit=m;break
    n+=1
    if not hit: err['該当メソッドなし '+o['m']+' '+re.sub(r'FAKE\w+','ID',path)[:90]]+=1;continue
    kinds[hit['id']]+=1
    for k in q:
        if k!='fields' and k not in hit['parameters'] and k not in d['parameters']: err[hit['id']+' 引数 '+k]+=1
        elif k in hit['parameters'] and 'enum' in hit['parameters'][k] and q[k][0] not in hit['parameters'][k]['enum']: err[hit['id']+' enum '+k+'='+q[k][0]]+=1
    if o['b'] is not None and 'request' in hit: chk(d['schemas'],hit['request']['$ref'],o['b'],hit['id'])
    if 'fields' in q: mask(d['schemas'],hit['response']['$ref'],q['fields'][0],hit['id'])
    if hit['id'].endswith('batchUpdate') and o['b'].get('requests'):
        for r in o['b']['requests']:
            kinds['  req '+list(r)[0]]+=1
            if len(r)!=1: err['oneof違反']+=1
            f=list(r.values())[0].get('fields')
            if list(r)[0] in('appendCells','updateCells'): mask(d['schemas'],'CellData',f,'CellData')
            if list(r)[0]=='repeatCell': mask(d['schemas'],'CellData',f,'repeatCell')
print(n,'通信');[print(' ',v,k) for k,v in kinds.most_common()];print('仕様違反',sum(err.values()));[print(' ',v,k) for k,v in err.most_common(20)]
sys.exit(1 if err else 0)
