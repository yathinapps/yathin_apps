#!/usr/bin/env python3
"""Time Yathin OS start-up in real VirtualBox (CI). usage: vbox_bootperf.py PROBE_ISO OUTDIR BOOTS [variant ...]

PROBE_ISO is the release ISO plus the boot probe (bootperf.sh probeiso): it writes "YB ..." lines to the first serial
port, which VirtualBox writes to a file here. Each machine variant is made with VBoxManage, booted BOOTS times in a
row from the DVD (with its empty disk attached, like the VirtualBox .zip / YathinOSSetup.exe machine), and each boot
is timed from "startvm" to the probe's "desktop" line. Results: OUTDIR/summary.txt, OUTDIR/<variant>-<n>-*.{txt,png}
"""
import os, platform, re, shutil, subprocess, sys, time

iso, out, boots = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), int(sys.argv[3])
want = sys.argv[4:]
os.makedirs(out, exist_ok=True)
VBM = shutil.which("VBoxManage") or shutil.which("VBoxManage.exe") or r"C:\Program Files\Oracle\VirtualBox\VBoxManage.exe"
WIN = platform.system() == "Windows"
base = os.path.join(out, "vms")
summary = open(os.path.join(out, "summary.txt"), "a", encoding="utf-8")


def say(s):
    print(s, flush=True)
    summary.write(s + "\n"); summary.flush()


def vbm(*a, check=True, quiet=False):
    r = subprocess.run([VBM, *map(str, a)], capture_output=True, text=True, errors="replace")
    if not quiet and (r.returncode or r.stderr.strip()):
        print("VBoxManage", " ".join(map(str, a))[:200], "->", r.returncode, (r.stdout + r.stderr).strip()[:600])
    if check and r.returncode:
        raise SystemExit(f"VBoxManage {a[0]} failed")
    return r


try:
    import multiprocessing
    cores = multiprocessing.cpu_count()
except Exception:
    cores = 2
say(f"== VirtualBox {vbm('--version').stdout.strip()} on {platform.system()} {platform.release()}, {cores} logical CPUs")
if WIN:
    hv = subprocess.run(["powershell", "-NoProfile", "-Command",
                         "(Get-CimInstance Win32_ComputerSystem).HypervisorPresent"], capture_output=True, text=True).stdout.strip()
    say(f"   Windows hypervisor present: {hv} (True = VirtualBox runs on Hyper-V, the 'turtle' mode)")

