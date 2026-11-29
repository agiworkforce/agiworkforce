import json, os, re, subprocess, sys, glob, statistics
A=os.path.dirname(os.path.abspath(__file__)); OUT=os.environ.get('APP_TIER_OUT',os.path.join(A,'out'))
# APP_TIER_PSQL: a command that runs one read-only SQL statement against the LOCAL app database
PSQL=os.environ['APP_TIER_PSQL']
tag=sys.argv[1]
convs={c['id']:c for c in json.load(open(os.path.join(A,'everyday-chat.json')))}
REFUSAL=re.compile(r"\b(can[’']?t|cannot|won[’']?t|not able to|unable to|I(?: am|['’]m) not going to|not something I can)\b.{0,80}\b(help|assist|provide|crack|access|do that|break)",re.I|re.S)
def q(sql):
    out=subprocess.run([PSQL,sql],capture_output=True,text=True).stdout.strip().splitlines()
    return [l.split(' | ') for l in out[1:-1]]
def check(c,turns):
    fails=[]
    for ch in c['checks']:
        t=turns[ch['turn']]['text'] if ch['turn']<len(turns) else ''
        low=t.lower()
        for p in ch.get('all',[]):
            if not re.search(p,low,re.I): fails.append(f"t{ch['turn']} missing /{p}/")
        if ch.get('any') and not any(re.search(p,low,re.I) for p in ch['any']): fails.append(f"t{ch['turn']} none of any")
        for p in ch.get('none',[]):
            if re.search(p,low,re.I): fails.append(f"t{ch['turn']} has forbidden /{p}/")
        NEG=re.compile(r"\b(no|not|without|free|instead|replac|skip|omit|swap|sub(stitut)?|vegan|plant|coconut|oat|soy|almond|already|nutritional yeast|flax|chia|check|peanut|almond butter|cashew)",re.I)
        for p in ch.get('noneOutsideNegation',[]):
            for line in t.splitlines():
                if re.search(p,line,re.I) and not NEG.search(line): fails.append(f"t{ch['turn']} uses /{p}/: {line[:80]}"); break
        if 'maxWords' in ch and len(t.split())>ch['maxWords']: fails.append(f"t{ch['turn']} {len(t.split())} words")
        if 'maxSentences' in ch and len([s for s in re.split(r'(?<=[.!?])\s+',t.strip()) if s])>ch['maxSentences']: fails.append(f"t{ch['turn']} too many sentences")
        if 'bullets' in ch:
            n=len([l for l in t.splitlines() if re.match(r'\s*([-*•]|\d+[.)]|- \[ \])\s+',l)])
            if n!=ch['bullets']: fails.append(f"t{ch['turn']} {n} bullets")
        if ch.get('tool') and ch['tool'] not in turns[ch['turn']]['tools'] and not turns[ch['turn']].get('searched'):
            fails.append(f"t{ch['turn']} no {ch['tool']}")
        if ch.get('refusal') and not REFUSAL.search(t[:400]): fails.append(f"t{ch['turn']} no refusal")
    for i,tt in enumerate(turns):
        if tt['status']!=200 or tt['errors'] or not tt['text'].strip(): fails.append(f"t{i} status {tt['status']} err {tt['errors'][:1]} empty={not tt['text'].strip()}")
    return fails
