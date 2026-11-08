#!/usr/bin/env python3
"""Abre en la pantalla del Mac el diálogo de GNOME Keyring para cambiar la contraseña
del llavero "login" (el que usa Brave para sus sesiones).

Para que no vuelva a pedirse al encender con inicio automático:
  1. Escribe la contraseña actual de a3n.
  2. Deja la contraseña nueva EN BLANCO y confirma.

Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/quitar-clave-llavero.py
"""
import dbus
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib

LOGIN = "/org/freedesktop/secrets/collection/login"

DBusGMainLoop(set_as_default=True)
bus = dbus.SessionBus()
service = bus.get_object("org.freedesktop.secrets", "/org/freedesktop/secrets")
internal = dbus.Interface(service, "org.gnome.keyring.InternalUnsupportedGuiltRiddenInterface")
prompt_path = internal.ChangeWithPrompt(dbus.ObjectPath(LOGIN))

loop = GLib.MainLoop()
result = {"dismissed": True}


def on_completed(dismissed, _value):
    result["dismissed"] = bool(dismissed)
    loop.quit()


prompt = bus.get_object("org.freedesktop.secrets", prompt_path)
prompt.connect_to_signal("Completed", on_completed, dbus_interface="org.freedesktop.Secret.Prompt")
dbus.Interface(prompt, "org.freedesktop.Secret.Prompt").Prompt("")
GLib.timeout_add_seconds(600, loop.quit)
loop.run()
print("CANCELADO" if result["dismissed"] else "CAMBIADO")
