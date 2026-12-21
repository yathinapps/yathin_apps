#!/usr/bin/env python3
"""Build a VirtualBox appliance (.ova) for Yathin OS from the live ISO.

The live-build ISO is isohybrid, so its raw bytes are a bootable disk. We turn
it into a streamOptimized VMDK (disk 1, boots the live system) and add an empty
25 GB dynamic VMDK (disk 2) that "Install Yathin OS" can install onto.

usage: make_ova.py ISO VERSION OUTDIR [--extra-gb 25]
"""
import argparse, hashlib, json, os, subprocess, sys, tarfile, uuid

ap = argparse.ArgumentParser()
ap.add_argument("iso")
ap.add_argument("version")
ap.add_argument("outdir")
ap.add_argument("--extra-gb", type=int, default=25)
a = ap.parse_args()

os.makedirs(a.outdir, exist_ok=True)
base = f"yathinos-{a.version}-virtualbox"
d1 = f"{base}-disk1.vmdk"
d2 = f"{base}-disk2.vmdk"
ovf = f"{base}.ovf"
mf = f"{base}.mf"
ova = f"{base}.ova"
P = lambda n: os.path.join(a.outdir, n)

def run(*cmd):
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import stream_vmdk

# Both disks are written by stream_vmdk.py in the layout VirtualBox's sequential OVA
# reader expects (qemu-img's streamOptimized output fails the import with
# VERR_VD_VMDK_INVALID_FORMAT: its last, short grain does not inflate to 64 KiB).
iso_size = os.path.getsize(a.iso)
print(f"+ stream_vmdk.write {a.iso} -> {d1} ({iso_size} bytes)", flush=True)
cap1 = stream_vmdk.write(P(d1), iso_size, a.iso)
print(f"+ stream_vmdk.write empty {a.extra_gb} GB -> {d2}", flush=True)
cap2 = stream_vmdk.write(P(d2), a.extra_gb * 1024 ** 3)
stream_vmdk.verify(P(d1), a.iso)
stream_vmdk.verify(P(d2))

def vsize(p):
    return json.loads(subprocess.check_output(["qemu-img", "info", "--output=json", p]))["virtual-size"]

u1, u2, um = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
FMT = "http://www.vmware.com/interfaces/specifications/vmdk.html#streamOptimized"
NAME = "Yathin OS"
DESC = (f"Yathin OS {a.version} (Debian 12 + GNOME) by Yathin Pedamallu. Part of Yathin Looops. "
        "Disk 1 is the live system (changes reset on reboot). Disk 2 is empty: run 'Install Yathin OS' "
        "and install onto it to keep your changes. Live user: yathin / live.")

def item(**kv):
    # OVF 1.0 schema wants rasd children in alphabetical order
    body = "".join(f"\n        <rasd:{k}>{v}</rasd:{k}>" for k, v in sorted(kv.items()))
    return f"\n      <Item>{body}\n      </Item>"

hw = "".join([
    item(Caption="2 virtual CPU", Description="Number of virtual CPUs", ElementName="2 virtual CPU",
         InstanceID=1, ResourceType=3, VirtualQuantity=2),
    item(AllocationUnits="MegaBytes", Caption="4096 MB of memory", Description="Memory Size",
         ElementName="4096 MB of memory", InstanceID=2, ResourceType=4, VirtualQuantity=4096),
    item(Address=0, Caption="sataController0", Description="SATA Controller", ElementName="sataController0",
         InstanceID=3, ResourceSubType="AHCI", ResourceType=20),
    item(AutomaticAllocation="true", Caption="Ethernet adapter on 'NAT'", Connection="NAT",
         ElementName="Ethernet adapter on 'NAT'", InstanceID=4, ResourceSubType="E1000", ResourceType=10),
    item(AddressOnParent=3, AutomaticAllocation="false", Caption="sound", Description="Sound Card",
         ElementName="sound", InstanceID=5, ResourceSubType="ensoniq1371", ResourceType=35),
    item(AddressOnParent=0, Caption="disk1", Description="Disk Image", ElementName="disk1",
         HostResource="/disk/vmdisk1", InstanceID=6, Parent=3, ResourceType=17),
    item(AddressOnParent=1, Caption="disk2", Description="Disk Image", ElementName="disk2",
         HostResource="/disk/vmdisk2", InstanceID=7, Parent=3, ResourceType=17),
])