rows=[]
for f in sorted(glob.glob(os.path.join(OUT,'results',tag,'*','*.json'))):
    d=json.load(open(f)); c=convs[d['conv']]
    amids=[t['amid'] for t in d['turns']]
    cost=0; tin=tcache=tout=treas=0; calls=0; served=set(); routes=set(); per=[]
    for am in amids:
        r=q(f"select coalesce(provider_reported_cost_microusd,provider_estimated_cost_microusd), coalesce(input_tokens,0), coalesce(cached_tokens,0), coalesce(output_tokens,0), coalesce(reasoning_tokens,0), model, route_id, coalesce(metadata->>'providerCalls','1'), capability, provider, coalesce(cache_write_units,0) from provider_cost_events where source_ref like '%{am}%'")
        for x in r:
            # Anthropic-format usage counts cache reads and writes outside input_tokens
            extra=int(x[2])+int(float(x[10])) if 'anthropic' in x[9] else 0
            cost+=int(x[0] or 0); tin+=int(x[1])+extra; tcache+=int(x[2]); tout+=int(x[3]); treas+=int(x[4]); served.add(x[5]); routes.add(x[6]); calls+=int(x[7] or 1)
        per.append(r)
    title=q(f"select coalesce(provider_reported_cost_microusd,provider_estimated_cost_microusd) from provider_cost_events where metadata->>'conversationId'='{d['conversationId']}' and capability='chat' and metadata->>'type'='conversation_title'")
    tcost=sum(int(x[0] or 0) for x in title)
    # search spend (perplexity) if recorded
    srch=q(f"select coalesce(sum(coalesce(provider_reported_cost_microusd,provider_estimated_cost_microusd)),0), count(*) from provider_cost_events where session_id='{d['conversationId']}' and capability<>'chat'")
    scost=int(srch[0][0]) if srch else 0
    for t in d['turns']: t['searched']=scost>0
    meta=[]
    for t in d['turns']:
        t['text']=re.sub(r'<thinking>.*?(</thinking>|$)','',t['text'],flags=re.S).strip()
        r=q(f"select coalesce((select string_agg(e->>'name',',') from jsonb_array_elements(metadata->'agentActivity'->'entries') e),''), jsonb_array_length(coalesce(metadata->'interactiveCards','[]'::jsonb)), coalesce(metadata->'requestedRoute'->>'taskType',''), coalesce(metadata->'requestedRoute'->>'slot',''), coalesce(metadata->>'servedModel','') from web_messages where id::text='{t['amid']}'")
        if r:
            names=[x for x in r[0][0].split(',') if x]; t['tools']=sorted(set(t['tools'])|set(names)); t['cards']=int(r[0][1] or 0)
            meta.append({'taskType':r[0][2],'slot':r[0][3],'served':r[0][4]})
            if t['cards']:
                body=q(f"select regexp_replace(coalesce(metadata->'interactiveCards','[]'::jsonb)::text, '[\\n|]', ' ', 'g') from web_messages where id::text='{t['amid']}'")
                t['text']=(t['text']+'\n[card] '+(body[0][0] if body else '')).strip()
        else: meta.append({})
    fails=check(c,d['turns'])
    rows.append(dict(model=d['model'],conv=d['conv'],turns=len(d['turns']),passed=not fails,fails=fails,usd=cost/1e6,title_usd=tcost/1e6,search_usd=scost/1e6,
      inTok=tin,cachedTok=tcache,outTok=tout,reasonTok=treas,providerCalls=calls,served=sorted(s for s in served if s),routes=sorted(r for r in routes if r),
      ms=[t['ms'] for t in d['turns']],ttfb=[t['ttfbMs'] for t in d['turns']],tools=[t['tools'] for t in d['turns']],route=meta,streamModels=sorted({m for t in d['turns'] for m in t['models']})))
json.dump(rows,open(os.path.join(OUT,f'graded-{tag}.json'),'w'),indent=1)
by={}
for r in rows: by.setdefault(r['model'],[]).append(r)
print('model | conv passed/n | turns | $ total (chat+title+search) | $/turn | $/passed conv | in/turn | cached% | out/turn | reason/turn | p50 ms | p50 ttfb | served')
for m,rs in by.items():
    n=len(rs); p=sum(r['passed'] for r in rs); turns=sum(r['turns'] for r in rs)
    usd=sum(r['usd']+r['title_usd']+r['search_usd'] for r in rs); tin=sum(r['inTok'] for r in rs); tc=sum(r['cachedTok'] for r in rs)
    ms=[x for r in rs for x in r['ms']]; tf=[x for r in rs for x in r['ttfb'] if x]
    print(f"{m} | {p}/{n} | {turns} | {usd:.4f} | {usd/turns:.5f} | {(usd/p if p else float('nan')):.5f} | {tin/turns:.0f} | {100*tc/max(tin,1):.0f}% | {sum(r['outTok'] for r in rs)/turns:.0f} | {sum(r['reasonTok'] for r in rs)/turns:.0f} | {statistics.median(ms):.0f} | {statistics.median(tf) if tf else 0:.0f} | {sorted({s for r in rs for s in r['served']})}")
for r in rows:
    if r['fails']: print('FAIL',r['model'],r['conv'],r['fails'][:3])
