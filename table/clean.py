"""Open Image Denoise, from the library that comes with Blender."""
import ctypes
import pathlib

import bpy
import numpy as np


class Cleaner:
    """Open Image Denoise, from the library that comes with Blender."""

    def __init__(self):
        self.l = l = ctypes.CDLL(str(next(f for d in pathlib.Path(bpy.__file__).parents for f in d.glob("lib/libOpenImageDenoise.so*"))))
        l.oidnNewDevice.restype = l.oidnNewFilter.restype = ctypes.c_void_p
        l.oidnNewFilter.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
        l.oidnSetSharedFilterImage.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_void_p, ctypes.c_int] + [ctypes.c_size_t] * 5
        l.oidnSetFilterBool.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_bool]
        for k in ("CommitDevice", "CommitFilter", "ExecuteFilter", "ReleaseFilter"):
            getattr(l, "oidn" + k).argtypes = [ctypes.c_void_p]
        l.oidnGetDeviceError.argtypes, l.oidnGetDeviceError.restype = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)], ctypes.c_int
        self.device = l.oidnNewDevice(1)
        l.oidnCommitDevice(self.device)

    def __call__(self, picture, **help_):
        h, w = picture.shape[:2]
        f, out = self.l.oidnNewFilter(self.device, b"RT"), np.zeros((h, w, 3), np.float32)
        images = {"color": np.ascontiguousarray(picture, np.float32), "output": out} | {k: np.ascontiguousarray(v, np.float32) for k, v in help_.items()}
        for k, v in images.items():
            self.l.oidnSetSharedFilterImage(f, k.encode(), v.ctypes.data, 3, w, h, 0, 0, 0)
        self.l.oidnSetFilterBool(f, b"hdr", True)
        self.l.oidnCommitFilter(f)
        self.l.oidnExecuteFilter(f)
        said = ctypes.c_char_p()
        if self.l.oidnGetDeviceError(self.device, ctypes.byref(said)):
            raise RuntimeError(said.value.decode())
        self.l.oidnReleaseFilter(f)
        return out

