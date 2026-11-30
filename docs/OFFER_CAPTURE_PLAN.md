# Plan — Captura de pantalla de ofertas (iOS / Android)

> **Estado:** implementación iniciada; MOB-CAP-01 completada.
> **Alcance:** `ride-efficiency-mobile` (Expo SDK 57, Expo Router, CNG: `ios/` y `android/`
> no existen en el repo y **no se deben crear a mano**).
> **Complementa:** `docs/IMPLEMENTATION_PLAN.md` (MOB-OFFER-04…09) y
> `ride-efficiency-api/docs/OFFER_OCR_PLAN.md` (contrato del API).

---

## 1. Requisito

Capturar la pantalla de **otra app** (Uber, DiDi, inDrive) mientras el conductor la usa,
extraer la oferta **en el dispositivo**, calcular la rentabilidad local y mostrarle un
veredicto. La imagen se sube al API **después**, en segundo plano.

| Plataforma | Modo de captura |
| :--- | :--- |
| **iOS** | **Manual**, con **botón flotante** propio (o desde la app / notificación). |
| **Android** | **Automática cada 1 s** mientras el modo ofertas esté activo, **y** manual con botón flotante. |

---

## 2. Restricciones técnicas verificadas (no asumidas)

Estas conclusiones condicionan la arquitectura y salen de la documentación oficial:

