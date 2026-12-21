#!/usr/bin/env python3
"""Write and verify streamOptimized VMDK files in the layout VirtualBox reads.

VirtualBox imports OVA disks with a strict sequential reader (VMDK.cpp,
vmdkStreamReadSequential / vmdkFileInflateSync). `qemu-img convert -O vmdk
-o subformat=streamOptimized` output is not what it expects: qemu compresses a
short last cluster (an ISO is rarely a multiple of 64 KiB) to fewer than 64 KiB,
and VirtualBox rejects any grain that does not inflate to a full grain with
VERR_VD_VMDK_INVALID_FORMAT. qemu also omits the GT/GD/footer/EOS markers.

This writer produces the layout VMware and `VBoxManage clonemedium --variant
Stream` produce:

  header (gdOffset = GD_AT_END) | descriptor | pad to overHead (one grain)
  per 512-grain group: [grain marker + zlib data, sector aligned]... GT marker + GT
  GD marker + GD | footer marker + footer header (real gdOffset) | EOS marker

Every grain inflates to exactly 64 KiB (the last one is zero padded), all-zero
grains are left out (sparse), and grain LBAs strictly increase.

usage: stream_vmdk.py write SRC_RAW|--empty BYTES OUT.vmdk
       stream_vmdk.py verify OUT.vmdk [SRC_RAW]
"""
import os, random, struct, sys, zlib

S = 512
GRAIN = 128            # sectors per grain (64 KiB)
GTES = 512             # entries per grain table
GD_AT_END = 0xFFFFFFFFFFFFFFFF
DESC_SECTORS = 20
OVERHEAD = GRAIN       # first grain starts one grain in
MAGIC = 0x564D444B
HDR = "<IIIQQQQIQQQBccccH"
M_EOS, M_GT, M_GD, M_FOOTER = 0, 1, 2, 3


def _pad(b):
    return b + b"\0" * (-len(b) % S)


def _header(sectors, gd_offset):
    return struct.pack(HDR, MAGIC, 3, 0x30001, sectors, GRAIN, 1, DESC_SECTORS, GTES, 0,
                       gd_offset, OVERHEAD, 0, b"\n", b" ", b"\r", b"\n", 1).ljust(S, b"\0")


def _meta_marker(num_sectors, mtype):
    return struct.pack("<QII", num_sectors, 0, mtype).ljust(S, b"\0")


