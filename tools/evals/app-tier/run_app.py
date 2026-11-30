import json, os, subprocess, sys, time
# Drives the signed-in local web app's own chat API from a playwright-cli page session, so a turn
# carries the product's real system prompt, tools, history and prompt cache. Results and spend go to
# APP_TIER_OUT. Never point it at anything but a local development host.
A=os.path.dirname(os.path.abspath(__file__)); OUT=os.environ.get('APP_TIER_OUT',os.path.join(A,'out'))
models=sys.argv[1].split(','); tag=sys.argv[2]; effort=sys.argv[3] if len(sys.argv)>3 else 'medium'
convs=json.load(open(os.path.join(A,'everyday-chat.json')))
only=os.environ.get('ONLY')
driver=open(os.path.join(A,'page-driver.txt')).read()
for model in models:
    out=os.path.join(OUT,'results',tag,model); os.makedirs(out,exist_ok=True)
    for c in convs:
        if only and c['id'] not in only.split(','): continue
        f=os.path.join(out,c['id']+'.json')
        if os.path.exists(f): continue
        stop=os.environ.get('APP_TIER_SPEND_CMD')
        if stop and subprocess.run(stop,shell=True).returncode!=0: print('STOP: spend ceiling reached'); sys.exit(3)
        job={'title':f'evals-{tag} {c["id"]}','model':model,'turns':c['turns'],'effort':effort,'thinking':os.environ.get('THINK')=='1'}
        js=driver.replace('__JOB__',json.dumps(job))
        r=subprocess.run(['playwright-cli','-s='+os.environ.get('PWS','evals'),'eval',js],capture_output=True,text=True,cwd=OUT,timeout=900)
        line=[l for l in r.stdout.splitlines() if l.startswith('"')]
        if not line: print(model,c['id'],'NO RESULT',r.stdout[:300],r.stderr[:300]); continue
        res=json.loads(json.loads(line[0])); res['model']=model; res['conv']=c['id']
        json.dump(res,open(f,'w'),indent=1)
        st=[t['status'] for t in res['turns']]; served=sorted({m for t in res['turns'] for m in t['models']})
        print(model,c['id'],st,served,[len(t['text']) for t in res['turns']],flush=True)
        if c.get('search'): time.sleep(2)
