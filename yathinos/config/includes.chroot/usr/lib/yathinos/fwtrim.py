#!/usr/bin/python3
"""Yathin OS firmware trim (build time, hook 0125; keeps the ISO under 1.9 GB).

1. Intel Wi-Fi: linux-firmware keeps every API version of each iwlwifi-*.ucode (186 MB in 20261019), but a
   kernel loads only the newest one it supports (MODULE_FIRMWARE names its maximum). For each firmware family
   this keeps, per installed kernel, the newest file at or below that kernel's maximum (MAC/RF pairs the
   kernel doesn't list, like sc-a0-wh-b0, use their MAC family's maximum), and drops the rest. Families no
   installed kernel knows at all keep their two newest files. Bluetooth (ibt-*), .pnvm and everything else
   in intel/ stays.
2. Firmware for chips that are never in an amd64 laptop: Wi-Fi router SoCs/AP cards (Qualcomm IPQ/QCN,
   MediaTek Filogic mt798x/mt7996), phone/ARM SoCs (Qualcomm WCN3990/WCN6750, MediaTek mt81xx, Arm Mali,
   NVIDIA Tegra) and server parts (Intel ice/QAT network and crypto cards). Their files are also kept out of
   later firmware updates (dpkg path-exclude).
usage: fwtrim.py [--dry-run] [FIRMWARE_DIR [MODULES_DIR]]
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import glob
import os
import re
import subprocess
import sys

UCODE = re.compile(r"^(iwlwifi-.+?-c?)(\d+)\.ucode$")

# relative to /usr/lib/firmware; directories or files (glob patterns)
NOT_LAPTOP = [
    "ath11k/IPQ*", "ath11k/QCN*", "ath11k/WCN6750", "ath12k/IPQ*", "ath12k/QCN*", "ath10k/QCA99*",
    "ath10k/QCA9984", "ath10k/QCA9888", "ath10k/QCA4019", "ath10k/WCN3990", "ath10k/QCA9887",
    "mediatek/mt7996", "mediatek/mt7981*", "mediatek/mt7986*", "mediatek/mt7988*", "mediatek/mt7992*",
    "mediatek/mt81*", "mediatek/mt83*", "mediatek/mt86*", "mediatek/mt87*",
    "arm/mali", "nvidia/tegra*", "intel/ice", "intel/qat", "qat_*.bin", "cnm", "amphion",
]


def iwl_max_versions(fw_names):
    """{family-prefix: [max, ...]} from MODULE_FIRMWARE names such as iwlwifi-sc-a0-wh-b0-c110.ucode."""
    out = {}
    for n in fw_names:
        m = UCODE.match(os.path.basename(n.strip()))
        if m:
            out.setdefault(m.group(1), set()).add(int(m.group(2)))
    return {k: sorted(v) for k, v in out.items()}


def family(prefix):
    """("sc", True) for iwlwifi-sc-a0-wh-b0-c: the MAC family and whether it's core-versioned (-cNNN)."""
    return prefix[len("iwlwifi-"):].split("-")[0], prefix.endswith("-c")


def sibling_max(prefix, maxes):
    """MODULE_FIRMWARE only names some MAC/RF combinations (the driver builds e.g. sc-a0-wh-b0 at run time from
    the chip's steppings), but all of one MAC family share the kernel's API/core maximum: use theirs."""
    fam = family(prefix)
    vals = set()
    for k, v in maxes.items():
        if family(k) == fam:
            vals |= set(v)
    return sorted(vals)


