"""Local speech-to-text for files the operator is permitted to process."""
import argparse
import json
from pathlib import Path
import re


def transcribe(audio, model="tiny", language=None):
    import whisper
    engine = whisper.load_model(model, device="cpu")
    result = engine.transcribe(str(audio), language=language, fp16=False, verbose=None,
                               condition_on_previous_text=False, temperature=0)
    return {"state": "transcript", "lang": result["language"], "auto": True, "asr": "Whisper",
            "segments": [{"sec": int(segment["start"]), "text": segment["text"].strip()}
                         for segment in result["segments"] if segment["text"].strip()]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("audio", type=Path)
    parser.add_argument("--model", default="tiny")
    parser.add_argument("--language")
    parser.add_argument("--source", type=Path, help="video/find.py JSON for the same video")
    args = parser.parse_args()
    info = {}
    if args.source:
        src = json.loads(args.source.read_text(encoding="utf8"))
        if not re.fullmatch(r"[\w-]{11}", src.get("id", ""), re.ASCII):
            parser.error("A source with a selected video is required")
        info = {k: src[k] for k in ("id", "title", "views", "matched", "searched", "channel") if k in src}
    print(json.dumps({**info, **transcribe(args.audio, args.model, args.language)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
