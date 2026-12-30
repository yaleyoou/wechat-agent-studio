import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ImageGenConfig, ProviderProfile } from "../../shared/types.js";
import { readLocalCodexConfig } from "./codex-runner.js";
import type { IImageGenService } from "./interface.js";

const DEFAULT_IMAGE_MODEL = "gpt-image-2.6-sunburst";
const DEFAULT_IMAGE_SIZE = "1024x1024";
const DEFAULT_IMAGE_QUALITY = "medium";

function resolveMlsysPaths(): { venvPython: string; imageGenPy: string } {
  const baseDir = path.join(os.homedir(), ".codex", "skills", "mlsys-imagegen");

  const venvCandidate = path.join(baseDir, ".venv", "bin", "python");
  const imageGenPy = path.join(baseDir, "scripts", "image_gen.py");
  const venvPython = fs.existsSync(venvCandidate) ? venvCandidate : "/usr/bin/env python3";

  return { venvPython, imageGenPy };
}

function buildWrapperScript(venvPython: string, imageGenPy: string): string {
  const shebang = venvPython.startsWith("/usr/bin/env ")
    ? `#!${venvPython}`
    : `#!${venvPython}`;

  return `${shebang}
"""WeChat Agent Studio GPT Image wrapper.

Reads defaults and credentials from sibling 0600 imagegen.json without ever
passing API keys in CLI argv or logging secret values.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlsplit

IMAGE_GEN_SCRIPT = Path(${JSON.stringify(imageGenPy)})
CONFIG_PATH = Path(__file__).resolve().parent / "imagegen.json"
SUBCOMMANDS = {"generate", "generate-batch", "edit"}
MLSYS_ORIGINS = {
    ("https", "api.mlsys.online", None),
    ("https", "api.mlsys.online", 443),
    ("http", "211.86.152.198", 8888),
}


def _load_config() -> Dict[str, Any]:
    if not CONFIG_PATH.exists():
        return {}
    try:
        data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception as exc:
        print(f"Error: failed to read {CONFIG_PATH.name}: {exc}", file=sys.stderr)
        raise SystemExit(1)


def _has_flag(args: List[str], *names: str) -> bool:
    for arg in args:
        for name in names:
            if arg == name or arg.startswith(name + "="):
                return True
    return False


def _is_mlsys_origin(url: str) -> bool:
    raw = url.strip()
    if not raw:
        return True
    try:
        u = urlsplit(raw)
        if u.username is not None or u.password is not None or u.query or u.fragment:
            return False
        if u.path not in ("", "/", "/v1", "/v1/"):
            return False
        return (u.scheme, u.hostname, u.port) in MLSYS_ORIGINS
    except Exception:
        return False


def _normalize_openai_base_url(url: str) -> str:
    clean = url.strip().rstrip("/")
    if not clean:
        return "https://api.openai.com/v1"
    if not clean.endswith("/v1"):
        clean = clean + "/v1"
    return clean


def _normalize_args(raw_args: List[str], cfg: Dict[str, Any]) -> List[str]:
    if not raw_args or raw_args[0] in {"-h", "--help"}:
        return raw_args

    args = list(raw_args)
    if args[0] not in SUBCOMMANDS:
        args.insert(0, "generate")

    if any(a in {"-h", "--help"} for a in args):
        return args

    default_model = str(cfg.get("model") or ${JSON.stringify(DEFAULT_IMAGE_MODEL)}).strip()
    default_size = str(cfg.get("defaultSize") or ${JSON.stringify(DEFAULT_IMAGE_SIZE)}).strip()
    default_quality = str(cfg.get("defaultQuality") or ${JSON.stringify(DEFAULT_IMAGE_QUALITY)}).strip()

    if default_model and not _has_flag(args, "--model"):
        args.extend(["--model", default_model])
    if default_size and not _has_flag(args, "--size"):
        args.extend(["--size", default_size])
    if default_quality and not _has_flag(args, "--quality"):
        args.extend(["--quality", default_quality])

    return args


def _run_openai_fallback(args: List[str], cfg: Dict[str, Any]) -> int:
    parser = argparse.ArgumentParser(description="WeChat Agent Studio Image Generator")
    subparsers = parser.add_subparsers(dest="command", required=True)

    def add_common(p: argparse.ArgumentParser) -> None:
        p.add_argument("--model", default=str(cfg.get("model") or ${JSON.stringify(DEFAULT_IMAGE_MODEL)}))
        p.add_argument("--prompt")
        p.add_argument("--prompt-file")
        p.add_argument("--n", type=int, default=1)
        p.add_argument("--size", default=str(cfg.get("defaultSize") or ${JSON.stringify(DEFAULT_IMAGE_SIZE)}))
        p.add_argument("--quality", default=str(cfg.get("defaultQuality") or ${JSON.stringify(DEFAULT_IMAGE_QUALITY)}))
        p.add_argument("--background")
        p.add_argument("--output-format", default="png")
        p.add_argument("--out", default="output.png")
        p.add_argument("--force", action="store_true")
        p.add_argument("--dry-run", action="store_true")

    add_common(subparsers.add_parser("generate"))
    edit_p = subparsers.add_parser("edit")
    add_common(edit_p)
    edit_p.add_argument("--image", action="append", required=True)
    edit_p.add_argument("--mask")

    parsed = parser.parse_args(args)
    prompt: Optional[str] = parsed.prompt
    if parsed.prompt_file:
        prompt = Path(parsed.prompt_file).read_text(encoding="utf-8").strip()
    if not prompt:
        print("Error: missing --prompt or --prompt-file", file=sys.stderr)
        return 1

    payload: Dict[str, Any] = {
        "model": parsed.model,
        "prompt": prompt,
        "n": parsed.n,
        "size": parsed.size,
        "quality": parsed.quality,
        "output_format": parsed.output_format,
    }
    if parsed.background:
        payload["background"] = parsed.background

    out_path = Path(parsed.out)
    if parsed.dry_run:
        print(json.dumps({"endpoint": "/v1/images/" + ("edits" if parsed.command == "edit" else "generations"), "out": str(out_path), **payload}, indent=2, ensure_ascii=False))
        return 0

    api_key = str(cfg.get("apiKey") or "").strip()
    if not api_key:
        print("Error: image generation API key is not configured in imagegen.json.", file=sys.stderr)
        return 1

    try:
        from openai import OpenAI
    except ImportError:
        print("Error: openai Python package is not installed.", file=sys.stderr)
        return 1

    base_url = _normalize_openai_base_url(str(cfg.get("baseUrl") or ""))
    client = OpenAI(api_key=api_key, base_url=base_url, max_retries=0, timeout=180.0)

    if parsed.command == "edit":
        handles = [Path(p).open("rb") for p in parsed.image]
        mask_handle = Path(parsed.mask).open("rb") if parsed.mask else None
        try:
            req = dict(payload)
            req["image"] = handles if len(handles) > 1 else handles[0]
            if mask_handle is not None:
                req["mask"] = mask_handle
            result = client.images.edit(**req)
        finally:
            for h in handles:
                h.close()
            if mask_handle is not None:
                mask_handle.close()
    else:
        result = client.images.generate(**payload)

    images = [item.b64_json for item in result.data if getattr(item, "b64_json", None)]
    if not images:
        print("Error: image API returned no image payload.", file=sys.stderr)
        return 1

    out_path.parent.mkdir(parents=True, exist_ok=True)
    for idx, b64_data in enumerate(images):
        target = out_path if len(images) == 1 else out_path.with_name(f"{out_path.stem}-{idx + 1}{out_path.suffix}")
        if target.exists() and not parsed.force:
            print(f"Error: output already exists: {target} (use --force to overwrite)", file=sys.stderr)
            return 1
        target.write_bytes(base64.b64decode(b64_data))
        print(f"Wrote {target}")
    return 0


def main() -> int:
    cfg = _load_config()
    forwarded = _normalize_args(sys.argv[1:], cfg)

    base_url = str(cfg.get("baseUrl") or "").strip()
    api_key = str(cfg.get("apiKey") or "").strip()

    if IMAGE_GEN_SCRIPT.exists() and _is_mlsys_origin(base_url):
        child_env = dict(os.environ)
        if api_key:
            child_env["MLSYS_API_KEY"] = api_key
        if base_url:
            child_env["MLSYS_BASE_URL"] = base_url
        proc = subprocess.run(
            [sys.executable, str(IMAGE_GEN_SCRIPT), *forwarded],
            env=child_env,
        )
        return proc.returncode

    return _run_openai_fallback(forwarded, cfg)


if __name__ == "__main__":
    raise SystemExit(main())
`;
}

