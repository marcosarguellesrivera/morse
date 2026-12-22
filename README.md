# Código Morse Completo

Aplicación web gratuita, sin anuncios y que funciona sin conexión para aprender
código Morse paso a paso, inspirada en el curso de la app «Morse Code Complete».
Se instala en Android como APK o, en cualquier móvil, como app web (PWA).

## Qué incluye

**Curso guiado en 6 secciones**: Caracteres (Alfabeto, Números y Puntuación), Palabras,
frases y oraciones, Prosignos, Códigos Q, Abreviaturas y Conceptos básicos del QSO en CW.
Cada subsección alterna lecciones (caracteres nuevos de dos en dos), repasos de todo lo
aprendido y desafíos con 3 vidas: tras la lección 3 y luego cada dos lecciones.

Todas las sesiones se hacen en dos modos que avanzan por separado:

- **Recepción**: suena el código y eliges la respuesta. En las lecciones, lo nuevo se
  mezcla con una o dos cosas anteriores;
  en repasos y desafíos, un teclado completo con solo lo aprendido activo. Al
  acertar se pasa solo a la siguiente; al fallar puedes comparar cómo suenan tu respuesta
  y la correcta antes de continuar.
- **Envío**: transmites el carácter manteniendo pulsada la zona inferior (o la barra
  espaciadora). Cada pulso se dibuja mientras lo mantienes (crece y pasa a raya al
  superar el umbral); la app aprende tu velocidad y comprueba cada punto y raya al momento.

La primera vez que haces una lección, en cualquiera de los dos modos, se presentan antes los
caracteres nuevos. En la lección 1 se explica además qué es un punto y qué es una raya, y en
Envío puedes probarlos sin que cuente.

Una sesión se supera con un 80 % de aciertos (sesiones de 20, 25 y 15 preguntas). La
pantalla de Lecciones muestra el progreso de recepción, desafíos y envío y la racha de días.

La app recuerda los últimos 10 resultados de cada elemento: en los repasos salen más los que
fallas y en Práctica puedes elegir «Lo que más fallas». Al dominar una subsección propone
subir la velocidad.

**Salidas** (se activan y desactivan en cualquier momento, también durante una lección):
🔊 sonido · 📳 vibración · ⚡ destello de pantalla · 🔦 linterna del móvil.
La vibración y la linterna funcionan en la app Android y en Chrome para Android (en Chrome la linterna pide permiso
de cámara y necesita HTTPS); Safari en iPhone no permite ninguna de las dos.

**Además**

- **Práctica**: recepción de elementos al azar, copia de grupos de 5 caracteres
  (estilo método Koch) y envío libre con decodificación en tiempo real.
- **Traductor** texto ↔ Morse, con reproducción por sonido, luz (pantalla) o vibración.
- **Tabla** de referencia con todos los caracteres, prosignos, códigos Q y abreviaturas.
- **Ajustes**: temas Medianoche y Pizarra; timbre nítido o suave, velocidad de
  caracteres y velocidad efectiva (espaciado Farnsworth), tono, volumen, velocidad de envío
  y opción de desbloquear todo.

## App Android (APK)

La forma recomendada de usarla en el móvil. Lleva todos los archivos dentro, así que
funciona sin conexión desde el primer momento, y el recordatorio diario se programa en
el propio móvil (notificaciones locales): no hace falta servidor ni conexión.

### Compilarla

La compila GitHub Actions (`.github/workflows/apk.yml`): pestaña *Actions → APK → Run
workflow*. Al terminar crea una release `v1.0.N` con el archivo `morse-1.0.N.apk`.
Ábrela desde el móvil, descarga la APK e instálala (Android pedirá permitir instalar
apps de esa fuente). Las versiones nuevas se instalan encima y conservan el progreso.

Para que todas las APK lleven la misma firma, el repositorio necesita dos secretos
(*Settings → Secrets and variables → Actions*):

- `ANDROID_KEYSTORE_BASE64`: el almacén de claves en base64.
- `ANDROID_KEYSTORE_PASSWORD`: su contraseña.

No pierdas el almacén ni su contraseña: con otra clave Android no deja actualizar y
habría que desinstalar la app (y se perdería el progreso). Sin estos secretos la APK se
firma con una clave de depuración distinta en cada compilación.

### Recordatorio diario

En la app: *Ajustes → Recordatorio diario → Avisarme cada día* y elige la hora.
Deja programados los avisos de los próximos 30 días y los renueva cada vez que abres
la app. Si ese día ya has practicado, no avisa; si tienes racha, te la recuerda. Si
pasas más de 30 días sin abrirla, los avisos se acaban hasta que vuelvas a entrar.

### Pasar el progreso de la web a la app

En la web: *Ajustes → Copia de seguridad → Exportar* (copia un código o descarga un
archivo). En la app: *Ajustes → Copia de seguridad → Importar* y pega el código o elige
el archivo. Se combina con lo que ya hubiera: de cada sesión se queda la mejor nota, las
rachas se unen si se tocan, y el recordatorio y las salidas del móvil no cambian.

### Compilarla en local

Hace falta JDK 21 y el Android SDK:

```bash
npm install
npm run sync                 # copia la web a www/ y la pasa al proyecto android/
cd android && ./gradlew assembleDebug
```

## Versión web

No necesita compilación ni dependencias. Basta con servir la carpeta:

```bash
npm start          # o: python3 -m http.server 8080
```

y abrir <http://localhost:8080>. También se puede publicar con GitHub Pages e instalar
desde Chrome (menú ⋮ → *Instalar aplicación*); funciona sin conexión, pero sin
recordatorio diario.

## Desarrollo

```
index.html            Estructura y navegación
css/styles.css        Estilos y temas
js/morse.js           Tabla Morse, codificación, temporización, audio y manipulador
js/course.js          Estructura del curso y generador de ejercicios
js/app.js             Interfaz
js/reminder.js        Cálculo de los avisos del recordatorio diario
js/recall.js          Aciertos y fallos por elemento, para insistir en lo que cuesta
js/backup.js          Exportar e importar el progreso
js/native.js          Puente con la app Android (notificaciones, linterna, botón atrás)
sw.js                 Caché sin conexión de la versión web
scripts/build-web.mjs Copia la web a www/ para Capacitor
android/              Proyecto Android de Capacitor
test/                 Pruebas (node --test)
```

```bash
npm test
```

Para añadir contenido al curso, edita la constante `DEF` (y `MEANINGS`) en `js/course.js`.
Al publicar cambios en la web, sube `VERSION` en `sw.js` para que los móviles descarguen la
versión nueva. En la app Android basta con compilar otra APK.

## Licencia

[MIT](LICENSE).