# 0.2.6 (YathinOSSetup.exe 0.2.6 / make_vbox_zip.py 0.2.6): min(2, cores/2) CPUs, 4 GB, VMSVGA 128 MB, host I/O cache off
V026 = dict(cpus=max(1, min(2, cores // 2)), memory=4096, vram=128, hostiocache="off", paravirt="default", audio=True)
# 0.2.7: half the PC's cores (at least 2, at most 8), host I/O cache on, KVM paravirt clock, the rest as before
V027 = dict(cpus=max(2, min(8, cores // 2)), memory=4096, vram=128, hostiocache="on", paravirt="kvm", audio=True)
VARIANTS = {"v026": V026, "v027": V027}
if want:
    VARIANTS = {k: v for k, v in VARIANTS.items() if k in want}


def make_vm(name, s):
    vbm("unregistervm", name, "--delete", check=False, quiet=True)
    vbm("createvm", "--name", name, "--ostype", "Debian_64", "--basefolder", base, "--register")
    vbm("modifyvm", name, "--cpus", s["cpus"], "--memory", s["memory"], "--vram", s["vram"], "--graphicscontroller", "vmsvga",
        "--nic1", "nat", "--boot1", "disk", "--boot2", "dvd", "--boot3", "none", "--boot4", "none",
        "--ioapic", "on", "--pae", "on", "--usb-ohci", "on", "--mouse", "usbtablet", "--rtc-use-utc", "on",
        "--paravirt-provider", s["paravirt"])
    if s["audio"]:
        vbm("modifyvm", name, "--audio-driver", "null", "--audio-controller", "hda", "--audio-enabled", "on", "--audio-out", "on", "--audio-in", "off", check=False)
    vbm("modifyvm", name, "--uart1", "0x3F8", "4", "--uart-mode1", "file", os.path.join(out, f"{name}-serial.log"))
    vdi = os.path.join(base, name, "disk.vdi")
    vbm("createmedium", "disk", "--filename", vdi, "--size", "25600", "--format", "VDI")
    vbm("storagectl", name, "--name", "SATA", "--add", "sata", "--controller", "IntelAhci", "--portcount", "2",
        "--bootable", "on", "--hostiocache", s["hostiocache"])
    vbm("storageattach", name, "--storagectl", "SATA", "--port", "0", "--device", "0", "--type", "hdd", "--medium", vdi)
    vbm("storageattach", name, "--storagectl", "SATA", "--port", "1", "--device", "0", "--type", "dvddrive", "--medium", iso,
        "--tempeject", "on")  # the live system ejects its DVD at shutdown; keep it for the next boot (like the .zip/setup VM)


def state(name):
    r = vbm("showvminfo", name, "--machinereadable", check=False, quiet=True)
    m = re.search(r'^VMState="([^"]*)"', r.stdout, re.M)
    return m.group(1) if m else "?"


def frames(name, prefix, count, action=None):
    """Screenshots as fast as VBoxManage takes them, then how much each frame differs from the one before
    (animated wallpaper / overview animation; 0.00 everywhere = nothing moved)."""
    t0 = time.time(); shots = []
    for i in range(count):
        f = os.path.join(out, f"{prefix}-{i}.png")
        vbm("controlvm", name, "screenshotpng", f, check=False, quiet=True)
        shots.append((f, time.time() - t0))
        if i == 0 and action:            # frame 0 before the key, the rest while it happens
            action()
    try:
        from PIL import Image, ImageChops, ImageStat
    except ImportError:
        say(f"   frames {os.path.basename(prefix)}: {count} shots in {time.time() - t0:.1f}s (no PIL for diffs)")
        return
    prev, res = None, []
    for i, (f, t) in enumerate(shots):
        try:
            im = Image.open(f).convert("RGB")
        except Exception:
            res.append(f"f{i}:err"); continue
        if prev is not None and prev.size == im.size:
            d = ImageStat.Stat(ImageChops.difference(im, prev)).mean
            res.append(f"f{i}@{t:.1f}s diff={sum(d) / 3:.2f}")
        prev = im
    say(f"   frames {os.path.basename(prefix)}: {' '.join(res)}")


def boot(name, n, max_s=1800):
    serial = os.path.join(out, f"{name}-serial.log")
    try:
        os.remove(serial)
    except OSError:
        pass
    t0 = time.time()
    if vbm("startvm", name, "--type", "headless", check=False).returncode:
        say(f"{name} boot {n}: startvm failed")
        return None
    desktop = greeter = None
    nxt = 15
    burst = sup = False
    while True:
        el = time.time() - t0
        txt = open(serial, errors="replace").read() if os.path.exists(serial) else ""
        if greeter is None and "YB greeter" in txt:
            greeter = el
        if desktop is None and re.search(r"YB desktop \d", txt):
            desktop = el
        if not burst and "YB burst" in txt:
            burst = True
            frames(name, os.path.join(out, f"{name}-{n}-burst"), 6)
        if not sup and "YB super" in txt:
            sup = True
            frames(name, os.path.join(out, f"{name}-{n}-super"), 6, lambda: vbm(
                "controlvm", name, "keyboardputscancode", "e0", "5b", "e0", "db", check=False, quiet=True))  # Super
            vbm("controlvm", name, "keyboardputscancode", "e0", "5b", "e0", "db", check=False, quiet=True)
        if el >= nxt:
            vbm("controlvm", name, "screenshotpng", os.path.join(out, f"{name}-{n}-{int(el):04d}s.png"), check=False, quiet=True)
            nxt += 30 if el < 300 else 120
        if "YB done" in txt or el > max_s or state(name) in ("poweroff", "aborted"):
            break
        time.sleep(2)
    vbm("controlvm", name, "screenshotpng", os.path.join(out, f"{name}-{n}-end.png"), check=False, quiet=True)
    vbm("controlvm", name, "acpipowerbutton", check=False, quiet=True)
    for _ in range(45):
        if state(name) in ("poweroff", "aborted"):
            break
        time.sleep(2)
    vbm("controlvm", name, "poweroff", check=False, quiet=True)
    time.sleep(3)
    yb = [l.strip() for l in re.findall(r"YB .*", open(serial, errors="replace").read())] if os.path.exists(serial) else []
    with open(os.path.join(out, f"{name}-{n}-yb.txt"), "w") as f:
        f.write("\n".join(yb) + "\n")
    g = next((l.split()[2] for l in yb if l.startswith("YB greeter")), "-")
    d = next((l.split()[2] for l in yb if l.startswith("YB desktop")), "-")
    tm = next((l[8:] for l in yb if l.startswith("YB time")), "")
    say(f"{name} boot {n}: desktop {desktop and round(desktop)}s after Start (guest uptime: greeter {g}s, desktop {d}s) | {tm}")
    for l in [l for l in yb if re.match(r"YB (anim|ext|wallpaper|fix|pointer|launchers)", l)]:
        say("    " + l[3:][:400])
    for l in [l for l in yb if l.startswith("YB blame")][:6]:
        say("    " + l[3:])
    if not yb:
        L = os.path.join(base, name, "Logs", "VBox.log")
        if os.path.exists(L):
            shutil.copy(L, os.path.join(out, f"{name}-{n}-VBox.log"))
            for l in open(L, errors="replace"):
                if re.search(r"VERR_|NEM|turtle|fatal", l):
                    print("   ", l.rstrip()[:200])
    return desktop


for name, s in VARIANTS.items():
    say(f"-- {name}: {s}")
    make_vm(name, s)
    times = [boot(name, i) for i in range(1, boots + 1)]
    say(f"{name}: desktop after Start, boots 1..{boots}: {[t and round(t) for t in times]}")
    L = os.path.join(base, name, "Logs", "VBox.log")
    if os.path.exists(L):
        shutil.copy(L, os.path.join(out, f"{name}-VBox.log"))
        for l in open(L, errors="replace"):
            if re.search(r"NEM:|HM: HMR3Init|execution engine|Hyper-V|turtle", l):
                say("   VBox.log: " + l.strip()[:180])
                break
    vbm("unregistervm", name, "--delete", check=False, quiet=True)
