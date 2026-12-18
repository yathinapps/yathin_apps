#!/usr/bin/env python3
"""Structural checks (vbox:Machine children use the default OVF namespace, as in VirtualBox exports) on a built .ova: tar order, manifest hashes, OVF XML."""
import hashlib, re, sys, tarfile
import xml.etree.ElementTree as ET

ova = sys.argv[1]
NS = {"ovf": "http://schemas.dmtf.org/ovf/envelope/1",
      "rasd": "http://schemas.dmtf.org/wbem/wscim/1/cim-schema/2/CIM_ResourceAllocationSettingData",
      "vbox": "http://www.virtualbox.org/ovf/machine"}
fail = []
def need(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond: fail.append(msg)

with tarfile.open(ova) as t:
    members = t.getmembers()
    names = [m.name for m in members]
    need(names[0].endswith(".ovf"), f"descriptor is first in tar: {names}")
    need(names[1].endswith(".mf"), "manifest is second")
    need(all(m.size < 2_000_000_000 for m in members), "every member < 2 GB")
    digests = {}
    for m in members:
        h = hashlib.sha256()
        f = t.extractfile(m)
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
        digests[m.name] = h.hexdigest()
    ovf_xml = t.extractfile(names[0]).read()
    mf = t.extractfile(names[1]).read().decode()

for line in mf.strip().splitlines():
    m = re.match(r"SHA256\((.+)\)= ([0-9a-f]{64})$", line)
    need(bool(m) and digests.get(m.group(1)) == m.group(2), f"manifest hash matches: {line[:60]}")

root = ET.fromstring(ovf_xml)
need(root.tag == "{%s}Envelope" % NS["ovf"], "root is ovf:Envelope")
need(root.get("{%s}version" % NS["ovf"]) == "1.0", "OVF version 1.0")
refs = {f.get("{%s}id" % NS["ovf"]): f.get("{%s}href" % NS["ovf"]) for f in root.findall("ovf:References/ovf:File", NS)}
need(all(h in names for h in refs.values()), f"every File href is in the tar: {refs}")
disks = root.findall("ovf:DiskSection/ovf:Disk", NS)
need(len(disks) == 2, "two disks")
for d in disks:
    need(d.get("{%s}fileRef" % NS["ovf"]) in refs, f"disk {d.get('{%s}diskId' % NS['ovf'])} fileRef resolves")
vs = root.find("ovf:VirtualSystem", NS)
need(vs is not None and vs.get("{%s}id" % NS["ovf"]) == "Yathin OS", "VirtualSystem id 'Yathin OS'")
items = vs.findall("ovf:VirtualHardwareSection/ovf:Item", NS)
by = {}
for it in items:
    by.setdefault(it.findtext("rasd:ResourceType", namespaces=NS), []).append(it)
need(by.get("3") and by["3"][0].findtext("rasd:VirtualQuantity", namespaces=NS) == "2", "2 CPUs")
need(by.get("4") and by["4"][0].findtext("rasd:VirtualQuantity", namespaces=NS) == "4096", "4096 MB RAM")
need(by.get("20") and by["20"][0].findtext("rasd:ResourceSubType", namespaces=NS) == "AHCI", "SATA (AHCI) controller")
need(by.get("10") and by["10"][0].findtext("rasd:Connection", namespaces=NS) == "NAT", "NAT network")
need(bool(by.get("35")), "sound card")
need(len(by.get("17", [])) == 2, "two disk items")
need(vs.findtext("ovf:OperatingSystemSection/vbox:OSType", namespaces=NS) == "Debian_64", "OS type Debian_64")
mach = vs.find("vbox:Machine", NS)
disp = mach.find("ovf:Hardware/ovf:Display", NS) if mach is not None else None
need(disp is not None and disp.get("controller") == "VMSVGA" and disp.get("VRAMSize") == "128", "VMSVGA 128 MB")
aud = mach.find("ovf:Hardware/ovf:AudioAdapter", NS) if mach is not None else None
need(aud is not None and aud.get("enabled") == "true", "audio enabled")
img = {i.get("uuid").strip("{}") for i in mach.iter("{%s}Image" % NS["ovf"])} if mach is not None else set()
need(img == {d.get("{%s}uuid" % NS["vbox"]) for d in disks}, "vbox:Machine images match disk uuids")

if fail:
    print(f"{len(fail)} check(s) failed"); sys.exit(1)
print("all OVA checks passed")