def iwl_keep(files, maxes):
    """files: basenames of iwlwifi-*.ucode; maxes: iwl_max_versions(). Returns (keep, drop) sets."""
    fam = {}
    for f in files:
        m = UCODE.match(f)
        if m:
            fam.setdefault(m.group(1), []).append((int(m.group(2)), f))
    keep, drop = set(), set()
    for prefix, items in fam.items():
        items.sort()
        k = set()
        limits = maxes.get(prefix) or sibling_max(prefix, maxes)
        for mx in limits:
            usable = [f for v, f in items if v <= mx]
            if usable:
                k.add(usable[-1])
        if not k:
            # no installed kernel names this family or its siblings: keep the two newest
            k |= {f for _v, f in items[-2:]}
        keep |= k
        drop |= {f for _v, f in items if f not in k}
    return keep, drop


def module_firmware(modules_dir="/lib/modules"):
    names = []
    for ko in glob.glob(os.path.join(modules_dir, "*", "kernel", "drivers", "net", "wireless", "intel", "**",
                                     "*.ko*"), recursive=True):
        try:
            out = subprocess.run(["modinfo", "-F", "firmware", ko], capture_output=True, text=True,
                                 timeout=60).stdout
        except (OSError, subprocess.SubprocessError):
            continue
        names += out.split()
    return names


def trim(fw="/usr/lib/firmware", modules_dir="/lib/modules", dry=False, log=print):
    freed = 0
    # 1. iwlwifi
    maxes = iwl_max_versions(module_firmware(modules_dir))
    log("fwtrim: kernel iwlwifi families: %d" % len(maxes))
    real = {}
    for p in glob.glob(os.path.join(fw, "**", "iwlwifi-*.ucode"), recursive=True):
        if not os.path.islink(p):
            real.setdefault(os.path.basename(p), []).append(p)
    keep, drop = iwl_keep(list(real), maxes)
    for name in sorted(drop):
        for p in real[name]:
            freed += os.path.getsize(p)
            if not dry:
                os.remove(p)
    # 2. not-laptop firmware
    for pat in NOT_LAPTOP:
        for p in glob.glob(os.path.join(fw, pat)):
            if os.path.isdir(p) and not os.path.islink(p):
                for root, _d, fs in os.walk(p):
                    for f in fs:
                        fp = os.path.join(root, f)
                        if not os.path.islink(fp):
                            freed += os.path.getsize(fp)
                if not dry:
                    subprocess.run(["rm", "-rf", p])
            elif os.path.lexists(p):
                if not os.path.islink(p):
                    freed += os.path.getsize(p)
                if not dry:
                    os.remove(p)
    # 3. symlinks that now point nowhere (iwlwifi-*.ucode -> intel/iwlwifi/..., WHENCE links)
    dangling = 0
    for root, _d, fs in os.walk(fw):
        for f in fs:
            fp = os.path.join(root, f)
            if os.path.islink(fp) and not os.path.exists(fp):
                dangling += 1
                if not dry:
                    os.remove(fp)
    log("fwtrim: iwlwifi kept %d, dropped %d old versions; %d dangling links removed; %.0f MB freed%s"
        % (len(keep), len(drop), dangling, freed / 1e6, " (dry run)" if dry else ""))
    return keep, drop, freed


def dpkg_excludes():
    return "".join("path-exclude=/usr/lib/firmware/%s\npath-exclude=/usr/lib/firmware/%s/*\n" % (p, p)
                   if "." not in os.path.basename(p) else "path-exclude=/usr/lib/firmware/%s\n" % p
                   for p in NOT_LAPTOP)


def main(argv):
    dry = "--dry-run" in argv
    args = [a for a in argv[1:] if not a.startswith("--")]
    fw = args[0] if args else "/usr/lib/firmware"
    mods = args[1] if len(args) > 1 else "/lib/modules"
    trim(fw, mods, dry)
    if not dry and fw == "/usr/lib/firmware":
        os.makedirs("/etc/dpkg/dpkg.cfg.d", exist_ok=True)
        with open("/etc/dpkg/dpkg.cfg.d/yathin-firmware", "w") as f:
            f.write("# Yathin OS: firmware for routers, phones and servers is never installed (fwtrim.py)\n")
            f.write(dpkg_excludes())
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
