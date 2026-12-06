#!/usr/bin/env python3
"""Make one human-voice mp3 per word: audio/<id>.mp3 (English word + Arabic explanation + example). Resumable.
  export OPENAI_API_KEY=...        python scripts/generate_audio.py --provider openai
  export ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=...   python scripts/generate_audio.py --provider elevenlabs
Add --dry-run to only count. Emotion/laughter depend on the provider and are not guaranteed for every word."""
import json,os,argparse,urllib.request,time
def text(w,p):
    ex=w["ex"]; ar=w.get("explain_ar") or w["ar"]
    if p=="elevenlabs": return f"[excited] {w['en']}! [laughs] {ar} ... [warmly] For example: {ex}"
    return f"{w['en']}. ... {ar} ... For example: {ex}"
def post(url,body,headers):
    r=urllib.request.Request(url,json.dumps(body).encode(),{**headers,"content-type":"application/json"})
    return urllib.request.urlopen(r,timeout=120).read()
def main():
    a=argparse.ArgumentParser();a.add_argument("--provider",choices=["openai","elevenlabs"],required=True);a.add_argument("--limit",type=int,default=0);a.add_argument("--dry-run",action="store_true");o=a.parse_args()
    W=json.load(open("words.json",encoding="utf-8")); os.makedirs("audio",exist_ok=True)
    todo=[w for w in W if not os.path.exists(f"audio/{w['id']}.mp3")]
    if o.limit: todo=todo[:o.limit]
    print(len(todo),"files to make of",len(W))
    if o.dry_run: return
    for i,w in enumerate(todo,1):
        for t in range(3):
            try:
                if o.provider=="openai":
                    d=post("https://api.openai.com/v1/audio/speech",{"model":"gpt-4o-mini-tts","voice":"coral","input":text(w,"openai"),"response_format":"mp3",
                      "instructions":"Warm, expressive, playful teacher friend. Say the English word clearly, then explain in casual Egyptian Arabic with real emotion and a light natural laugh, then read the example sentence in clear English."},
                      {"Authorization":"Bearer "+os.environ["OPENAI_API_KEY"]})
                else:
                    d=post(f"https://api.elevenlabs.io/v1/text-to-speech/{os.environ['ELEVENLABS_VOICE_ID']}",{"text":text(w,"elevenlabs"),"model_id":"eleven_v3"},
                      {"xi-api-key":os.environ["ELEVENLABS_API_KEY"]})
                open(f"audio/{w['id']}.mp3","wb").write(d); print(i,len(todo),w["en"]); break
            except Exception as e: print("retry",w["en"],e); time.sleep(4*(t+1))
main()
