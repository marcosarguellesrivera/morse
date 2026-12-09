// Puente con la app Android (Capacitor). En el navegador no hace nada y
// window.NativeApp queda sin definir; la app sigue funcionando como web.
(function (root) {
  'use strict';

  const cap = root.Capacitor;
  const lib = root.capacitorExports;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform() || !lib) return;

  const Notifs = lib.registerPlugin('LocalNotifications');
  const TorchPlugin = lib.registerPlugin('Torch');
  const App = lib.registerPlugin('App');

  // Linterna con la misma interfaz que Morse.Torch, pero sin abrir la cámara.
  class NativeTorch {
    constructor() {
      this.ready = false;
      this.state = false;
    }

    enable() {
      if (this.ready) return Promise.resolve();
      return TorchPlugin.isAvailable().then(({ available }) => {
        if (!available) throw new Error('no-torch');
        this.ready = true;
      });
    }

    set(on) {
      if (!this.ready || this.state === on) return;
      this.state = on;
      (on ? TorchPlugin.enable() : TorchPlugin.disable()).catch(() => {});
    }

    release() {
      if (!this.ready) return;
      this.set(false);
      this.ready = false;
    }
  }

  // Avisos del recordatorio diario, programados en el propio móvil.
  const reminder = {
    // 'granted', 'denied' o 'prompt'.
    permission() {
      return Notifs.checkPermissions().then((p) => p.display);
    },

    requestPermission() {
      return Notifs.requestPermissions().then((p) => p.display);
    },

    cancel(ids) {
      return Notifs.cancel({ notifications: ids.map((id) => ({ id })) });
    },

    // Sustituye los avisos pendientes por los del plan (ver Reminder.plan).
    schedule(plan, ids) {
      return this.cancel(ids).then(() => Notifs.schedule({
        notifications: plan.map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          schedule: { at: n.at, allowWhileIdle: true }
        }))
      }));
    },

    test() {
      return Notifs.schedule({
        notifications: [{
          id: 999, title: 'Código Morse', body: 'Así se verá el recordatorio de cada día.',
          schedule: { at: new Date(Date.now() + 3000), allowWhileIdle: true }
        }]
      });
    }
  };

  root.NativeApp = {
    torch: () => new NativeTorch(),
    reminder,
    onBack: (fn) => App.addListener('backButton', fn),
    onResume: (fn) => App.addListener('resume', fn),
    exit: () => App.exitApp()
  };
})(typeof window !== 'undefined' ? window : globalThis);