def _descriptor(name, sectors):
    cyl = min(sectors // (16 * 63), 65535)
    d = (f"# Disk DescriptorFile\nversion=1\nCID={random.getrandbits(32):08x}\nparentCID=ffffffff\n"
         f"createType=\"streamOptimized\"\n\n# Extent description\nRW {sectors} SPARSE \"{name}\"\n\n"
         f"# The Disk Data Base\n#DDB\n\nddb.virtualHWVersion = \"4\"\nddb.adapterType = \"ide\"\n"
         f"ddb.geometry.cylinders = \"{cyl}\"\nddb.geometry.heads = \"16\"\nddb.geometry.sectors = \"63\"\n").encode()
    assert len(d) <= DESC_SECTORS * S
    return d.ljust(DESC_SECTORS * S, b"\0")


def write(out, size_bytes, src=None, level=6):
    """Write a streamOptimized VMDK of size_bytes (multiple of 512); data from src or all zero."""
    assert size_bytes % S == 0, "size must be a multiple of 512"
    sectors = size_bytes // S
    gbytes = GRAIN * S
    ngrains = -(-sectors // GRAIN)
    ngts = -(-ngrains // GTES)
    gd = [0] * ngts
    zero = b"\0" * gbytes
    with open(out, "wb") as f:
        f.write(_header(sectors, GD_AT_END))
        f.write(_descriptor(os.path.basename(out), sectors))
        f.write(b"\0" * ((OVERHEAD - 1 - DESC_SECTORS) * S))
        pos = OVERHEAD
        sf = open(src, "rb") if src else None
        try:
            for g in range(ngts):
                gt = [0] * GTES
                for i in range(GTES):
                    gi = g * GTES + i
                    if gi >= ngrains:
                        break
                    data = sf.read(gbytes) if sf else b""
                    if len(data) < gbytes:
                        data = data + b"\0" * (gbytes - len(data))   # full grain, zero padded
                    if data == zero:
                        continue
                    comp = zlib.compress(data, level)
                    rec = _pad(struct.pack("<QI", gi * GRAIN, len(comp)) + comp)
                    gt[i] = pos
                    f.write(rec)
                    pos += len(rec) // S
                if any(gt):
                    f.write(_meta_marker(GTES * 4 // S, M_GT)); pos += 1
                    gd[g] = pos
                    f.write(struct.pack(f"<{GTES}I", *gt)); pos += GTES * 4 // S
        finally:
            if sf:
                sf.close()
        gdb = _pad(struct.pack(f"<{ngts}I", *gd))
        f.write(_meta_marker(len(gdb) // S, M_GD)); pos += 1
        gd_at = pos
        f.write(gdb); pos += len(gdb) // S
        f.write(_meta_marker(1, M_FOOTER))
        f.write(_header(sectors, gd_at))
        f.write(b"\0" * S)                                   # EOS marker
    return sectors * S


def verify(path, src=None):
    """Read the file the way VirtualBox's sequential OVA reader does; compare with src if given."""
    with open(path, "rb") as f:
        buf = f.read(S)
        h = struct.unpack(HDR, buf[:struct.calcsize(HDR)])
        magic, ver, flags, sectors, grain, doff, dsz, gtes, _, gdoff, overhead = h[:11]
        assert magic == MAGIC and ver == 3 and flags & 0x30000 == 0x30000, "bad header"
        assert grain == GRAIN and gtes == GTES and gdoff == GD_AT_END, "unexpected header fields"
        f.seek(doff * S)
        desc = f.read(dsz * S).rstrip(b"\0").decode()
        assert 'createType="streamOptimized"' in desc and f"RW {sectors} SPARSE" in desc, "bad descriptor"
        ngrains = -(-sectors // GRAIN)
        ngts = -(-ngrains // GTES)
        gd_sectors = -(-ngts * 4 // S)
        sf = open(src, "rb") if src else None
        if src:
            assert os.path.getsize(src) == sectors * S, "capacity != source size"
        pos, last, ndata, eos = overhead, -1, 0, False
        while True:
            f.seek(pos * S)
            m = f.read(16)
            assert len(m) == 16, f"EOF at sector {pos} before EOS marker"
            lba, size = struct.unpack("<QI", m[:12])
            if size == 0:
                t = struct.unpack("<I", m[12:16])[0]
                if t == M_EOS:
                    eos = True; break
                elif t == M_GT:
                    pos += 1 + GTES * 4 // S
                elif t == M_GD:
                    assert lba == gd_sectors, "GD marker size"
                    pos += 1 + gd_sectors
                elif t == M_FOOTER:
                    f.seek((pos + 1) * S)
                    fh = struct.unpack(HDR, f.read(S)[:struct.calcsize(HDR)])
                    assert fh[0] == MAGIC and fh[9] != GD_AT_END, "bad footer"
                    pos += 2
                else:
                    raise AssertionError(f"unknown marker type {t} at sector {pos}")
                continue
            assert lba % GRAIN == 0 and lba < sectors, f"bad grain LBA {lba}"
            assert lba // GRAIN > last, f"grain LBAs not increasing at {lba}"
            f.seek(pos * S + 12)
            data = zlib.decompress(f.read(size))
            assert len(data) == GRAIN * S, f"grain at LBA {lba} inflates to {len(data)} bytes, not {GRAIN*S}"
            if sf:
                for gi in range(last + 1, lba // GRAIN):    # skipped grains must be zero in the source
                    sf.seek(gi * GRAIN * S)
                    assert sf.read(GRAIN * S).strip(b"\0") == b"", f"grain {gi} missing but source has data"
                sf.seek(lba * S)
                want = sf.read(GRAIN * S)
                assert data[:len(want)] == want and data[len(want):].strip(b"\0") == b"", f"data differs at LBA {lba}"
            last = lba // GRAIN
            ndata += 1
            pos += -(-(12 + size) // S)
        assert eos
        f.seek(0, 2)
        assert f.tell() == (pos + 1) * S, "bytes after EOS marker"
        f.seek(-3 * S, 2)
        fm = f.read(16)
        assert struct.unpack("<QII", fm) == (1, 0, M_FOOTER), "footer marker not at end-1536"
        if sf:
            for gi in range(last + 1, ngrains):
                sf.seek(gi * GRAIN * S)
                assert sf.read(GRAIN * S).strip(b"\0") == b"", f"grain {gi} missing but source has data"
            sf.close()
    print(f"ok {os.path.basename(path)}: {sectors * S} bytes capacity, {ndata} data grains, VirtualBox stream layout")
    return sectors * S


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[0] == "write":
        if a[1] == "--empty":
            write(a[3], int(a[2]))
        else:
            write(a[2], os.path.getsize(a[1]), a[1])
    elif a[0] == "verify":
        verify(a[1], a[2] if len(a) > 2 else None)
    else:
        sys.exit(__doc__)
