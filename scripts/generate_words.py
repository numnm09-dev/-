#!/usr/bin/env python3
"""Grow words.json to a target size (default 4000) with the Claude API, and fill mnemonic/explain_ar.
Needs: export ANTHROPIC_API_KEY=...   Resumable: saves after every batch, never deletes words.
  python scripts/generate_words.py --target 4000     # add new words per topic
  python scripts/generate_words.py --enrich          # fill missing mnemonic + explain_ar"""
import json,os,re,argparse,urllib.request,math,time
F="words.json"; MODEL=os.environ.get("CLAUDE_MODEL","claude-sonnet-5-5")
def ask(prompt):
    req=urllib.request.Request("https://api.anthropic.com/v1/messages",json.dumps({"model":MODEL,"max_tokens":8000,"messages":[{"role":"user","content":prompt}]}).encode(),
      {"x-api-key":os.environ["ANTHROPIC_API_KEY"],"anthropic-version":"2023-06-01","content-type":"application/json"})
    for i in range(4):
        try:
            t=json.load(urllib.request.urlopen(req,timeout=180))["content"][0]["text"]
            return json.loads(re.sub(r"^```(?:json)?|```$","",t.strip(),flags=re.M).strip())
        except Exception as e: print("retry",i,e); time.sleep(5*(i+1))
    return None
def load(): return json.load(open(F,encoding="utf-8"))
def save(W): json.dump(W,open(F,"w",encoding="utf-8"),ensure_ascii=False,indent=1)
STYLE=("explain_ar: 1-2 friendly sentences in casual Egyptian Arabic explaining the word, mixing the English word naturally, as a funny supportive friend. "
       "mnemonic: a short Arabic memory trick (sound-alike or image) to remember the English word.")
def main():
    a=argparse.ArgumentParser();a.add_argument("--target",type=int,default=4000);a.add_argument("--enrich",action="store_true");o=a.parse_args()
    W=load()
    if o.enrich:
        todo=[w for w in W if not w.get("explain_ar")]
        for i in range(0,len(todo),20):
            b=todo[i:i+20]; r=ask("For each English word return a JSON array of objects with keys id,mnemonic,explain_ar. "+STYLE+" Words: "+json.dumps([{"id":w["id"],"en":w["en"],"ar":w["ar"]} for w in b],ensure_ascii=False)+" Return ONLY JSON.")
            if r:
                m={x["id"]:x for x in r if "id" in x}
                for w in b:
                    if w["id"] in m: w["mnemonic"]=m[w["id"]].get("mnemonic","");w["explain_ar"]=m[w["id"]].get("explain_ar","")
                save(W); print("enriched",i+len(b),"/",len(todo))
        return
    topics={}
    for w in W: topics.setdefault(w["topic"],w["topic_ar"])
    per=math.ceil(o.target/len(topics)); seen={w["en"].lower() for w in W}
    for t,tar in topics.items():
        while sum(1 for w in W if w["topic"]==t)<per:
            have=[w["en"] for w in W if w["topic"]==t]
            r=ask(f"Topic: {t} ({tar}). Give 25 NEW common B1-level English words for this topic (not in: {have}). JSON array of objects with keys en,ar (Arabic meaning),pos (n/v/a/adv/prep),ex (simple English sentence, no apostrophes),ex_ar (Arabic translation),mnemonic,explain_ar. {STYLE} Return ONLY JSON.")
            if not r: break
            n=0
            for x in r:
                k=str(x.get("en","")).lower().strip()
                if not k or k in seen or not all(x.get(f) for f in("ar","pos","ex","ex_ar")): continue
                seen.add(k); n+=1
                W.append(dict(id=re.sub(r"\W+","_",k),en=x["en"].strip(),ar=x["ar"],pos=x["pos"],ex=x["ex"],ex_ar=x["ex_ar"],topic=t,topic_ar=tar,mnemonic=x.get("mnemonic",""),explain_ar=x.get("explain_ar",""),source="claude-generated"))
            save(W); print(t,sum(1 for w in W if w["topic"]==t),"/",per,"total",len(W))
            if n==0: break
main()
