#!/usr/bin/env python3
"""Publishes the flat apt repo directory as the assets of a GitHub release (default tag yathinos-apt).

apt reads it from https://github.com/<repo>/releases/download/<tag>/ (GitHub redirects each file to its CDN).
Order keeps clients working while it runs: new .debs first, then the indexes (InRelease last), then the old
.debs go. The release is never marked "latest", so the ISO release keeps that spot.
usage: GITHUB_TOKEN=... publish-release.py REPO_DIR [owner/repo] [tag]
"""
import json, os, sys, urllib.request, urllib.error

d = sys.argv[1]
repo = sys.argv[2] if len(sys.argv) > 2 else os.environ.get("GITHUB_REPOSITORY", "yathinapps/yathin_apps")
tag = sys.argv[3] if len(sys.argv) > 3 else "yathinos-apt"
tok = os.environ["GITHUB_TOKEN"]
API = "https://api.github.com/repos/" + repo


def call(method, url, data=None, ctype="application/json"):
    body = None if data is None else (data if isinstance(data, bytes) else json.dumps(data).encode())
    req = urllib.request.Request(url, data=body, method=method, headers={
        "Authorization": "Bearer " + tok, "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28", "Content-Type": ctype})
    with urllib.request.urlopen(req, timeout=300) as r:
        raw = r.read()
        return json.loads(raw) if raw else None


try:
    rel = call("GET", API + "/releases/tags/" + tag)
except urllib.error.HTTPError as e:
    if e.code != 404:
        raise
    rel = call("POST", API + "/releases", {
        "tag_name": tag, "name": "Yathin OS updates (apt repo)", "make_latest": "false",
        "body": "Signed apt repository for Yathin OS (yathinos-core, yathinos-extras). Installed systems read it "
                "when you press Update in Yathin Settings; nothing updates in the background.\n\n"
                "`deb [signed-by=/usr/share/keyrings/yathinos-updates.gpg] "
                "https://github.com/%s/releases/download/%s/ ./`\n\nBuilt by .github/workflows/yathinos-apt.yml."
                % (repo, tag)})
    print("created release", tag)

assets = {a["name"]: a for a in call("GET", API + "/releases/%d/assets?per_page=100" % rel["id"])}
files = sorted(os.listdir(d))
debs = [f for f in files if f.endswith(".deb")]
order = debs + [f for f in ("yathinos-updates.gpg", "Packages", "Packages.gz", "Release", "Release.gpg", "InRelease")
                if f in files]
upload = rel["upload_url"].split("{")[0]
for name in order:
    if name in assets:                # a rebuild of the same version: replace it (its hash is in Packages)
        call("DELETE", API + "/releases/assets/%d" % assets[name]["id"])
    with open(os.path.join(d, name), "rb") as f:
        data = f.read()
    call("POST", upload + "?name=" + urllib.request.quote(name), data, "application/octet-stream")
    print("uploaded", name, len(data))
for name, a in assets.items():
    if name.endswith(".deb") and name not in debs:
        call("DELETE", API + "/releases/assets/%d" % a["id"])
        print("removed old", name)
print("https://github.com/%s/releases/download/%s/" % (repo, tag))
