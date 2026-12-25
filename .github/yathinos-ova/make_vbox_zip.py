#!/usr/bin/env python3
"""Build a ready-to-run VirtualBox machine for Yathin OS as one .zip — no "Import Appliance".

The .ova path made VirtualBox inflate the whole 1.6 GB ISO (already xz-compressed squashfs, so
deflate saves nothing) grain by grain into a new disk before the VM could start. On a slow disk,
a OneDrive-synced Downloads folder or with antivirus scanning, that sits at 0 % for many minutes.

This zip instead holds a finished machine folder:

    Yathin OS/
      Yathin OS.vbox              machine settings (2 CPU, 4096 MB, VMSVGA 128 MB no 3D, NAT, HDA audio, KVM paravirt,
                                  host I/O cache on: the DVD is read through Windows' file cache, not uncached)
      yathinos-<ver>-amd64.iso    the unchanged live ISO, attached as the DVD (read in place)
      Yathin OS.vdi               empty dynamic 25 GB disk to install onto (~100 KB on disk)
      README.txt

The user unzips it and double-clicks "Yathin OS.vbox" (or VirtualBox > Add). Nothing is copied
or converted. Boot order is hard disk, then DVD: the empty disk falls through to the live DVD,
and after "Install Yathin OS" the installed system boots first.

usage: make_vbox_zip.py ISO VERSION OUTDIR [--extra-gb 25]
"""
import argparse, hashlib, os, shutil, subprocess, uuid, zipfile
from datetime import datetime, timezone
from xml.sax.saxutils import escape

ap = argparse.ArgumentParser()
ap.add_argument("iso")
ap.add_argument("version")
ap.add_argument("outdir")
ap.add_argument("--extra-gb", type=int, default=25)
a = ap.parse_args()

NAME = "Yathin OS"
os.makedirs(a.outdir, exist_ok=True)
stage = os.path.join(a.outdir, "stage")
vmdir = os.path.join(stage, NAME)
shutil.rmtree(stage, ignore_errors=True)
os.makedirs(vmdir)

iso_name = os.path.basename(a.iso)
vdi_name = f"{NAME}.vdi"
vbox_name = f"{NAME}.vbox"
zip_name = f"yathinos-{a.version}-virtualbox.zip"

# --- ISO: hard link (same filesystem) or copy; never modified
iso_dst = os.path.join(vmdir, iso_name)
try:
    os.link(a.iso, iso_dst)
except OSError:
    shutil.copyfile(a.iso, iso_dst)

# --- empty dynamic VDI, with UUIDs we choose so the .vbox media registry matches
u_machine, u_vdi, u_vdi_mod, u_iso = (uuid.uuid4() for _ in range(4))
vdi = os.path.join(vmdir, vdi_name)
subprocess.run(["qemu-img", "create", "-q", "-f", "vdi", "-o", "static=off", vdi, f"{a.extra_gb}G"], check=True)
with open(vdi, "r+b") as f:
    head = f.read(0x1c8)
    assert head[0x40:0x44] == b"\x7f\x10\xda\xbe", "not a VDI file"
    f.seek(0x188); f.write(u_vdi.bytes_le)        # uuidCreate (VirtualBox RTUUID = little-endian fields)
    f.seek(0x198); f.write(u_vdi_mod.bytes_le)    # uuidModify
    f.seek(0x1a8); f.write(b"\0" * 32)            # uuidLinkage + uuidParentModify: no parent
B = lambda u: "{" + str(u) + "}"
# A NAT adapter needs a MAC address or the VM fails to power on (VERR_MAIN_CONFIG_CONSTRUCTOR_COM_ERROR
# in i_configNetworkCtrls). Import Appliance makes one up; a .vbox must carry it. 08:00:27 = VirtualBox OUI.
mac = "080027" + os.urandom(3).hex().upper()

DESC = (f"Yathin OS {a.version} (Debian 12 + GNOME) by Yathin Pedamallu. Part of Yathin Looops. "
        "Press Start: it boots the live system from the DVD (changes reset on reboot). "
        "To keep your changes, open 'Install Yathin OS' and install onto the empty 25 GB disk. "
        "Live user: yathin / live.")
now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

