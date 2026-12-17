"""Public YouTube search + timed transcripts. No cookies, downloads or login."""
import json
import re
import sys
import signal
from pathlib import Path
from time import sleep


def tokens(text):
    title = text.lower().replace("40,000", "40k").replace("40000", "40k")
    numbers = {"ii":"2", "iii":"3", "iv":"4", "v":"5", "vi":"6"}
    return {numbers.get(w,w) for w in re.findall(r"[\w]+",title)
            if w not in {"the","a","of","and","on","in","to","game","for"}}


def rank(game, results):
    words = tokens(game)
    candidates = {}
    for x in results:
        title = x.get("title") or ""
        if not re.fullmatch(r"[\w-]{11}", x.get("id",""), re.ASCII):
            continue
        if (x.get("duration") or 0) < 480 or not x.get("view_count"):
            continue
        if re.search(r"direct feed|trailer|history|evolution|game movie|no commentary|without commentary|без комментариев|trailer|review|обзор|reaction|cutscenes|трейлер|#shorts",title,re.I):
            continue
        if not re.search(r"let.?s play|walkthrough|playthrough|gameplay|part\s*1|#\d|campaign|прохожден|летсплей|играем|playing|first look|first time|геймплей",title,re.I):
            continue
        if len(words) <= 2 and re.sub(r"[^\w]","",game.lower()) not in re.sub(r"[^\w]","",title.lower()):
            continue
        if " - " in game and not (tokens(game.rsplit(" - ",1)[1]) & tokens(title)):
            continue
        match = words & tokens(title)
        if len(match) < min(2,len(words)) or len(match) < .57 * len(words):
            continue
        if any(s.isdigit() and s not in match for s in words):
            continue
        candidates[x["id"]] = x
    return sorted(candidates.values(),key=lambda x:(-x["view_count"],x["id"]))


def search(game):
    from yt_dlp import YoutubeDL
    config = {"quiet":True, "no_warnings":True,"extract_flat":True, "skip_download":True,
              "socket_timeout":12,"retries":1,"extractor_retries":1,"cachedir":False}
    with YoutubeDL(config) as yt:
        entries = yt.extract_info("ytsearch20:"+game+" let's play gameplay part 1 commentary",
                                  download=False)["entries"]
    ranked = rank(game, entries)
    Path("data/ranking").mkdir(exist_ok=True)
    Path("data/ranking", re.sub("[^a-zA-Z0-9]", "",game)+".json").write_text(json.dumps([{k:e.get(k) for k in ("id","duration","view_count","title","channel")} for e in entries]))
    if not ranked:
        return {"state":"no-match","searched":len(entries)}
    best = ranked[0]
    data = {"state":"no-captions","searched":len(entries),"matched":len(ranked),
            "id":best["id"],"views":best["view_count"],"title":best["title"][:250],
            "channel":best.get("channel") or best.get("uploader") or ""}
    from youtube_transcript_api import YouTubeTranscriptApi
    try:
        from requests import Session
        class TimedSession(Session):
            def request(self,method,url,**kwargs):
                kwargs.setdefault("timeout",12)
                return super().request(method,url,**kwargs)
        api = YouTubeTranscriptApi(http_client=TimedSession())
        transcript = api.fetch(best["id"],languages=["en","en-US","en-GB","ru","de","fr","es","it","pt","ja"])
        chunks = []
        for row in transcript:
            line = re.sub(r"\[.*?\]|\s+", " ",row.text).strip()
            if not line:
                continue
            if not chunks or row.start - chunks[-1]["sec"] > 24:
                chunks.append({"sec":int(row.start),"text":line})
            else:
                chunks[-1]["text"] += " "+line
        if sum(len(c["text"]) for c in chunks) > 350:
            data.update(state="transcript",lang=transcript.language_code,
                        auto=transcript.is_generated,segments=chunks)
    except Exception as e:
        data["reason"] = type(e).__name__
    return data


def deadline(*_):
    raise TimeoutError()


def with_audio(data, folder):
    video_id = data.get("id", "")
    if data.get("segments") or not re.fullmatch(r"[\w-]{11}", video_id, re.ASCII):
        return data
    for ext in (".wav", ".mp3", ".m4a", ".mp4"):
        source = folder / (video_id + ext)
        if not source.is_file():
            continue
        try:
            from transcribe import transcribe
            return {**data, **transcribe(source)}
        except Exception as exc:
            print("Local Whisper unavailable", type(exc).__name__, file=sys.stderr)
            return data
    return data


def main():
    output = Path("data/video")
    output.mkdir(parents=True,exist_ok=True)
    for game in json.load(sys.stdin):
        slug = game["slug"]
        if not re.fullmatch("[a-z0-9-]+",slug):
            continue
        try:
            if hasattr(signal,"alarm"):
                signal.signal(signal.SIGALRM,deadline)
                signal.alarm(45)
            data = search(game["title"])
        except Exception as exc:
            data = {"state":"unavailable","reason":type(exc).__name__}
        finally:
            if hasattr(signal,"alarm"):
                signal.alarm(0)
        # Optional local media with permission, matched only by the selected ID.
        data = with_audio(data, Path("data/audio"))
        (output/(slug+".json")).write_text(json.dumps(data,ensure_ascii=False))
        print(slug,data["state"],data.get('id',''),len(data.get('segments',[])),
              data.get("reason",""),flush=True)
        sleep(1)


if __name__ == "__main__":
    main()
