import modal, os, json, base64, subprocess, tempfile, re, asyncio, difflib, unicodedata

app = modal.App("tota-finale")
img = (modal.Image.debian_slim(python_version="3.11")
       .apt_install("ffmpeg")
       .pip_install("fastapi", "httpx", "python-multipart")
       .add_local_dir("/tmp/tota/web", "/web"))

SARVAM = "https://api.sarvam.ai"
OR = "https://openrouter.ai/api/v1/chat/completions"
OC = "https://opencode.ai/inference/go/v1/chat/completions"
OC_HEADERS_EXTRA = {"x-opencode-session": "tota-demo-shared"}  # Go needs a stable session id for routing
OC_MODELS = ("glm-5.3-flash", "deepseek-v4.1-flash")  # Vansh: whichever works first goes live
ALLOWED = ("google/gemini-4-neon", "google/gemini-4-hydrogen")  # only these two, per owner
LISTEN_MODEL = "google/gemini-4-hydrogen"
CHAT_MODEL = "google/gemini-4-hydrogen"

def norm(s):
    s = unicodedata.normalize("NFKC", s or "").lower().replace("\u093c","")
    s = re.sub(r"[^\w\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()

def dist(a, b):
    a, b = norm(a), norm(b)
    if not a and not b: return 0.0
    return 1 - difflib.SequenceMatcher(None, a, b).ratio()

@app.function(image=img, secrets=[modal.Secret.from_name("tota-keys")], scaledown_window=900, timeout=120, max_containers=4, min_containers=1)
@modal.asgi_app()
def web():
    import httpx
    from fastapi import FastAPI, UploadFile, File, Form
    from fastapi.responses import FileResponse, JSONResponse
    from fastapi.staticfiles import StaticFiles

    api = FastAPI()
    from fastapi import Request
    from fastapi.middleware.cors import CORSMiddleware
    api.add_middleware(CORSMiddleware, allow_origins=["https://tota-finale.vercel.app", "https://*.vercel.app"], allow_origin_regex=r"https://.*\.vercel\.app", allow_methods=["*"], allow_headers=["*"])
    TOKEN = "2Hg-axhcB5pE"
    @api.middleware("http")
    async def gate(request: Request, call_next):
        if request.method == "OPTIONS":
            return await call_next(request)
        if request.url.path.startswith("/api/") and request.url.path != "/api/health" and request.headers.get("x-tota") != TOKEN:
            return JSONResponse({"error": "locked"}, status_code=401)
        return await call_next(request)
    SK = os.environ["SARVAM_API_KEY"]; OK = os.environ["OPENROUTER_API_KEY"]
    OCK = os.environ.get("OPENCODE_GO_KEY", "")
    client = httpx.AsyncClient(timeout=60)

    def to_wav(raw):
        with tempfile.TemporaryDirectory() as d:
            i, o = f"{d}/in", f"{d}/out.wav"
            open(i, "wb").write(raw)
            subprocess.run(["ffmpeg", "-y", "-i", i, "-ac", "1", "-ar", "16000", o], capture_output=True, check=True)
            return open(o, "rb").read()

    async def sarvam_stt(wav, lang):
        r = await client.post(f"{SARVAM}/speech-to-text", headers={"api-subscription-key": SK},
                              files={"file": ("a.wav", wav, "audio/wav")},
                              data={"model": "saarika:v2.5", "language_code": lang})
        r.raise_for_status(); j = r.json()
        return j.get("transcript", ""), j.get("language_code")

    async def sem_same(a, b):
        body = {"model": CHAT_MODEL, "max_tokens": 300, "reasoning": {"effort": "low"},
                "messages": [
                    {"role": "system", "content": 'You compare two transcripts of the SAME spoken sentence. Answer exactly "same" if they differ only in script (English words written in Devanagari vs Latin), spelling, nukta, punctuation, or one short filler word. Answer exactly "diff" if the actual words or meaning differ.'},
                    {"role": "user", "content": f"1: {a}\n2: {b}"}]}
        try:
            r = await client.post(OR, headers={"Authorization": "Bearer " + OK}, json=body)
            t = (r.json()["choices"][0]["message"].get("content") or "").strip().lower()
            return t.startswith("same")
        except Exception:
            return False

    async def gemini_stt(wav):
        body = {"model": LISTEN_MODEL, "max_tokens": 1500, "reasoning": {"effort": "low"},
                "messages": [{"role": "user", "content": [
                    {"type": "text", "text": "Transcribe this speech exactly as spoken. Hindi in Devanagari, English in Latin. Keep Hinglish mixed as spoken. Output only the transcript, nothing else. If there is no speech, output nothing."},
                    {"type": "input_audio", "input_audio": {"data": base64.b64encode(wav).decode(), "format": "wav"}}]}]}
        r = await client.post(OR, headers={"Authorization": "Bearer " + OK}, json=body)
        r.raise_for_status()
        return (r.json()["choices"][0]["message"].get("content") or "").strip()

    @api.post("/api/listen")
    async def listen(audio: UploadFile = File(...), lang: str = Form("unknown")):
        raw = await audio.read()
        try:
            wav = to_wav(raw)
        except Exception:
            return JSONResponse({"error": "audio"}, status_code=400)
        dur = max(0.1, (len(wav) - 44) / 32000)
        res = await asyncio.gather(sarvam_stt(wav, lang), gemini_stt(wav), return_exceptions=True)
        s = res[0] if not isinstance(res[0], Exception) else ("", None)
        gerr = None
        if isinstance(res[1], Exception):
            g, gerr = "", str(res[1])[:200]
        else:
            g = res[1]
            if not g:
                gerr = "empty transcript"
        st, sl = s
        single = None
        if st and g:
            d = dist(st, g)
            agree = d <= 0.3
            if not agree and await sem_same(st, g):
                agree, d = True, 0.0
        elif st or g:
            # only one engine ran: no comparison happened, say so honestly
            d, agree = 1.0, False
            single = "sarvam" if st else "gemini"
        else:
            return {"text": "", "alts": [], "agree": False, "no_speech": True, "dur": dur,
                    "engines": {"sarvam": "", "gemini": ""}, "gemini_error": gerr}
        english = (sl or "").startswith("en")
        best = (g if english and g else st) or g
        alts = [] if agree else [t for t in dict.fromkeys([st, g]) if t]
        out = {"text": best, "alts": alts, "agree": agree, "dist": round(d, 3), "lang": sl, "dur": dur,
               "engines": {"sarvam": st, "gemini": g}}
        if single:
            out["single_engine"] = single
        if gerr:
            out["gemini_error"] = gerr
        return out

    @api.post("/api/chat")
    async def chat(payload: dict):
        msgs = payload.get("messages", [])[-14:]
        sys = payload["system"]
        txt = None
        prov = None
        if not payload.get("force_sarvam") and OCK:
            for ocm in OC_MODELS:  # OpenCode Go: first model that answers wins
                try:
                    body = {"model": ocm, "max_tokens": 1600,
                            "messages": [{"role": "system", "content": sys + "\nAnswer with ONLY a JSON object, no other text."}] + msgs}
                    r = await client.post(OC, headers={"Authorization": "Bearer " + OCK, **OC_HEADERS_EXTRA}, json=body)
                    if r.status_code == 200:
                        txt = (r.json()["choices"][0]["message"].get("content") or "").strip()
                        if txt:
                            prov = "opencode:" + ocm
                            break
                except Exception:
                    pass
        if not txt:  # primary down: Sarvam LLM fallback
            last = None
            for model, mtok in (("sarvam-105b-conversations", 1500), ("sarvam-105b", 4000)):
                for _try in (1, 2):  # one retry: sarvam occasionally returns an empty 200
                    try:
                        body = {"model": model, "max_tokens": mtok,
                                "messages": [{"role": "system", "content": sys + "\nAnswer with ONLY a JSON object, no other text."}] + msgs}
                        r = await client.post(SARVAM + "/v1/chat/completions",
                                              headers={"api-subscription-key": SK}, json=body)
                        if r.status_code == 200:
                            cand = (r.json()["choices"][0]["message"].get("content") or "").strip()
                            if cand:
                                txt = cand
                                prov = model + ("" if _try == 1 else " (retry)")
                                break
                            last = model + " 200 empty"
                        else:
                            last = model + " " + str(r.status_code) + " " + r.text[:200]
                    except Exception as e:
                        last = model + " exc " + str(e)[:200]
                if txt:
                    break
            if not txt:
                # graceful degraded reply, never a 502 to the user
                return {"reply": "Sun liya! Main thodi slow chal rahi hoon, par yahin hoon. Aage boliye?",
                        "lang": "hi", "memory": [], "mood": "gentle", "degraded": True, "provider": "degraded"}
        txt = re.sub(r"^```(?:json)?|```$", "", txt.strip(), flags=re.M).strip()
        try:
            j = json.loads(txt)
            if isinstance(j, dict) and prov:
                j["provider"] = prov
            if isinstance(j, dict) and "reply" not in j:
                for k in ("message", "response", "answer", "text"):
                    if isinstance(j.get(k), str) and j[k].strip():
                        j["reply"] = j[k].strip()
                        break
            return j
        except Exception:
            m = re.search(r'"reply"\s*:\s*"((?:[^"\\]|\\.)*)"', txt)
            if m:
                try:
                    reply = json.loads('"' + m.group(1) + '"')
                except Exception:
                    reply = m.group(1)
                return {"reply": reply, "lang": "hi", "memory": [], "mood": "warm", "provider": prov or "unknown"}
            print("CHAT-UNPARSEABLE:", repr(txt[:300]))
            # non-JSON plain-text completion: still a perfectly good spoken reply
            plain = txt.strip().strip('"')
            if plain and len(plain) <= 500 and not plain.startswith(("{", "```", "[")):
                return {"reply": plain, "lang": "hi", "memory": [], "mood": "warm", "provider": (prov or "unknown") + " (plain)"}
            return {"reply": "Ek second, phir se boliye?", "lang": "hi", "memory": [], "mood": "gentle", "provider": prov or "unknown"}

    @api.post("/api/speak")
    async def speak(payload: dict):
        text = payload["text"][:900]; lang = payload.get("lang", "hi-IN")
        r = await client.post(f"{SARVAM}/text-to-speech", headers={"api-subscription-key": SK},
                              json={"text": text, "target_language_code": lang, "model": "bulbul:v3",
                                    "speaker": payload.get("speaker", "kavya"), "pace": payload.get("pace", 0.95)})
        if r.status_code != 200:
            return JSONResponse({"error": r.text[:300]}, status_code=502)
        return {"audio": r.json()["audios"][0]}

    @api.get("/api/health")
    async def health():
        return {"ok": True}

    @api.get("/")
    async def index():
        return FileResponse("/web/index.html", headers={"Cache-Control": "no-store"})
    api.mount("/", StaticFiles(directory="/web"), name="static")
    return api