# Settings version 1.16 (VirtualBox 6.0+); 7.x reads it and upgrades on first save.
# Audio driver: VirtualBox swaps a driver that the host lacks for the host default when it loads.
vbox = f"""<?xml version="1.0"?>
<!-- Yathin OS virtual machine. Open this file with VirtualBox (double-click it, or Machine > Add). -->
<VirtualBox xmlns="http://www.virtualbox.org/" version="1.16-windows">
  <Machine uuid="{B(u_machine)}" name="{NAME}" OSType="Debian_64" snapshotFolder="Snapshots" lastStateChange="{now}">
    <Description>{escape(DESC)}</Description>
    <MediaRegistry>
      <HardDisks>
        <HardDisk uuid="{B(u_vdi)}" location="{escape(vdi_name)}" format="VDI" type="Normal"/>
      </HardDisks>
      <DVDImages>
        <Image uuid="{B(u_iso)}" location="{escape(iso_name)}"/>
      </DVDImages>
    </MediaRegistry>
    <ExtraData>
      <ExtraDataItem name="GUI/LastGuestSizeHint" value="1280,800"/>
    </ExtraData>
    <Hardware>
      <CPU count="2">
        <PAE enabled="true"/>
        <LongMode enabled="true"/>
        <X2APIC enabled="true"/>
        <HardwareVirtExLargePages enabled="true"/>
      </CPU>
      <Memory RAMSize="4096"/>
      <HID Pointing="USBTablet"/>
      <Paravirt provider="KVM"/>
      <Boot>
        <Order position="1" device="HardDisk"/>
        <Order position="2" device="DVD"/>
        <Order position="3" device="None"/>
        <Order position="4" device="None"/>
      </Boot>
      <Display controller="VMSVGA" VRAMSize="128"/>
      <BIOS>
        <IOAPIC enabled="true"/>
        <SmbiosUuidLittleEndian enabled="true"/>
      </BIOS>
      <USB>
        <Controllers>
          <Controller name="OHCI" type="OHCI"/>
        </Controllers>
      </USB>
      <Network>
        <Adapter slot="0" enabled="true" MACAddress="{mac}" cable="true" type="82540EM">
          <NAT/>
        </Adapter>
      </Network>
      <AudioAdapter controller="HDA" codec="STAC9221" driver="DirectSound" enabled="true" enabledIn="false" enabledOut="true"/>
      <RTC localOrUTC="UTC"/>
      <Clipboard mode="Bidirectional"/>
    </Hardware>
    <StorageControllers>
      <StorageController name="SATA" type="AHCI" PortCount="2" useHostIOCache="true" Bootable="true" IDE0MasterEmulationPort="0" IDE0SlaveEmulationPort="1" IDE1MasterEmulationPort="2" IDE1SlaveEmulationPort="3">
        <AttachedDevice type="HardDisk" hotpluggable="false" port="0" device="0">
          <Image uuid="{B(u_vdi)}"/>
        </AttachedDevice>
        <AttachedDevice passthrough="false" tempeject="true" type="DVD" hotpluggable="false" port="1" device="0">
          <Image uuid="{B(u_iso)}"/>
        </AttachedDevice>
      </StorageController>
    </StorageControllers>
  </Machine>
</VirtualBox>
"""
with open(os.path.join(vmdir, vbox_name), "w", newline="\n") as f:
    f.write(vbox)

readme = f"""Yathin OS {a.version} for VirtualBox
=====================================

1. Unzip this file first (Windows: right-click > Extract All). Keep the "{NAME}" folder
   somewhere with about 10 GB free, e.g. Documents. Don't run it from inside the zip.
2. Double-click "{vbox_name}".
   (Or open VirtualBox, choose Machine > Add... / the Add button, and pick "{vbox_name}".)
3. Select "{NAME}" in VirtualBox and press Start. No import, no waiting.

Live user: yathin / password: live. Changes reset on reboot until you run
"Install Yathin OS" and install onto the empty 25 GB disk (it boots from that disk afterwards).

Slow to start (a green turtle in the VirtualBox window's bottom bar)? Windows' own virtual-machine layer
is on (Memory integrity / Hyper-V / WSL 2), so VirtualBox runs on top of it. Turning Memory integrity off
(Windows Security > Device security > Core isolation) and restarting the PC makes it start much faster.
PC with 8 or more CPU threads? Settings > System > Processor: give it 4 CPUs.

Black screen? Restart the VM and pick "safe graphics" in the boot menu.
Apple Silicon Macs (M1 and newer) can't run this 64-bit PC version.
Guide: https://yathinlooops.pages.dev/os/virtualbox/
"""
with open(os.path.join(vmdir, "README.txt"), "w", newline="\r\n") as f:
    f.write(readme)

# --- zip: the ISO is stored (already compressed; deflate would save <1 % and make unzipping slow)
zpath = os.path.join(a.outdir, zip_name)
if os.path.exists(zpath):
    os.remove(zpath)
with zipfile.ZipFile(zpath, "w", allowZip64=True) as z:
    def add(name, method, level=None):
        z.write(os.path.join(vmdir, name), f"{NAME}/{name}", compress_type=method, compresslevel=level)
    add("README.txt", zipfile.ZIP_DEFLATED, 9)
    add(vbox_name, zipfile.ZIP_DEFLATED, 9)
    add(vdi_name, zipfile.ZIP_DEFLATED, 9)
    add(iso_name, zipfile.ZIP_STORED)

h = hashlib.sha256()
with open(zpath, "rb") as f:
    for chunk in iter(lambda: f.read(1 << 22), b""):
        h.update(chunk)
with open(zpath + ".sha256", "w") as f:
    f.write(f"{h.hexdigest()}  {zip_name}\n")
print(f"{zip_name} {os.path.getsize(zpath)} bytes sha256 {h.hexdigest()}")
print(f"machine uuid {u_machine}  vdi {u_vdi}  iso {u_iso}")
