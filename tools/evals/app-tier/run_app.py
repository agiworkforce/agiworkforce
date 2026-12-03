import json, os, subprocess, sys, time
# Drives the signed-in local web app's own chat API from a playwright-cli page session, so a turn
# carries the product's real system prompt, tools, history and prompt cache. Results and spend go to
# APP_TIER_OUT. Never point it at anything but a local development host.
# APP_TIER_SPEND_CEILING_USD stops the run (exit 3) once the provider cost the LOCAL app database
# (APP_TIER_DATABASE_URL, see local_db.py) has recorded since the run started reaches that amount.
A=os.path.dirname(os.path.abspath(__file__)); OUT=os.environ.get('APP_TIER_OUT',os.path.join(A,'out'))
SPENT_SINCE="select coalesce(sum(coalesce(provider_reported_cost_microusd,provider_estimated_cost_microusd)),0) from provider_cost_events where created_at >= :'since'::timestamptz"
PAGE_TIMEOUT_S=900
def spend_guard():
    ceiling=os.environ.get('APP_TIER_SPEND_CEILING_USD')
    if not ceiling: return lambda: False
    from local_db import query
    limit=float(ceiling); since=query('select now()')[0][0]
    return lambda: int(query(SPENT_SINCE,since=since)[0][0])/1e6>=limit
def main():
    models=sys.argv[1].split(','); tag=sys.argv[2]; effort=sys.argv[3] if len(sys.argv)>3 else 'medium'
    with open(os.path.join(A,'everyday-chat.json')) as f: convs=json.load(f)
    only=os.environ.get('ONLY')
    with open(os.path.join(A,'page-driver.txt')) as f: driver=f.read()
    over_ceiling=spend_guard()
    for model in models:
        out=os.path.join(OUT,'results',tag,model); os.makedirs(out,exist_ok=True)
        for c in convs:
            if only and c['id'] not in only.split(','): continue
            f=os.path.join(out,c['id']+'.json')
            if os.path.exists(f): continue
            if over_ceiling(): print('STOP: spend ceiling reached'); sys.exit(3)
            job={'title':f'evals-{tag} {c["id"]}','model':model,'turns':c['turns'],'effort':effort,'thinking':os.environ.get('THINK')=='1'}
            js=driver.replace('__JOB__',json.dumps(job))
            r=subprocess.run(['playwright-cli','-s='+os.environ.get('PWS','evals'),'eval',js],capture_output=True,text=True,cwd=OUT,timeout=PAGE_TIMEOUT_S)
            line=[l for l in r.stdout.splitlines() if l.startswith('"')]
            if not line: print(model,c['id'],'NO RESULT',r.stdout[:300],r.stderr[:300]); continue
            res=json.loads(json.loads(line[0])); res['model']=model; res['conv']=c['id']
            with open(f,'w') as fh: json.dump(res,fh,indent=1)
            st=[t['status'] for t in res['turns']]; served=sorted({m for t in res['turns'] for m in t['models']})
            print(model,c['id'],st,served,[len(t['text']) for t in res['turns']],flush=True)
            if c.get('search'): time.sleep(2)
if __name__=='__main__': main()
