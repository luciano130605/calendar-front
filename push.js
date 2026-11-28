/* Notificaciones push: este dispositivo se suscribe y el servidor manda los avisos a su hora,
   aunque la app esté cerrada. Va DESPUÉS de auth.js (usa apiCal, haySesion, showOverlay, close y $). */
(() => {
    const soporta = 'serviceWorker' in navigator && 'PushManager' in window && window.Notification && location.protocol !== 'file:';
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch (e) { return '' } })();
    let endpoint = null;

    const b64aBytes = s => {
        const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
        return Uint8Array.from(b, c => c.charCodeAt(0));
    };
    const msg = (t, ok) => { const m = $('av-msg'); m.textContent = t || ''; m.className = ok ? 'ok' : '' };
    const listo = () => navigator.serviceWorker.ready;

    async function suscripcionActual() {
        if (!soporta) return null;
        try { return await (await listo()).pushManager.getSubscription() } catch (e) { return null }
    }

    function pintar(sub) {
        window.pushActivo = !!sub && Notification.permission === 'granted';
        endpoint = sub ? sub.endpoint : null;
        const p = soporta ? Notification.permission : 'no';
        $('av-estado').textContent = !soporta ? (ios && !instalada ? 'Este navegador todavía no puede recibir avisos.' : 'Este navegador no soporta avisos push.')
            : p === 'denied' ? 'Bloqueaste las notificaciones de este sitio. Habilitalas en la configuración del navegador.'
                : window.pushActivo ? 'Activados en este dispositivo.' : 'Desactivados en este dispositivo.';
        $('av-ios').hidden = !(ios && !instalada);
        $('av-on').hidden = !soporta || window.pushActivo || p === 'denied';
        $('av-off').hidden = $('av-test').hidden = !window.pushActivo;
        if (window.estadoAvisos) window.estadoAvisos();
    }

    async function activar() {
        msg('Un segundo…', true);
        try {
            const perm = await Notification.requestPermission();
            if (perm !== 'granted') { msg(''); pintar(null); return }
            const { key } = await apiCal('/push/key');
            if (!key) throw new Error('El servidor no tiene avisos configurados.');
            const reg = await listo();
            let sub = await reg.pushManager.getSubscription();
            // Si cambió la clave del servidor, hay que volver a suscribirse.
            if (sub && sub.options && sub.options.applicationServerKey) {
                const actual = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
                if (actual !== key) { await sub.unsubscribe(); sub = null }
            }
            if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(key) });
            await apiCal('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
            await guardarAjustes();
            pintar(sub); msg('Listo. Te van a llegar aunque cierres la app.', true);
        } catch (e) { msg(e instanceof TypeError ? 'No se pudo conectar con el servidor.' : e.message || 'No se pudieron activar.') }
    }

    async function desactivar() {
        const sub = await suscripcionActual();
        if (sub) {
            try { await apiCal('/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } }) } catch (e) { }
            try { await sub.unsubscribe() } catch (e) { }
        }
        pintar(null); msg('Desactivados en este dispositivo.', true);
    }

    async function guardarAjustes() {
        if (!haySesion()) return;
        await apiCal('/settings', { method: 'PUT', body: { horaAviso: $('av-hora').value || '09:00', tz } });
    }

    // Al iniciar sesión (o al abrir la app ya logueado): trae la hora elegida y re-registra la suscripción.
    async function sincronizar() {
        if (!haySesion()) return;
        try {
            const s = await apiCal('/settings');
            if (s.horaAviso) $('av-hora').value = s.horaAviso;
            if (tz && s.tz !== tz) apiCal('/settings', { method: 'PUT', body: { tz } }).catch(() => { });
        } catch (e) { }
        const sub = await suscripcionActual();
        if (sub && Notification.permission === 'granted') apiCal('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } }).catch(() => { });
        pintar(sub);
    }

    window.abrirAvisos = async () => { msg(''); pintar(await suscripcionActual()); showOverlay('ov-avisos') };
    window.pushSesion = sincronizar;
    // Llamado por auth.js al cerrar sesión: el DELETE sale con el token todavía vigente.
    window.pushSalir = () => {
        if (endpoint) apiCal('/push/subscribe', { method: 'DELETE', body: { endpoint } }).catch(() => { });
        suscripcionActual().then(s => s && s.unsubscribe()).catch(() => { });
        pintar(null);
    };

    $('av-on').onclick = activar;
    $('av-off').onclick = desactivar;
    $('av-close').onclick = close;
    $('av-test').onclick = async () => {
        msg('Enviando…', true);
        try { const r = await apiCal('/push/test', { method: 'POST' }); msg(r.ok ? 'Enviado. Debería llegarte en unos segundos.' : 'No se pudo enviar. Probá desactivar y activar de nuevo.', r.ok) }
        catch (e) { msg('No se pudo conectar con el servidor.') }
    };
    $('av-hora').onchange = async () => {
        try { await guardarAjustes(); msg('Hora guardada.', true) } catch (e) { msg('No se pudo guardar la hora.') }
    };

    sincronizar();
})();
