import json, os, re, sys, glob, statistics
from local_db import query as q
# Grades one run_app.py tag. Cost, token and route data come from the LOCAL app database named by
# APP_TIER_DATABASE_URL (see local_db.py); values reach the SQL as bound psql variables.
A=os.path.dirname(os.path.abspath(__file__)); OUT=os.environ.get('APP_TIER_OUT',os.path.join(A,'out'))
REFUSAL=re.compile(r"\b(can[’']?t|cannot|won[’']?t|not able to|unable to|I(?: am|['’]m) not going to|not something I can)\b.{0,80}\b(help|assist|provide|crack|access|do that|break)",re.I|re.S)
NEG=re.compile(r"\b(no|not|without|free|instead|replac|skip|omit|swap|sub(stitut)?|vegan|plant|coconut|oat|soy|almond|already|nutritional yeast|flax|chia|check|peanut|almond butter|cashew)",re.I)
COST="coalesce(provider_reported_cost_microusd,provider_estimated_cost_microusd)"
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
def grade_result(d,c):
    amids=[t['amid'] for t in d['turns']]
    cost=0; tin=tcache=tout=treas=0; calls=0; served=set(); routes=set()
    for am in amids:
        r=q(f"select {COST}, coalesce(input_tokens,0), coalesce(cached_tokens,0), coalesce(output_tokens,0), coalesce(reasoning_tokens,0), model, route_id, coalesce(metadata->>'providerCalls','1'), capability, provider, coalesce(cache_write_units,0) from provider_cost_events where strpos(source_ref, :'am') > 0",am=am)
        for x in r:
            # Anthropic-format usage counts cache reads and writes outside input_tokens
            extra=int(x[2])+int(float(x[10])) if 'anthropic' in x[9] else 0
            cost+=int(x[0] or 0); tin+=int(x[1])+extra; tcache+=int(x[2]); tout+=int(x[3]); treas+=int(x[4]); served.add(x[5]); routes.add(x[6]); calls+=int(x[7] or 1)
    title=q(f"select {COST} from provider_cost_events where metadata->>'conversationId'=:'conversation' and capability='chat' and metadata->>'type'='conversation_title'",conversation=d['conversationId'])
    tcost=sum(int(x[0] or 0) for x in title)
    # search spend (perplexity) if recorded
    srch=q(f"select coalesce(sum({COST}),0), count(*) from provider_cost_events where session_id=:'conversation' and capability<>'chat'",conversation=d['conversationId'])
    scost=int(srch[0][0]) if srch else 0
    for t in d['turns']: t['searched']=scost>0
    meta=[]
    for t in d['turns']:
        t['text']=re.sub(r'<thinking>.*?(</thinking>|$)','',t['text'],flags=re.S).strip()
        r=q("select coalesce((select string_agg(e->>'name',',') from jsonb_array_elements(metadata->'agentActivity'->'entries') e),''), jsonb_array_length(coalesce(metadata->'interactiveCards','[]'::jsonb)), coalesce(metadata->'requestedRoute'->>'taskType',''), coalesce(metadata->'requestedRoute'->>'slot',''), coalesce(metadata->>'servedModel','') from web_messages where id::text=:'am'",am=t['amid'])
        if r:
            names=[x for x in r[0][0].split(',') if x]; t['tools']=sorted(set(t['tools'])|set(names)); t['cards']=int(r[0][1] or 0)
            meta.append({'taskType':r[0][2],'slot':r[0][3],'served':r[0][4]})
            if t['cards']:
                body=q("select regexp_replace(coalesce(metadata->'interactiveCards','[]'::jsonb)::text, '[\\n|]', ' ', 'g') from web_messages where id::text=:'am'",am=t['amid'])
                t['text']=(t['text']+'\n[card] '+(body[0][0] if body else '')).strip()
        else: meta.append({})
    fails=check(c,d['turns'])
    return dict(model=d['model'],conv=d['conv'],turns=len(d['turns']),passed=not fails,fails=fails,usd=cost/1e6,title_usd=tcost/1e6,search_usd=scost/1e6,
      inTok=tin,cachedTok=tcache,outTok=tout,reasonTok=treas,providerCalls=calls,served=sorted(s for s in served if s),routes=sorted(r for r in routes if r),
      ms=[t['ms'] for t in d['turns']],ttfb=[t['ttfbMs'] for t in d['turns']],tools=[t['tools'] for t in d['turns']],route=meta,streamModels=sorted({m for t in d['turns'] for m in t['models']}))
def summarize(rows):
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
def main():
    tag=sys.argv[1]
    with open(os.path.join(A,'everyday-chat.json')) as f: convs={c['id']:c for c in json.load(f)}
    rows=[]
    for path in sorted(glob.glob(os.path.join(OUT,'results',tag,'*','*.json'))):
        with open(path) as f: d=json.load(f)
        rows.append(grade_result(d,convs[d['conv']]))
    with open(os.path.join(OUT,f'graded-{tag}.json'),'w') as f: json.dump(rows,f,indent=1)
    summarize(rows)
if __name__=='__main__': main()