export class ImageGenService implements IImageGenService {
  async ensureToolScript(
    toolDir: string,
    imageGenCfg: ImageGenConfig,
    activeCodexProvider?: ProviderProfile
  ): Promise<string> {
    fs.mkdirSync(toolDir, { recursive: true, mode: 0o700 });

    let baseUrl = imageGenCfg.baseUrl?.trim() || "";
    let apiKey = imageGenCfg.apiKey?.trim() || "";

    if ((!baseUrl || !apiKey) && activeCodexProvider) {
      if (!baseUrl && activeCodexProvider.baseUrl?.trim()) {
        baseUrl = activeCodexProvider.baseUrl.trim();
      }
      if (!apiKey && activeCodexProvider.apiKey?.trim()) {
        apiKey = activeCodexProvider.apiKey.trim();
      }
    }

    if (!baseUrl || !apiKey) {
      const localCodex = readLocalCodexConfig();
      if (!baseUrl && localCodex.baseUrl) {
        baseUrl = localCodex.baseUrl;
      }
      if (!apiKey && localCodex.apiKey) {
        apiKey = localCodex.apiKey;
      }
    }

    const configPayload = {
      model: imageGenCfg.model?.trim() || DEFAULT_IMAGE_MODEL,
      baseUrl,
      apiKey,
      defaultSize: imageGenCfg.defaultSize || DEFAULT_IMAGE_SIZE,
      defaultQuality: imageGenCfg.defaultQuality || DEFAULT_IMAGE_QUALITY,
    };

    const configPath = path.join(toolDir, "imagegen.json");
    const tmpConfigPath = `${configPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpConfigPath, `${JSON.stringify(configPayload, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.chmodSync(tmpConfigPath, 0o600);
    fs.renameSync(tmpConfigPath, configPath);
    fs.chmodSync(configPath, 0o600);

    const { venvPython, imageGenPy } = resolveMlsysPaths();
    const scriptContent = buildWrapperScript(venvPython, imageGenPy);
    const scriptPath = path.join(toolDir, "studio-imagegen.py");
    const tmpScriptPath = `${scriptPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpScriptPath, scriptContent, { encoding: "utf8", mode: 0o755 });
    fs.chmodSync(tmpScriptPath, 0o755);
    fs.renameSync(tmpScriptPath, scriptPath);
    fs.chmodSync(scriptPath, 0o755);

    return scriptPath;
  }
}