# Full VirtualBox machine config: this is what carries VMSVGA/128 MB video, HDA audio etc.
vbox_machine = f"""
    <vbox:Machine ovf:required="false" version="1.16-linux" uuid="{{{um}}}" name="{NAME}" OSType="Debian_64" snapshotFolder="Snapshots">
      <ovf:Info>Complete VirtualBox machine configuration in VirtualBox format</ovf:Info>
      <Description>{DESC}</Description>
      <Hardware>
        <CPU count="2">
          <PAE enabled="true"/>
          <LongMode enabled="true"/>
          <X2APIC enabled="true"/>
          <HardwareVirtExLargePages enabled="true"/>
        </CPU>
        <Memory RAMSize="4096"/>
        <HID Pointing="USBTablet"/>
        <Paravirt provider="Default"/>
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
          <Adapter slot="0" enabled="true" type="82540EM">
            <NAT/>
          </Adapter>
        </Network>
        <AudioAdapter controller="HDA" codec="STAC9221" driver="Pulse" enabled="true" enabledIn="false" enabledOut="true"/>
        <RTC localOrUTC="UTC"/>
        <Clipboard mode="Bidirectional"/>
      </Hardware>
      <StorageControllers>
        <StorageController name="SATA" type="AHCI" PortCount="3" useHostIOCache="false" Bootable="true" IDE0MasterEmulationPort="0" IDE0SlaveEmulationPort="1" IDE1MasterEmulationPort="2" IDE1SlaveEmulationPort="3">
          <AttachedDevice type="HardDisk" hotpluggable="false" port="0" device="0">
            <Image uuid="{{{u1}}}"/>
          </AttachedDevice>
          <AttachedDevice type="HardDisk" hotpluggable="false" port="1" device="0">
            <Image uuid="{{{u2}}}"/>
          </AttachedDevice>
        </StorageController>
      </StorageControllers>
    </vbox:Machine>"""

xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<Envelope ovf:version="1.0" xml:lang="en-US" xmlns="http://schemas.dmtf.org/ovf/envelope/1" xmlns:ovf="http://schemas.dmtf.org/ovf/envelope/1" xmlns:rasd="http://schemas.dmtf.org/wbem/wscim/1/cim-schema/2/CIM_ResourceAllocationSettingData" xmlns:vssd="http://schemas.dmtf.org/wbem/wscim/1/cim-schema/2/CIM_VirtualSystemSettingData" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:vbox="http://www.virtualbox.org/ovf/machine">
  <References>
    <File ovf:id="file1" ovf:href="{d1}" ovf:size="{os.path.getsize(P(d1))}"/>
    <File ovf:id="file2" ovf:href="{d2}" ovf:size="{os.path.getsize(P(d2))}"/>
  </References>
  <DiskSection>
    <Info>List of the virtual disks used in the package</Info>
    <Disk ovf:capacity="{cap1}" ovf:diskId="vmdisk1" ovf:fileRef="file1" ovf:format="{FMT}" vbox:uuid="{u1}"/>
    <Disk ovf:capacity="{cap2}" ovf:diskId="vmdisk2" ovf:fileRef="file2" ovf:format="{FMT}" vbox:uuid="{u2}"/>
  </DiskSection>
  <NetworkSection>
    <Info>Logical networks used in the package</Info>
    <Network ovf:name="NAT">
      <Description>Logical network used by this appliance.</Description>
    </Network>
  </NetworkSection>
  <VirtualSystem ovf:id="{NAME}">
    <Info>A virtual machine</Info>
    <ProductSection>
      <Info>Meta-information about the installed software</Info>
      <Product>Yathin OS</Product>
      <Vendor>Yathin Looops</Vendor>
      <Version>{a.version}</Version>
      <ProductUrl>https://yathinlooops.pages.dev/os/</ProductUrl>
      <VendorUrl>https://yathinlooops.pages.dev/</VendorUrl>
    </ProductSection>
    <AnnotationSection>
      <Info>A human-readable annotation</Info>
      <Annotation>{DESC}</Annotation>
    </AnnotationSection>
    <OperatingSystemSection ovf:id="96">
      <Info>The kind of installed guest operating system</Info>
      <Description>Debian_64</Description>
      <vbox:OSType ovf:required="false">Debian_64</vbox:OSType>
    </OperatingSystemSection>
    <VirtualHardwareSection>
      <Info>Virtual hardware requirements for a virtual machine</Info>
      <System>
        <vssd:ElementName>Virtual Hardware Family</vssd:ElementName>
        <vssd:InstanceID>0</vssd:InstanceID>
        <vssd:VirtualSystemIdentifier>{NAME}</vssd:VirtualSystemIdentifier>
        <vssd:VirtualSystemType>virtualbox-2.2</vssd:VirtualSystemType>
      </System>{hw}
    </VirtualHardwareSection>{vbox_machine}
  </VirtualSystem>
</Envelope>
"""
open(P(ovf), "w").write(xml)

def sha256(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()

with open(P(mf), "w") as f:
    for n in (ovf, d1, d2):
        f.write(f"SHA256({n})= {sha256(P(n))}\n")

# VirtualBox reads the OVA as a stream: descriptor first, then manifest, then disks.
with tarfile.open(P(ova), "w", format=tarfile.USTAR_FORMAT) as t:
    for n in (ovf, mf, d1, d2):
        ti = t.gettarinfo(P(n), arcname=n)
        ti.uid = ti.gid = 64; ti.uname = ti.gname = "someone"; ti.mode = 0o644
        with open(P(n), "rb") as f:
            t.addfile(ti, f)

with open(P(ova + ".sha256"), "w") as f:
    f.write(f"{sha256(P(ova))}  {ova}\n")

print(json.dumps({"ova": P(ova), "size": os.path.getsize(P(ova)), "disk1_capacity": cap1,
                  "disk2_capacity": cap2, "files": [ovf, mf, d1, d2]}))
