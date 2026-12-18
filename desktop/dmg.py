"""Finder layout for the universal FrameWork installer."""
import os

folder = os.path.abspath("tmp/mac")
format = "UDZO"
filesystem = "HFS+"
files = [os.path.join(folder, "FrameWork.app")]
symlinks = {"Applications": "/Applications"}
background = os.path.join(folder, "install.png")
icon = os.path.join(folder, "FrameWork.icns")
window_rect = ((125, 120), (650, 410))
icon_locations = {"FrameWork.app": (154, 267), "Applications": (496, 267)}
icon_size = 112
text_size = 14
default_view = "icon-view"
show_status_bar = False
show_pathbar = False
show_toolbar = False
show_sidebar = False
show_icon_preview = False
include_icon_view_settings = True
include_list_view_settings = False
