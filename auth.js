/* Login y sincronización con la API (MongoDB).
   Va DESPUÉS de script.js: usa events, render, showOverlay, close, KEY, $ y el resto del script original. */
(() => {
    // En localhost usa el servidor local (npm start). En producción usa window.API_URL, definido en config.js.
    const API_URL = ['localhost', '127.0.0.1'].includes(location.hostname) ? '' : (window.API_URL || '').replace(/\/+$/, '');
    const TOKEN_K = 'calendario-token', USER_K = 'calendario-usuario', PEND_K = 'calendario-pendiente';
    const ls = {
        get: k => { try { return localStorage.getItem(k) } catch (e) { return null } },
        set: (k, v) => { try { localStorage.setItem(k, v) } catch (e) { } },
        del: k => { try { localStorage.removeItem(k) } catch (e) { } },
    };
    let token = ls.get(TOKEN_K), modoRegistro = false, timer = null;

    async function api(ruta, opts = {}) {
        const r = await fetch(API_URL + '/api' + ruta, {
            method: opts.method || 'GET',
            headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
            body: opts.body ? JSON.stringify(opts.body) : undefined,
        });
        let data = {}; try { data = await r.json() } catch (e) { }
        if (!r.ok) { const err = new Error(data.error || 'Error del servidor.'); err.status = r.status; throw err }
        return data;
    }

    const valido = e => e && typeof e.date === 'string' && e.materia;
    const guardarLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(events)) } catch (e) { } };

    // Para push.js: llamadas a la API con la sesión actual.
    window.apiCal = api;
    window.haySesion = () => !!token;

    function salir(msg) {
        clearTimeout(timer);
        if (window.pushSalir) window.pushSalir(); // da de baja este dispositivo antes de perder el token
        token = null; ls.del(TOKEN_K); ls.del(USER_K); ls.del(PEND_K); ls.del(KEY);
        events = []; render();
        $('salir').hidden = true;
        mostrarLogin(msg);
    }

    // Llamado por save() en script.js cada vez que cambian las fechas.
    window.syncEventos = list => {
        if (!token) return;
        ls.set(PEND_K, '1');
        clearTimeout(timer);
        timer = setTimeout(subir, 500);
    };
    async function subir() {
        if (!token) return;
        try {
            await api('/events', { method: 'PUT', body: { events } });
            ls.del(PEND_K);
        } catch (e) { if (e.status === 401) salir('Tu sesión venció. Entrá de nuevo.') }
    }

    async function bajar() {
        const { events: remotos } = await api('/events');
        events = remotos.filter(valido); guardarLocal(); render();
    }

    async function iniciarSesionConDatos() {
        // Primer ingreso en este dispositivo: se suman las fechas locales a las del servidor.
        const { events: remotos } = await api('/events');
        const ids = new Set(remotos.map(e => e.id));
        const nuevos = events.filter(e => valido(e) && !ids.has(e.id));
        events = remotos.filter(valido).concat(nuevos); guardarLocal(); render();
        if (nuevos.length) await subir();
    }

    function mostrarLogin(msg) {
        $('auth-pass').value = ''; verClave(false); ponerMensaje(msg || '');
        showOverlay('ov-auth'); setTimeout(() => $('auth-email').focus(), 50);
    }
    function ponerMensaje(t, ok) { const m = $('auth-msg'); m.textContent = t; m.className = ok ? 'ok' : '' }
    function modo(registro) {
        modoRegistro = registro;
        $('auth-title').textContent = registro ? 'Crear cuenta' : 'Iniciar sesión';
        $('auth-submit').textContent = registro ? 'Crear cuenta' : 'Entrar';
        $('auth-toggle').textContent = registro ? 'Ya tengo cuenta' : 'Crear cuenta';
        $('auth-pass').autocomplete = registro ? 'new-password' : 'current-password';
        ponerMensaje('');
    }

    $('auth-toggle').onclick = () => modo(!modoRegistro);
    function verClave(ver) {
        $('auth-pass').type = ver ? 'text' : 'password';
        $('auth-eye').setAttribute('aria-pressed', String(ver));
        $('auth-eye').setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña');
        $('auth-eye').querySelector('use').setAttribute('href', ver ? '#i-eye-off' : '#i-eye');
    }
    $('auth-eye').onclick = () => verClave($('auth-pass').type === 'password');
    $('auth-form').onsubmit = async ev => {
        ev.preventDefault();
        const btn = $('auth-submit'); btn.disabled = true; ponerMensaje('Un segundo…', true);
        try {
            const r = await api(modoRegistro ? '/register' : '/login', { method: 'POST', body: { email: $('auth-email').value.trim(), password: $('auth-pass').value } });
            token = r.token; ls.set(TOKEN_K, token); ls.set(USER_K, r.email);
            await iniciarSesionConDatos();
            $('salir').hidden = false; $('salir').querySelector('span').textContent = 'Cerrar sesión (' + r.email + ')';
            $('auth-pass').value = ''; verClave(false); close();
            if (window.pushSesion) window.pushSesion();
        } catch (e) {
            if (token && e.status === 401) token = null;
            ponerMensaje(e instanceof TypeError ? 'No se pudo conectar con el servidor.' : e.message);
        } finally { btn.disabled = false }
    };
    $('salir').onclick = () => salir();

    // El login no se puede cerrar con Escape ni tocando afuera.
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && $('ov-auth').classList.contains('open')) { e.stopImmediatePropagation(); e.preventDefault() } }, true);
    $('ov-auth').onclick = null;
    window.addEventListener('online', () => { if (token && ls.get(PEND_K)) subir() });

    // Arranque
    if (!token) { mostrarLogin(); return }
    $('salir').hidden = false; $('salir').querySelector('span').textContent = 'Cerrar sesión (' + (ls.get(USER_K) || '') + ')';
    (ls.get(PEND_K) ? subir() : bajar()).catch(e => { if (e.status === 401) salir('Tu sesión venció. Entrá de nuevo.') });
})();