1. **`react-native-view-shot` solo captura la vista de la propia app.**
   [`captureRef`](https://docs.expo.dev/versions/latest/sdk/captureRef/) fotografía un
   `<View>` del árbol de React. `captureScreen()` toma la pantalla **actual**, que es nuestra
   app si está en primer plano. **No** captura la pantalla de Uber/DiDi.
2. **`expo-screen-capture` no captura imágenes.** Solo permite
   `prevent/allowScreenCaptureAsync`, detectar que el usuario hizo un screenshot
   (`addScreenshotListener`) y proteger el app switcher
   ([ScreenCapture — Expo](https://docs.expo.dev/versions/v57.0.0/sdk/screen-capture/)).
   Sirve como **señal de disparo**, nunca como fuente de píxeles.
3. **Android: la única vía legal para capturar otra app es `MediaProjection`.**
   Exige consentimiento explícito **por sesión**; el token se usa una sola vez para
   `createVirtualDisplay()` y en **Android 14+** reutilizarlo lanza `SecurityException`.
   Además requiere un **foreground service** con `foregroundServiceType="mediaProjection"`
   ([Media projection](https://developer.android.com/media/grow/media-projection),
   [MediaProjectionManager](https://developer.android.com/reference/android/media/projection/MediaProjectionManager)).

**Consecuencia de diseño:** no hay atajos. La captura automática de Android se construye
sobre `MediaProjection` + overlay `SYSTEM_ALERT_WINDOW` + foreground service; en iOS no existe
equivalente, así que el plan ofrece caminos concretos con distinto coste y calidad (§3.2).

---

## 3. Estrategia por plataforma

### 3.1 Android — captura automática cada 1 s

```
MediaProjection (consentimiento una vez por sesión de turno)
        │
        ├─ ImageReader (VirtualDisplay → Surface, 1 frame/s)
        │      │
        │      ├─ frame → hash perceptual (dHash 64 bits)
        │      ├─ ¿cambió vs. frame anterior? ──no──► descartar (ahorro CPU)
        │      └─ sí → ¿hay oferta? (detección por color/layout del panel)
        │                 ├─ no  → descartar
        │                 └─ sí  → OCR del panel (ML Kit) → parser → cálculo local
        │                            └─ ¿oferta nueva? → veredicto + cola de subida
        │
        └─ Overlay flotante (SYSTEM_ALERT_WINDOW): estado on/off + captura manual
```

Reglas de rendimiento (imprescindibles para no fundir la batería):

- **1 fps, no más**, y **solo** con el modo ofertas activo (pausa siempre visible en el
  overlay y en el foreground service).
- **Gate por hash**: si el frame no cambia, no se ejecuta OCR. En un panel estático eso baja
  a ~1 OCR por oferta nueva. El dHash usa una muestra 9×8 del crop; una distancia de
  Hamming de hasta 8/64 bits se considera el mismo frame.
- **Gate por zona**: analizar solo la franja del panel (abajo en Uber, tarjeta central en
  DiDi), no la pantalla completa.
- **OCR sobre crop reescalado**, nunca sobre el frame completo.
- **Overlay excluido del frame**: la ventana del botón flotante debe ser no capturable; si
  no, el botón entra en la imagen y contamina el OCR.

### 3.2 iOS — botón flotante manual

iOS no permite a una app leer los píxeles de otra. Opciones reales:

| Opción | Cómo funciona | Pros | Contras |
| :--- | :--- | :--- | :--- |
| **A. Screenshot del sistema + Action Extension (recomendada)** | El conductor hace el screenshot (o lo lanza desde nuestro acceso), `addScreenshotListener` / Share Extension recibe la imagen | Nativo, fiable, sin APIs privadas; mismo pipeline | Un gesto del sistema por oferta |
| **B. FAB dentro de nuestra app** | Botón flotante sobre el panel de la app | Simple | Solo funciona con nuestra app delante; **no** con Uber/DiDi |
| **C. Notificación / Live Activity** | Acción rápida que abre el selector de fotos | UX premium | No captura otra app |

> **Aclaración honesta:** un botón flotante **sobre otra app** no es posible en iOS sin
> jailbreak. El plan implementa **A** como camino real (el toque en "Capturar" lo que hace es
> disparar/recibir el screenshot del sistema) y **B** como FAB interno. Prometer lo contrario
> daría un plan que no se puede entregar.

### 3.3 Manual en ambas plataformas

- **Android:** overlay FAB → captura inmediata (con sesión activa) o selector de imágenes
  (sin permiso).
- **iOS:** FAB interno + Share/Action Extension.
- Ambos dejan la entrada en la cola con `capture_mode: auto | manual`.

---

## 4. Arquitectura en la app

```
src/features/offer-capture/
├── types.ts                     OfferCapture, CaptureMode, CapturePlatform
├── capture-controller.ts        máquina de estados (idle/active/paused/consent_required)
├── android/
│   ├── media-projection.ts      consentimiento + sesión + bridge del foreground service
│   ├── frame-gate.ts            dHash + detección de panel (calibrado con fixtures)
│   └── floating-overlay.tsx     overlay nativo (SYSTEM_ALERT_WINDOW)
├── ios/
│   ├── screenshot-listener.ts   expo-screen-capture (screenshot del sistema)
│   └── action-extension.ts      Share/Action Extension → intake
├── ocr/
│   ├── recognizer.ts            ML Kit Text Recognition v2
│   └── preprocess.ts            crop por color de panel + escala (misma spec que el API)
├── parsers/                     uber.ts, didi.ts, indrive.ts (misma spec que el servidor)
└── media-projector/             módulo nativo CNG (ver §5)
```

**Regla de dependencia:** `offer-capture` no importa pantallas; consume `src/features/offers`
(cálculo + veredicto), `src/lib/api` (subida) y la cola de MOB-FOUND-01, igual que el resto de
`src/features`.

---

## 5. Módulos nativos (CNG)

Ninguna pieza crítica existe como paquete puro de JS. Todas van como **local Expo Module**
(config plugin), generadas por `npx expo prebuild`; nunca se editan `ios/`/`android/` a mano.

### 5.1 `expo-offer-media-projector` (Android)

- `MediaProjectionManager.createScreenCaptureIntent()` → consentimiento.
- `getMediaProjection()` + `createVirtualDisplay()` sobre `ImageReader` (1 fps).
- **Un VirtualDisplay por token**; `onStop()` → `consent_required` y parada del bucle.
- Foreground service `foregroundServiceType="mediaProjection"` con notificación persistente;
  la acción "Detener" se agrega en MOB-CAP-10.
- Evento JS `frameAvailable(uri, width, height, ts)` throttled a 1 fps. El consumidor elimina
  cada archivo temporal con `deleteFrame(uri)`.

### 5.2 `expo-offer-overlay` (Android)

- `SYSTEM_ALERT_WINDOW`, FAB arrastrable (`react-native-gesture-handler` + Reanimated ya
  instalados).
- Ventana no capturable (para que no aparezca en el frame).
- Acciones: iniciar/pausar captura, captura manual, abrir veredicto.

### 5.3 Action/Share Extension (iOS)

- Pieza de CNG que escribe la imagen del sistema en el App Group compartido y notifica al
  intake interno. No requiere `MediaProjection`.

### 5.4 Dependencias JS (verificar build para SDK 57 antes de fijar)

`expo-screen-capture`, `expo-image-manipulator` (recorte/escala **sin reencodear** la
imagen original que se sube), `expo-sqlite` (cola de MOB-FOUND-01) y el paquete de ML Kit.
Si el paquete de OCR no tiene build para SDK 57, el OCR se implementa dentro del módulo
nativo (misma interfaz `recognizer.ts`).

---

## 6. Flujo en ejecución

1. El conductor activa **Modo ofertas**.
2. Android: consentimiento de `MediaProjection` (por sesión) → overlay visible → bucle 1 fps.
   iOS: se activa la detección de screenshots + el acceso rápido.
3. Frame → gate por hash/zona → OCR del panel → parser → oferta normalizada.
4. Cálculo local (`gig-economics`) → **veredicto en pantalla** sin red; se genera el
   `client_uuid` aquí y se reutiliza en todos los reintentos.
5. Imagen + `client_extraction` → cola SQLite → `POST /api/v1/ride-offers/ocr` (idempotente,
   reintentos exponenciales). El endpoint aún no existe en el API; MOB-CAP-11 queda bloqueada
   hasta que el API complete API-OFFER-25–31.
6. Aceptación/rechazo → evento encolado para `ride_offer_events`.
7. Detener → `MediaProjection.stop()`, overlay oculto, servicio terminado.

---

## 7. Permisos y cumplimiento de tiendas

| Permiso | Plataforma | Momento | Justificación en UI |
| :--- | :--- | :--- | :--- |
| `SYSTEM_ALERT_WINDOW` | Android | Al activar Modo ofertas | "Mostrar el botón flotante sobre otras apps" |
| Foreground service `mediaProjection` | Android 10+ | Al activar captura | "Capturar la pantalla para leer ofertas" (notificación persistente) |
| Consentimiento de captura | Android 14+ | Por sesión | Diálogo del sistema (no personalizable) |
| Detección de screenshot | iOS | Al activar | "Detectar cuando tomas un screenshot de la oferta" |

- **Play Store:** `MediaProjection` está permitido, pero hay que declararlo en la ficha de
  datos y en la política de privacidad; consentimiento explícito y revocable; notificación
  del foreground service obligatoria.
- **App Store:** sin `MediaProjection` y sin APIs privadas; la detección de screenshot es
  pública y aceptada.
- **Privacidad:** no se guarda texto de la barra de estado (reloj/notificaciones), se recorta
  el panel y la retención en el servidor es de 30 días.

---

## 8. Tareas

| # | Tarea | Size | Depende | Estado |
| :--- | :--- | :--- | :--- | :--- |
| MOB-CAP-01 | `features/offer-capture` base: tipos, `CaptureController` (estados, idempotencia) y feature flag. | M | — | [x] |
| MOB-CAP-02 | Preproceso compartido (crop por color de panel + escala) validado con `ride-efficiency-api/tests/oferta_*.jpeg` (sin copiarlas al repo móvil). | M | — | [x] |
| MOB-CAP-03 | Módulo nativo `expo-offer-media-projector` (Android): consentimiento, VirtualDisplay, 1 fps, `onStop` → pausa. | L | 01 | [x] |
| MOB-CAP-04 | Overlay `SYSTEM_ALERT_WINDOW` (on/off, captura manual, no capturable). | L | 03 | [x] |
| MOB-CAP-05 | Gate de frames: dHash + detección de panel; umbrales calibrados con las 5 fixtures. | M | 03 | [x] |
| MOB-CAP-06 | OCR en dispositivo (ML Kit/Vision) + parsers Uber/DiDi/inDrive con la spec de campos del servidor. | L | 02 | [~] |
| MOB-CAP-07 | OCR → cálculo local (`gig-economics`) → veredicto inmediato. | M | 06 | [ ] |
| MOB-CAP-08 | Intake iOS: detección de screenshot + Action/Share Extension → misma cola y reglas. | M | 02 | [ ] |
| MOB-CAP-09 | FAB interno + selector de imágenes (manual sin permisos en ambas plataformas). | S | 07 | [ ] |
| MOB-CAP-10 | Foreground service con notificación y "Detener"; parada por batería/seguridad. | M | 03 | [ ] |
| MOB-CAP-11 | Cola de subida (`POST /ride-offers/ocr`) con `client_uuid` estable, reintentos y `200` idempotente. | M | 07 | [!] API-OFFER-25–31 pendientes |
| MOB-CAP-12 | Permisos + onboarding (por qué cada permiso y cómo revocarlo). | S | 04, 08 | [ ] |
| MOB-CAP-13 | Medición: latencia del veredicto, % de frames con OCR, batería por hora de captura. | M | 05 | [ ] |
| MOB-CAP-14 | Documentación del plan (MOB-OFFER-04…09) y build EAS de desarrollo. | S | 10 | [ ] |

`[~]` indica que la implementación está lista, pero aún falta validar compilación nativa o en dispositivo.

### 8.1 Calibración del gate MOB-CAP-05

Se evaluaron las cinco imágenes en `ride-efficiency-api/tests/oferta_*.jpeg` directamente
desde el repositorio del API; no se copiaron al repo móvil. La muestra mantiene el ancho de
análisis de 120 px. Para aceptar un frame, el panel debe ocupar como máximo la mitad de la
pantalla, empezar en la mitad inferior y mostrar una franja clara intensa (luminancia ≥ 0.98)
o una franja oscura (luminancia ≤ 0.24). La detección oscura une interrupciones de hasta
12 filas para abarcar tarjetas DiDi oscuras.

Los cuatro screenshots de ofertas pasaron el gate y `oferta_lista_didi.jpeg` (pantalla sin
oferta activa) fue rechazado. La distancia dHash mínima entre los cinco fixtures fue 12/64;
por eso el umbral de duplicados quedó en 8/64, dejando margen sin colapsar dos capturas
distintas de la muestra. Estas fixtures sirven para calibrar ejemplos positivos/negativos,
no sustituyen la validación con secuencias de frames de dispositivo real.

MOB-CAP-02 comparte los umbrales de detección y escala del API. Las capturas del API se
validaron localmente y no se copian a este repositorio porque incluyen datos de ubicación.

MOB-CAP-03 está implementada y validada con prebuild/autolinking de Expo y compilación Android
Debug para `arm64-v8a`. El APK generado incluye los permisos de foreground service y declara
`OfferProjectionService` con tipo `mediaProjection`.

MOB-CAP-04 agrega el módulo `expo-offer-overlay`: solicitud explícita del permiso de superposición,
controles flotantes arrastrables y acciones enviadas a JavaScript. La ventana usa `FLAG_SECURE`;
autolinking, compilación Kotlin del módulo y compilación Android Debug para `arm64-v8a` pasaron.

MOB-CAP-06 agrega `expo-offer-ocr`: ML Kit Latin bundled en Android (sin descarga del modelo
al primer uso) y Vision en iOS. Ambos reconocen archivos locales y devuelven texto, líneas,
confianza y cajas normalizadas. Los parsers locales extraen campos Uber/DiDi/inDrive siguiendo
el contrato de `ride-efficiency-api`, conservan nulos/advertencias para datos ambiguos y
rechazan las pantallas DiDi de lista. Pasaron parser tests, lint, typecheck y autolinking para
Android/iOS; falta compilar los binarios nativos y verificar OCR en dispositivo.

**Ruta crítica:** 01 → 02 → 03 → 05 → 06 → 07 → 11.
**iOS en paralelo:** 02 → 08 (no depende de `MediaProjection`).

---

## 9. Criterios de aceptación

- Android: con Modo ofertas activo, una oferta nueva muestra veredicto en **< 1 s** y el
  consumo no supera el presupuesto de batería de MOB-PLAT-07.
- iOS: un screenshot del sistema llega a la app y produce el mismo veredicto en < 2 s.
- No se envía la barra de estado ni la pantalla completa cuando el panel es recortable.
- Al revocar permisos o detener el servicio no quedan bucles ni notificaciones huérfanas.
- Reintentos offline no crean ofertas duplicadas (`client_uuid` estable + `200`).
- Veredicto local y `server_verdict` coinciden en los fixtures compartidos.

---

## 10. Riesgos

| Riesgo | Impacto | Mitigación |
| :--- | :--- | :--- |
| iOS no puede flotar sobre otra app | UX distinta por plataforma | Camino A (screenshot/Action Extension) aceptado; FAB interno |
| `MediaProjection` revocado a media sesión | Captura detenida en silencio | `onStop()` → `consent_required` + aviso al conductor |
| Batería (1 fps continuo) | Desinstalación | Gate por hash, solo zona del panel, pausa por defecto |
| Overlay dentro del frame | OCR contaminado | Ventana no capturable + gate por zona |
| Cambios de UI de Uber/DiDi | Falsos negativos | Fixtures + telemetría de `capture_mode`/`miss` |
| Rechazo en Play/App Store | Bloqueo de release | Permisos explicados, consentimiento revocable, ficha de datos |
| Paquete OCR sin build para SDK 57 | Bloqueo | Verificar antes; si no, OCR en el módulo nativo |
