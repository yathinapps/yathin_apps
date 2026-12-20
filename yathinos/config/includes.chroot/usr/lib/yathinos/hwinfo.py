"""Laptop hardware facts for Yathin OS: Mac model, Apple T2 chip, keyboard/trackpad drivers.

No GTK here (unit-tested with a fake /sys). Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os

SYS = os.environ.get("YATHINOS_SYSFS", "/sys")
PROC = os.environ.get("YATHINOS_PROCFS", "/proc")

T2_PCI_IDS = {("0x106b", "0x1801"), ("0x106b", "0x1802")}      # Apple T2 bridge / secure enclave
T2_GUIDE = "https://wiki.t2linux.org/guides/wifi-bluetooth/"
T2_FIRMWARE_CMD = ("curl -fsSL https://wiki.t2linux.org/tools/firmware.sh -o /tmp/firmware.sh && "
                   "sudo bash /tmp/firmware.sh")
# Mac model identifiers (DMI product_name) -> name. T2 = Apple T2 chip (keyboard/trackpad need apple-bce);
# SPI = 2015-2017 MacBook/MacBook Pro with the SPI keyboard (applespi, in the Debian kernel).
T2_MODELS = {
    "MacBookPro15,1": "MacBook Pro (15-inch, 2018/2019)", "MacBookPro15,2": "MacBook Pro (13-inch, 2018/2019, four ports)",
    "MacBookPro15,3": "MacBook Pro (15-inch, 2019, Vega)", "MacBookPro15,4": "MacBook Pro (13-inch, 2019, two ports)",
    "MacBookPro16,1": "MacBook Pro (16-inch, 2019)", "MacBookPro16,2": "MacBook Pro (13-inch, 2020, four ports)",
    "MacBookPro16,3": "MacBook Pro (13-inch, 2020, two ports)", "MacBookPro16,4": "MacBook Pro (16-inch, 2019, 5600M)",
    "MacBookAir8,1": "MacBook Air (Retina, 13-inch, 2018)", "MacBookAir8,2": "MacBook Air (Retina, 13-inch, 2019)",
    "MacBookAir9,1": "MacBook Air (Retina, 13-inch, 2020, Intel)",
    "Macmini8,1": "Mac mini (2018)", "iMac20,1": "iMac (Retina 5K, 27-inch, 2020)",
    "iMac20,2": "iMac (Retina 5K, 27-inch, 2020)", "iMacPro1,1": "iMac Pro (2017)", "MacPro7,1": "Mac Pro (2019)",
}
SPI_MODELS = {
    "MacBook8,1": "MacBook (Retina, 12-inch, 2015)", "MacBook9,1": "MacBook (Retina, 12-inch, 2016)",
    "MacBook10,1": "MacBook (Retina, 12-inch, 2017)",
    "MacBookPro13,1": "MacBook Pro (13-inch, 2016, two ports)", "MacBookPro13,2": "MacBook Pro (13-inch, 2016, Touch Bar)",
    "MacBookPro13,3": "MacBook Pro (15-inch, 2016)", "MacBookPro14,1": "MacBook Pro (13-inch, 2017, two ports)",
    "MacBookPro14,2": "MacBook Pro (13-inch, 2017, Touch Bar)", "MacBookPro14,3": "MacBook Pro (15-inch, 2017)",
}

T2_NOTICE = ("Your Mac's built-in keyboard needs the T2 driver. Restart and pick \"Yathin OS (Mac with T2 chip)\" "
             "in the boot menu, or use a USB keyboard and run Settings → Hardware → Install Mac T2 support")
WIFI_FW_TOOL = "/usr/lib/yathinos/mac-wifi-firmware"


def _read(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read().strip()
    except OSError:
        return ""


def dmi(key):
    return _read(os.path.join(SYS, "class", "dmi", "id", key))


def is_mac():
    return dmi("sys_vendor").lower().startswith("apple") or dmi("board_vendor").lower().startswith("apple")


def mac_model():
    """e.g. MacBookPro16,2 (empty when not a Mac)."""
    return dmi("product_name") if is_mac() else ""


def mac_model_name():
    """Friendly name for the Hardware page, e.g. 'MacBook Pro (13-inch, 2020, four ports) (MacBookPro16,2)'."""
    m = mac_model()
    if not m:
        return ""
    name = T2_MODELS.get(m) or SPI_MODELS.get(m)
    return f"{name} ({m})" if name else m


def mac_keyboard_kind():
    """'t2', 'spi', 'usb' (older Macs: internal USB keyboard + bcm5974 trackpad) or '' when not a Mac."""
    if not is_mac():
        return ""
    if t2_present() or mac_model() in T2_MODELS:
        return "t2"
    if mac_model() in SPI_MODELS:
        return "spi"
    return "usb"


def natural_scroll_default():
    """Macs scroll 'naturally' (content follows the fingers) like macOS; other laptops keep classic scrolling."""
    return is_mac()


def pci_ids():
    base = os.path.join(SYS, "bus", "pci", "devices")
    out = set()
    try:
        names = os.listdir(base)
    except OSError:
        return out
    for n in names:
        out.add((_read(os.path.join(base, n, "vendor")).lower(), _read(os.path.join(base, n, "device")).lower()))
    return out


def t2_present():
    return bool(T2_PCI_IDS & pci_ids()) or (is_mac() and mac_model() in T2_MODELS)


def loaded_modules():
    mods = set()
    for ln in _read(os.path.join(PROC, "modules")).splitlines():
        if ln:
            mods.add(ln.split()[0])
    return mods


def module_loaded(name):
    name = name.replace("-", "_")
    if name in loaded_modules():
        return True
    return os.path.isdir(os.path.join(SYS, "module", name))     # built into the kernel


def t2_kernel():
    """True when running the t2linux kernel (T2 drivers t2bce_* are part of it)."""
    try:
        return "-t2-" in os.uname().release or os.path.isdir(os.path.join(SYS, "module", "t2bce_core"))
    except Exception:
        return False


def t2_driver_ok():
    """apple-bce (out-of-tree, older kernels) or t2bce (the t2linux kernel's driver) is loaded."""
    return module_loaded("apple_bce") or module_loaded("t2bce_vhci") or module_loaded("t2bce_core")


def t2_driver_name():
    return "t2bce" if (module_loaded("t2bce_core") or module_loaded("t2bce_vhci")) else "apple-bce"


def wifi_present():
    """Any wireless network interface (a Wi-Fi adapter whose driver and firmware are working)."""
    base = os.path.join(SYS, "class", "net")
    try:
        names = os.listdir(base)
    except OSError:
        return False
    return any(os.path.isdir(os.path.join(base, n, "wireless")) or os.path.exists(os.path.join(base, n, "phy80211"))
               for n in names)


BROADCOM_MAC_WIFI = {("0x14e4", "0x4464"), ("0x14e4", "0x4425"), ("0x14e4", "0x4433"), ("0x14e4", "0x4488")}


def mac_wifi_needs_firmware():
    """A T2 Mac whose Broadcom Wi-Fi (BCM4364/4377/4378/4387) has no working interface yet: it needs
    Apple's firmware, copied from macOS (Settings > Hardware > Get Mac Wi-Fi firmware)."""
    if not t2_present() or wifi_present():
        return False
    return True


def touchbar_ok():
    return module_loaded("hid_appletb_kbd") or module_loaded("apple_touchbar")


def t2_needs_driver():
    return t2_present() and not t2_driver_ok()


def input_summary():
    """[(what, driver, loaded)] for the Hardware page."""
    rows = []
    if t2_present():
        rows.append(("Keyboard, trackpad, audio, camera (Apple T2)", t2_driver_name(), t2_driver_ok()))
        rows.append(("Touch Bar", "hid-appletb-kbd" if t2_kernel() else "apple-touchbar", touchbar_ok()))
    elif mac_keyboard_kind() == "spi":
        rows.append(("Keyboard and trackpad (2015–2017 Macs)", "applespi", module_loaded("applespi")))
    elif is_mac():
        rows.append(("Trackpad (older Macs)", "bcm5974", module_loaded("bcm5974")))
    if is_mac():
        rows.append(("Apple keyboard keys", "hid-apple", module_loaded("hid_apple")))
    rows.append(("Touchpads on I2C (most new laptops)", "i2c-hid", module_loaded("i2c_hid_acpi") or
                 module_loaded("i2c_hid")))
    rows.append(("Multi-touch touchpads and screens", "hid-multitouch", module_loaded("hid_multitouch")))
    rows.append(("PS/2 keyboard and touchpad", "i8042/psmouse", module_loaded("psmouse") or
                 module_loaded("i8042") or os.path.isdir(os.path.join(SYS, "bus", "serio"))))
    return rows
