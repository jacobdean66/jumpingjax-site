"""Publish only the video broker's workspace reachability and deployment count."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import socket
from urllib.request import Request, urlopen

with socket.socket(socket.AF_UNIX) as client:
    client.settimeout(35)
    client.connect('/run/cc-modal-video/api.sock')
    client.sendall(b'{"op":"dashboard"}\n')
    reply = json.loads(client.makefile().readline(1048576))
if not reply.get("ok"):
    raise RuntimeError("Coordinator did not return workspace status")
payload = {
    "singleton": True,
    "checked_at": datetime.now(timezone.utc).isoformat(),
    "connected": reply.get("connected") is True,
    "deployed": reply.get("deployed_functions"),
}
key = (Path(os.environ["CREDENTIALS_DIRECTORY"]) / "service").read_text().strip()
request = Request(os.environ["NEXT_PUBLIC_SUPABASE_URL"] + "/rest/v1/modal_video_health",
                  data=json.dumps(payload).encode(),
                  headers={"apikey": key, "Authorization": "Bearer " + key,
                           "Content-Type": "application/json",
                           "Prefer": "resolution=merge-duplicates,return=minimal"})
with urlopen(request, timeout=12) as result:
    print(result.status, payload)
