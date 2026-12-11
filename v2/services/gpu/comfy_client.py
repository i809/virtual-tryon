"""HTTP client for a local ComfyUI server.

No ComfyUI imports: the container runs ComfyUI as a subprocess and this module
speaks the same HTTP API the browser UI uses. Keep it transport-only.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request


class ComfyError(RuntimeError):
    """ComfyUI rejected the prompt, failed it, or did not answer in time."""


class ComfyServer:
    def __init__(
        self,
        comfy_dir: str,
        host: str = "127.0.0.1",
        port: int = 8188,
        log_path: str = "/tmp/comfyui.log",
    ) -> None:
        self.comfy_dir = comfy_dir
        self.host = host
        self.port = port
        self.base_url = f"http://{host}:{port}"
        self.log_path = log_path
        self.proc: subprocess.Popen | None = None
        self._log_file = None
        self.input_dir = os.path.join(comfy_dir, "input")

    # ---------------------------------------------------------------- lifecycle
    def start(self, timeout: int = 240) -> "ComfyServer":
        os.makedirs(self.input_dir, exist_ok=True)
        self._log_file = open(self.log_path, "ab")  # noqa: SIM115 - closed in stop()
        self.proc = subprocess.Popen(
            [
                sys.executable,
                "main.py",
                "--listen",
                self.host,
                "--port",
                str(self.port),
                "--disable-auto-launch",
            ],
            cwd=self.comfy_dir,
            stdout=self._log_file,
            stderr=subprocess.STDOUT,
        )
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if self.proc.poll() is not None:
                raise ComfyError(
                    f"ComfyUI exited with {self.proc.returncode}; see {self.log_path}"
                )
            try:
                self._get_json("/system_stats")
                return self
            except (urllib.error.URLError, ConnectionError, TimeoutError):
                time.sleep(1)
        raise ComfyError(f"ComfyUI did not start within {timeout}s")

    def stop(self) -> None:
        if self.proc is not None and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        if self._log_file is not None:
            self._log_file.close()
            self._log_file = None

    # ------------------------------------------------------------------- inputs
    def write_input(self, relative_path: str, data: bytes) -> str:
        """Write a file under ComfyUI/input and return its LoadImage name."""
        relative_path = relative_path.replace("\\", "/").lstrip("/")
        path = os.path.join(self.input_dir, *relative_path.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle:
            handle.write(data)
        return relative_path

    # ------------------------------------------------------------------- queues
    def queue_prompt(self, graph: dict, client_id: str = "merfee") -> str:
        body = json.dumps({"prompt": graph, "client_id": client_id}).encode("utf-8")
        try:
            raw = self._request(
                "/prompt", data=body, headers={"Content-Type": "application/json"}, method="POST"
            )
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")
            raise ComfyError(f"prompt rejected ({exc.code}): {detail[:2000]}") from exc
        return json.loads(raw)["prompt_id"]

    def wait(self, prompt_id: str, timeout: int = 900) -> dict:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            history = self._get_json(f"/history/{prompt_id}")
            if prompt_id in history:
                entry = history[prompt_id]
                status = entry.get("status") or {}
                if status.get("status_str") == "error":
                    raise ComfyError(f"prompt failed: {json.dumps(status)[:2000]}")
                return entry
            time.sleep(1)
        raise ComfyError(f"prompt {prompt_id} timed out after {timeout}s")

    # ------------------------------------------------------------------ outputs
    @staticmethod
    def output_files(history_entry: dict) -> list[dict]:
        """Collect saved files from any output node, without assuming its key."""
        files: list[dict] = []
        for node_output in (history_entry.get("outputs") or {}).values():
            for value in node_output.values():
                if isinstance(value, list):
                    for item in value:
                        if isinstance(item, dict) and item.get("filename"):
                            files.append(item)
        return files

    def fetch(self, item: dict, timeout: int = 180) -> bytes:
        query = urllib.parse.urlencode(
            {
                "filename": item["filename"],
                "subfolder": item.get("subfolder", ""),
                "type": item.get("type", "output"),
            }
        )
        return self._request(f"/view?{query}", timeout=timeout)

    # ------------------------------------------------------------------ plumbing
    def _get_json(self, path: str) -> dict:
        return json.loads(self._request(path))

    def _request(
        self,
        path: str,
        data: bytes | None = None,
        headers: dict | None = None,
        method: str | None = None,
        timeout: int = 60,
    ) -> bytes:
        url = f"http://{self.host}:{self.port}{path}"
        request = urllib.request.Request(
            url, data=data, headers=headers or {}, method=method
        )
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.read()
